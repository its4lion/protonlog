import { expect, test } from "bun:test";
import { archiveName } from "../protondb/shared";
test("accepts a filename or official export link", () => {
  expect(archiveName("reports_nov1_2026.tar.gz")).toBe("reports_nov1_2026.tar.gz");
  expect(
    archiveName("https://github.com/bdefore/protondb-data/blob/master/reports/reports_nov1_2026.tar.gz"),
  ).toBe("reports_nov1_2026.tar.gz");
  expect(
    archiveName("https://raw.githubusercontent.com/bdefore/protondb-data/master/reports/reports_nov1_2026.tar.gz"),
  ).toBe("reports_nov1_2026.tar.gz");
  for (const value of [
    "",
    "../reports_nov1_2026.tar.gz",
    "https://evil.example/reports_nov1_2026.tar.gz",
    "https://github.com/bdefore/protondb-data/blob/master/reports/reports_nov1_2026.tar.gz?x=y",
  ])
    expect(() => archiveName(value)).toThrow();
});
