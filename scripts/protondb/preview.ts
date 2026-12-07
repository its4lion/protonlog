/** Read-only preview of newer ProtonDB reports in a monthly export. */
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { open, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { chain } from "stream-chain";
import { parser } from "stream-json";
import { streamArray } from "stream-json/streamers/stream-array.js";
import { z } from "zod";
import {
  archiveName,
  type ConvertedReport,
  convertReport,
  isChromebook,
  maxArchiveBytes,
  previewRecordsFile,
} from "./shared";

const timestampSchema = z.object({ timestamp: z.number().int().safe() }).passthrough();
const appSchema = z
  .object({ app: z.object({ steam: z.object({ appId: z.union([z.string(), z.number()]) }) }) })
  .passthrough();

/** Archive inputs are untrusted; bound everything before handing bytes to tar or the JSON parser. */
export const maxArchiveEntries = 10_000;
export const maxArchiveListingBytes = 1024 * 1024;
const maxExtractedBytes = 4 * 1024 * 1024 * 1024;
const maxTarErrorBytes = 64 * 1024;

// Prefer a fixed system path so a modified PATH cannot substitute the tar binary.
const tarExecutable = ["/usr/bin/tar", "/bin/tar"].find((path) => existsSync(path)) ?? "tar";
/** tar receives only these variables; Cloudflare credentials and TAR_OPTIONS must never be inherited. */
export const tarEnvironment = Object.freeze({
  PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
  LANG: "C",
});

export async function* records(stream: AsyncIterable<Uint8Array>): AsyncGenerator<unknown> {
  const pipeline = chain([
    Readable.from(stream),
    parser({ maxDepth: 128, maxPackedLength: 2_000_000 }),
    streamArray(),
  ]);
  for await (const item of pipeline) yield item.value;
}

async function readLimited(stream: ReadableStream<Uint8Array>, maxBytes: number, label: string): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new Error(`${label} exceeds ${maxBytes} bytes`);
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function* limitedBytes(stream: ReadableStream<Uint8Array>, maxBytes: number): AsyncGenerator<Uint8Array> {
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new Error(`Extracted archive data exceeds ${maxBytes} bytes`);
    yield chunk;
  }
}

export function validateArchiveListing(listing: string): void {
  const names = listing.split("\n").filter(Boolean);
  if (names.length > maxArchiveEntries) throw new Error(`Archive has more than ${maxArchiveEntries} entries`);
  if (names.filter((name) => name === "reports_piiremoved.json").length !== 1)
    throw new Error("Archive must contain exactly one reports_piiremoved.json file");
}

export async function validateArchiveFile(archive: string): Promise<void> {
  const info = await stat(archive);
  if (!info.isFile() || info.size === 0) throw new Error("Archive is not a non-empty file");
  if (info.size > maxArchiveBytes) throw new Error(`Archive exceeds ${maxArchiveBytes} bytes`);
}

export async function* archiveRecords(archive: string): AsyncGenerator<unknown> {
  await validateArchiveFile(archive);
  const listing = Bun.spawn([tarExecutable, "-tzf", archive], {
    stdout: "pipe",
    stderr: "pipe",
    env: tarEnvironment,
  });
  try {
    const [names, listingError, listingExit] = await Promise.all([
      readLimited(listing.stdout, maxArchiveListingBytes, "Archive listing"),
      readLimited(listing.stderr, maxTarErrorBytes, "tar error output"),
      listing.exited,
    ]);
    if (listingExit !== 0) throw new Error(`Cannot read archive: ${listingError.trim()}`);
    validateArchiveListing(names);
  } catch (error) {
    if (listing.exitCode === null) listing.kill();
    await listing.exited;
    throw error;
  }
  const extraction = Bun.spawn([tarExecutable, "-xOzf", archive, "reports_piiremoved.json"], {
    stdout: "pipe",
    stderr: "pipe",
    env: tarEnvironment,
  });
  const errorText = readLimited(extraction.stderr, maxTarErrorBytes, "tar error output").catch(() => "");
  try {
    for await (const value of records(limitedBytes(extraction.stdout, maxExtractedBytes))) yield value;
    const exit = await extraction.exited;
    if (exit !== 0) throw new Error(`Archive extraction failed: ${(await errorText).trim()}`);
  } finally {
    if (extraction.exitCode === null) extraction.kill();
    await extraction.exited;
    await errorText;
  }
}

export type PreviewOptions = {
  archiveHash?: string;
  onReport?: (report: ConvertedReport) => void | Promise<void>;
};

export async function preview(archive: string, cutoff: number, options: PreviewOptions = {}) {
  let older = 0,
    at_cutoff = 0,
    newer = 0,
    skipped = 0,
    invalid = 0;
  const games = new Set<number>(),
    byTime = new Map<number, number>();
  let index = 0;
  for await (const value of archiveRecords(archive)) {
    const currentIndex = index++;
    const parsed = timestampSchema.safeParse(value);
    if (!parsed.success) {
      invalid++;
      continue;
    }
    const timestamp = parsed.data.timestamp * 1000;
    if (timestamp < cutoff) older++;
    else if (timestamp === cutoff) at_cutoff++;
    else if (isChromebook(value)) skipped++;
    else {
      newer++;
      byTime.set(timestamp, (byTime.get(timestamp) ?? 0) + 1);
      const app = appSchema.safeParse(parsed.data);
      const rawId = app.success ? app.data.app.steam.appId : undefined;
      const id = Number(rawId);
      if (!/^\d+$/.test(String(rawId)) || !Number.isSafeInteger(id) || id <= 0 || id > 2147483647) {
        invalid++;
        continue;
      }
      let report: ConvertedReport;
      try {
        report = convertReport(value, options.archiveHash ?? "0".repeat(64), currentIndex);
      } catch {
        invalid++;
        continue;
      }
      games.add(id);
      await options.onReport?.(report);
    }
  }
  return {
    older,
    at_cutoff,
    newer,
    skipped,
    invalid,
    games: games.size,
    shared_new_timestamps: [...byTime.values()].filter((n) => n > 1).reduce((a, b) => a + b, 0),
  };
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function query(sql: string, params: unknown[] = []) {
  const {
    CLOUDFLARE_ACCOUNT_ID: account,
    CLOUDFLARE_D1_DATABASE_ID: database,
    CLOUDFLARE_API_TOKEN: token,
  } = process.env;
  if (!account || !/^[a-f\d]{32}$/i.test(account) || !database || !/^[a-f\d-]{36}$/i.test(database) || !token)
    throw new Error("Invalid Cloudflare account, database ID or token");
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!response.ok) throw new Error(`Cloudflare D1 query failed (${response.status})`);
  const result = (await response.json()) as {
    success: boolean;
    result?: { success: boolean; results: Record<string, number | null>[] }[];
  };
  if (!result.success || !result.result?.[0]?.success) throw new Error("Cloudflare D1 query failed");
  return result.result[0].results;
}

export async function runPreview(argv = process.argv.slice(2)) {
  const archive = argv[0];
  if (
    (argv.length !== 1 && argv.length !== 2) ||
    !/^reports_[a-z]{3}\d{1,2}_\d{4}\.tar\.gz$/.test(basename(archive ?? ""))
  )
    throw new Error("Usage: bun scripts/protondb/preview.ts [preview] reports_<date>.tar.gz [manifest.json]");
  const manifestPath = argv[1] || undefined;
  const current = (await query("SELECT max(tested_at) AS cutoff FROM reports WHERE source = 'protondb'"))[0]
    .cutoff;
  const cutoff = current == null ? 0 : Number(current);
  const count = cutoff
    ? (await query("SELECT count(*) AS n FROM reports WHERE source = 'protondb' AND tested_at = ?", [cutoff]))[0].n
    : 0;
  await validateArchiveFile(archive);
  const sha256 = await sha256File(archive);
  let stats: Awaited<ReturnType<typeof preview>>;
  if (manifestPath) {
    const sanitizedPath = join(dirname(manifestPath), previewRecordsFile);
    const sanitized = await open(sanitizedPath, "w");
    let sanitizedReports = 0;
    try {
      stats = await preview(archive, cutoff, {
        archiveHash: sha256,
        onReport: async (report) => {
          await sanitized.write(`${JSON.stringify(report)}\n`);
          sanitizedReports++;
        },
      });
    } finally {
      await sanitized.close();
    }
    await writeFile(
      manifestPath,
      `${JSON.stringify(
        {
          archive: basename(archive),
          sha256,
          cutoff,
          cutoffCount: count,
          accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
          databaseId: process.env.CLOUDFLARE_D1_DATABASE_ID,
          sanitized: {
            file: previewRecordsFile,
            sha256: await sha256File(sanitizedPath),
            reports: sanitizedReports,
          },
          stats,
        },
        null,
        2,
      )}\n`,
    );
  } else {
    stats = await preview(archive, cutoff, { archiveHash: sha256 });
  }
  const ready = stats.invalid === 0 && stats.at_cutoff === count;
  console.log(
    [
      "### ProtonDB import preview",
      "",
      `- **Archive:** \`${basename(archive)}\``,
      `- **SHA-256:** \`${sha256}\``,
      `- **Database cutoff:** ${cutoff ? new Date(cutoff).toISOString() : "none (initial import)"}`,
      `- **Reports at cutoff:** archive ${stats.at_cutoff} / database ${count}`,
      `- **Newer reports:** ${stats.newer}`,
      `- **Affected games:** ${stats.games}`,
      `- **New reports sharing a timestamp:** ${stats.shared_new_timestamps}`,
      `- **Skipped Chromebook reports:** ${stats.skipped}`,
      `- **Invalid records:** ${stats.invalid}`,
      "",
      ready
        ? stats.newer
          ? `**Ready for approval:** ${stats.newer} reports across ${stats.games} games.`
          : "**Nothing newer:** the database already contains every report in this export."
        : "**Do not import:** fix the invalid records or cutoff mismatch first.",
      "",
      "Preview only: no database records were changed.",
    ].join("\n"),
  );
}
if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "resolve") {
    try {
      console.log(archiveName(args[0] ?? ""));
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
  } else {
    runPreview(command === "preview" ? args : process.argv.slice(2)).catch((error) => {
      console.error(`Preview failed: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    });
  }
}
