import { expect, test } from "bun:test";
import { mkdtemp, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  archiveRecords,
  maxArchiveEntries,
  preview,
  records,
  tarEnvironment,
  validateArchiveListing,
} from "../protondb/preview";
import { maxArchiveBytes } from "../protondb/shared";

async function archive(values: unknown[], run: (path: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "protonlog-preview-"));
  try {
    await writeFile(join(dir, "reports_piiremoved.json"), JSON.stringify(values));
    const tar = Bun.spawn(["tar", "-czf", join(dir, "reports_test.tar.gz"), "-C", dir, "reports_piiremoved.json"]);
    if ((await tar.exited) !== 0) throw new Error("Failed to create test archive");
    await run(join(dir, "reports_test.tar.gz"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("preview counts new reports, games, and timestamps shared between reports", async () => {
  const report = (timestamp: number, app = "10") => ({
    timestamp,
    app: { title: `Game ${app}`, steam: { appId: app } },
  });
  await archive([report(1), report(2), report(3), report(3, "20")], async (path) => {
    expect(await preview(path, 2000)).toEqual({
      older: 1,
      at_cutoff: 1,
      newer: 2,
      skipped: 0,
      invalid: 0,
      games: 2,
      shared_new_timestamps: 2,
    });
  });
});

test("preview identifies invalid records and game IDs", async () => {
  await archive(
    [
      { timestamp: 3, app: { title: "Bad ID", steam: { appId: "bad" } } },
      { timestamp: 4, app: { title: "No ID", steam: {} } },
      { timestamp: null },
    ],
    async (path) => {
      expect(await preview(path, 2000)).toMatchObject({ newer: 2, invalid: 3, games: 0 });
    },
  );
});

test("skips newer Chromebook reports without blocking the import", async () => {
  await archive(
    [
      {
        ...{ timestamp: 3, app: { title: "Chromebook game", steam: { appId: "10" } } },
        systemInfo: { os: "ChromeOS - Borealis (Arch Linux)" },
      },
      { timestamp: 4, app: { title: "Normal game", steam: { appId: "20" } } },
    ],
    async (path) => {
      expect(await preview(path, 2000)).toMatchObject({ newer: 1, skipped: 1, invalid: 0, games: 1 });
    },
  );
});

test("stream parser handles nested JSON, escaped text, UTF-8 boundaries and malformed input", async () => {
  const encoded = new TextEncoder().encode(
    JSON.stringify([{ text: 'é, } \\"', nested: [1, { a: true }] }, null, 3]),
  );
  async function* bytes() {
    for (const b of encoded) yield Uint8Array.of(b);
  }
  const values = [];
  for await (const value of records(bytes())) values.push(value);
  expect(values).toEqual([{ text: 'é, } \\"', nested: [1, { a: true }] }, null, 3]);
  async function* bad() {
    yield new TextEncoder().encode('[{"a":1},');
  }
  expect(async () => {
    for await (const _ of records(bad())) {
    }
  }).toThrow();
});

test("validates archive listings and caps entry counts", () => {
  expect(() => validateArchiveListing("reports_piiremoved.json")).not.toThrow();
  expect(() => validateArchiveListing("reports_piiremoved.json\n")).not.toThrow();
  expect(() => validateArchiveListing("")).toThrow();
  expect(() => validateArchiveListing("reports_piiremoved.json\nreports_piiremoved.json\n")).toThrow();
  expect(() =>
    validateArchiveListing(
      `${Array.from({ length: maxArchiveEntries + 1 }, (_, index) => `file${index}`).join("\n")}\n`,
    ),
  ).toThrow();
});

test("rejects oversized archives before invoking tar", async () => {
  const dir = await mkdtemp(join(tmpdir(), "protonlog-preview-"));
  try {
    const path = join(dir, "reports_test.tar.gz");
    await writeFile(path, "");
    await truncate(path, maxArchiveBytes + 1);
    expect(async () => {
      for await (const _ of archiveRecords(path)) {
      }
    }).toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("spawns tar with only a minimal environment", () => {
  expect(tarEnvironment).toEqual({ PATH: expect.any(String), LANG: "C" });
  expect(Object.keys(tarEnvironment).sort()).toEqual(["LANG", "PATH"]);
});

test("preview emits converted records for the sanitized import artifact", async () => {
  const report = (timestamp: number) => ({ timestamp, app: { title: "Game", steam: { appId: "10" } } });
  await archive([report(1), report(3), report(4)], async (path) => {
    const emitted = [];
    const stats = await preview(path, 2000, {
      archiveHash: "a".repeat(64),
      onReport: (value) => {
        emitted.push(value);
      },
    });
    expect(stats).toMatchObject({ older: 1, newer: 2, invalid: 0 });
    expect(emitted).toHaveLength(stats.newer);
    expect(emitted[0].id).toMatch(/^[a-f0-9]{64}$/);
    expect(emitted[0].id).not.toBe(emitted[1].id);
    expect(emitted.every((value) => value.testedAt > 2000)).toBe(true);
  });
});
