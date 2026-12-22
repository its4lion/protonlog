/** Import only an already-previewed ProtonDB archive. Each batch is retry-safe. */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import {
  type ConvertedReport,
  maxArchiveBytes,
  maxPreviewRecordBytes,
  previewManifestSchema,
  previewRecordSchema,
} from "./shared";

type Statement = { sql: string; params: (string | number | null)[] };
type Converted = ConvertedReport;
type Result = { success: boolean; results?: Record<string, unknown>[]; meta?: { changes?: number } };

const maxSanitizedBytes = 4 * 1024 * 1024 * 1024;

export async function d1(statements: Statement[]): Promise<Result[]> {
  const {
    CLOUDFLARE_ACCOUNT_ID: account,
    CLOUDFLARE_D1_DATABASE_ID: database,
    CLOUDFLARE_API_TOKEN: token,
  } = process.env;
  if (!account || !/^[a-f\d]{32}$/i.test(account) || !database || !/^[a-f\d-]{36}$/i.test(database) || !token)
    throw new Error("Invalid D1 configuration");
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ batch: statements }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!response.ok) throw new Error(`D1 request failed (${response.status}); rerun this job to resume`);
  const data = (await response.json()) as { success: boolean; result?: Result[] };
  if (
    !data.success ||
    !data.result ||
    data.result.length !== statements.length ||
    data.result.some((result) => !result.success)
  )
    throw new Error("D1 batch failed; rerun this job to resume");
  return data.result;
}
const stmt = (sql: string, ...params: (string | number | null)[]): Statement => ({ sql, params });
const statsSql = `INSERT INTO game_stats (app_id,total,works,tweaks,issues,blocked,unknown,latest)
 SELECT ?,count(*),coalesce(sum(outcome='works'),0),coalesce(sum(outcome='tweaks'),0),coalesce(sum(outcome='issues'),0),coalesce(sum(outcome='blocked'),0),coalesce(sum(outcome='unknown'),0),max(tested_at)
 FROM reports WHERE app_id=? AND visibility='public'
 ON CONFLICT(app_id) DO UPDATE SET total=excluded.total,works=excluded.works,tweaks=excluded.tweaks,issues=excluded.issues,blocked=excluded.blocked,unknown=excluded.unknown,latest=excluded.latest`;
const ratingSql = `INSERT INTO rating_stats (app_id,total,works,tweaks,issues,blocked,unknown,contributors,next_expiry)
 SELECT ?,count(*),coalesce(sum(outcome='works'),0),coalesce(sum(outcome='tweaks'),0),coalesce(sum(outcome='issues'),0),coalesce(sum(outcome='blocked'),0),coalesce(sum(outcome='unknown'),0),count(DISTINCT CASE WHEN outcome != 'unknown' THEN CASE WHEN source='community' THEN author_id ELSE 'protondb:' || id END END),min(tested_at)+?
 FROM (SELECT outcome,tested_at,source,id,author_id,row_number() OVER (PARTITION BY source,CASE WHEN source='community' THEN author_id ELSE id END,CASE WHEN source='community' THEN platform ELSE '' END ORDER BY tested_at DESC,updated_at DESC,id DESC) AS rn
 FROM reports WHERE app_id=? AND visibility='public' AND tested_at>?) WHERE rn=1
 ON CONFLICT(app_id) DO UPDATE SET total=excluded.total,works=excluded.works,tweaks=excluded.tweaks,issues=excluded.issues,blocked=excluded.blocked,unknown=excluded.unknown,contributors=excluded.contributors,next_expiry=excluded.next_expiry`;
const yearMs = 365 * 86400 * 1000;

export function batchStatements(
  reports: Converted[],
  version: string,
  progress: number,
  now: number,
  skipped = 0,
): Statement[] {
  const statements: Statement[] = [];
  for (const r of reports) {
    statements.push(
      stmt("INSERT INTO games (app_id,title) VALUES (?,?) ON CONFLICT(app_id) DO NOTHING", r.appId, r.title),
    );
    statements.push(
      stmt(
        `INSERT INTO reports (id,short_id,app_id,source,visibility,tested_at,platform,runner,outcome,proton_version,game_version,distro,cpu,gpu,ram,notes,launch_options,details) VALUES (?,?,?,'protondb','public',?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
        r.id,
        r.shortId,
        r.appId,
        r.testedAt,
        r.platform,
        r.runner,
        r.outcome,
        r.protonVersion,
        r.gameVersion,
        r.distro,
        r.cpu,
        r.gpu,
        r.ram,
        r.notes,
        r.launchOptions,
        r.details,
      ),
    );
  }
  for (const id of new Set(reports.map((r) => r.appId))) {
    statements.push(stmt(statsSql, id, id), stmt(ratingSql, id, yearMs, id, now - yearMs));
  }
  statements.push(
    stmt(
      "UPDATE import_runs SET added=?, skipped=? WHERE version=? AND status LIKE 'running:%'",
      progress,
      skipped,
      version,
    ),
  );
  return statements;
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** Read the credential-free sanitization artifact produced by the preview job, never the raw archive. */
export async function* sanitizedRecords(path: string): AsyncGenerator<Converted> {
  const info = await stat(path);
  if (!info.isFile() || info.size === 0) throw new Error("Sanitized preview is not a non-empty file");
  if (info.size > maxSanitizedBytes) throw new Error(`Sanitized preview exceeds ${maxSanitizedBytes} bytes`);
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let lineNumber = 0;
  for await (const line of lines) {
    lineNumber++;
    if (!line) throw new Error(`Empty sanitized record at line ${lineNumber}`);
    if (Buffer.byteLength(line) > maxPreviewRecordBytes)
      throw new Error(`Sanitized record at line ${lineNumber} exceeds ${maxPreviewRecordBytes} bytes`);
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      throw new Error(`Invalid JSON in sanitized record at line ${lineNumber}`);
    }
    const parsed = previewRecordSchema.safeParse(value);
    if (!parsed.success) throw new Error(`Invalid sanitized record at line ${lineNumber}`);
    yield parsed.data as Converted;
  }
}

export async function runImport(argv = process.argv.slice(2)) {
  const [archive, manifestPath] = argv;
  if (!archive || !manifestPath || argv.length !== 2)
    throw new Error("Usage: bun scripts/protondb/import.ts archive manifest.json");
  const manifest = previewManifestSchema.parse(JSON.parse(await readFile(manifestPath, "utf8")));
  if (
    manifest.accountId !== process.env.CLOUDFLARE_ACCOUNT_ID ||
    manifest.databaseId !== process.env.CLOUDFLARE_D1_DATABASE_ID
  )
    throw new Error("Database does not match the approved preview");
  if (basename(archive) !== manifest.archive) throw new Error("Archive name does not match preview");
  if (manifest.stats.invalid || manifest.stats.at_cutoff !== manifest.cutoffCount)
    throw new Error("Preview has invalid records or a mismatched cutoff; do not import");
  if (manifest.sanitized.reports !== manifest.stats.newer)
    throw new Error("Sanitized preview count does not match the approved manifest");
  const sanitizedPath = join(dirname(manifestPath), manifest.sanitized.file);
  const archiveInfo = await stat(archive);
  if (!archiveInfo.isFile() || archiveInfo.size === 0) throw new Error("Archive is not a non-empty file");
  if (archiveInfo.size > maxArchiveBytes) throw new Error(`Archive exceeds ${maxArchiveBytes} bytes`);
  const sanitizedInfo = await stat(sanitizedPath);
  if (!sanitizedInfo.isFile() || sanitizedInfo.size === 0)
    throw new Error("Sanitized preview is not a non-empty file");
  if (sanitizedInfo.size > maxSanitizedBytes)
    throw new Error(`Sanitized preview exceeds ${maxSanitizedBytes} bytes`);
  if ((await sha256File(archive)) !== manifest.sha256)
    throw new Error("Archive does not match the approved preview");
  if ((await sha256File(sanitizedPath)) !== manifest.sanitized.sha256)
    throw new Error("Sanitized preview does not match the approved manifest");
  const status = `running:${manifest.cutoff}`;
  const [existingResult, conflictsResult, currentResult] = await d1([
    stmt("SELECT version,archive,status,added FROM import_runs WHERE version=?", manifest.sha256),
    stmt("SELECT version FROM import_runs WHERE status LIKE 'running:%' AND version<>? LIMIT 1", manifest.sha256),
    stmt("SELECT max(tested_at) AS cutoff FROM reports WHERE source='protondb'"),
  ]);
  const existing = existingResult.results?.[0];
  if (conflictsResult.results?.length) throw new Error("A different import is incomplete; resume it first");
  if (existing?.status === "complete" || existing?.status === "ok") {
    console.log("This archive was already imported.");
    return;
  }
  if (existing && existing.status !== status && String(existing.status).startsWith("running:"))
    throw new Error("This archive has an interrupted import; re-run the failed import job to resume it");
  if (existing && (existing.status !== status || existing.archive !== manifest.archive))
    throw new Error("Import state does not match this preview");
  const currentCutoff = currentResult.results?.[0]?.cutoff == null ? 0 : Number(currentResult.results[0].cutoff);
  if (!existing && currentCutoff !== manifest.cutoff)
    throw new Error("Database changed after the preview; run a new preview");
  if (!existing)
    await d1([
      stmt(
        "INSERT INTO import_runs (version,archive,status,added,skipped,rejected) VALUES (?,?,?,0,0,0)",
        manifest.sha256,
        manifest.archive,
        status,
      ),
    ]);
  const completed = Number(existing?.added ?? 0);
  if (!Number.isSafeInteger(completed) || completed < 0 || completed > manifest.stats.newer)
    throw new Error("Invalid import progress");
  let newer = 0,
    batch: Converted[] = [];
  for await (const report of sanitizedRecords(sanitizedPath)) {
    newer++;
    if (report.testedAt <= manifest.cutoff)
      throw new Error("Sanitized preview contains a report at or before the cutoff");
    if (newer <= completed) continue;
    batch.push(report);
    if (batch.length === 20) {
      await d1(batchStatements(batch, manifest.sha256, newer, Date.now(), manifest.stats.skipped));
      batch = [];
      console.log(`Imported ${newer} / ${manifest.stats.newer}`);
    }
  }
  if (newer !== manifest.stats.newer)
    throw new Error("Report count differs from preview; import remains incomplete");
  if (batch.length) await d1(batchStatements(batch, manifest.sha256, newer, Date.now(), manifest.stats.skipped));
  await d1([
    stmt(
      "UPDATE import_runs SET status='complete',finished_at=?,skipped=? WHERE version=? AND status=? AND added=?",
      Date.now(),
      manifest.stats.skipped,
      manifest.sha256,
      status,
      newer,
    ),
    stmt("UPDATE cache_state SET value = value + 1 WHERE key = 'content'"),
  ]);
  console.log(
    `Imported ${newer} reports from ${manifest.archive}${manifest.stats.skipped ? `; skipped ${manifest.stats.skipped} Chromebook reports` : ""}.`,
  );
}
if (import.meta.main)
  runImport().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
