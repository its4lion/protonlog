import { type SQL, type SQLWrapper, sql } from "drizzle-orm";
import { type AnySQLiteColumn, integer, sqliteTable } from "drizzle-orm/sqlite-core";
import { flags, reports } from "./schema";

// The existing FTS5 virtual table is created by a custom migration.
export const gameSearchIndex = sqliteTable("games_fts", { rowid: integer().notNull() });

export function matchesGameTitle(query: string) {
  return sql`games_fts MATCH ${query}`;
}

export function includesText(field: SQLWrapper, value: string) {
  return sql`instr(lower(coalesce(${field}, '')), lower(${value})) > 0`;
}

export function includesReportText(value: string) {
  return includesText(
    sql`coalesce(${reports.notes}, '') || ' ' || coalesce(${reports.launchOptions}, '') || ' ' || coalesce(${reports.details}, '')`,
    value,
  );
}

export function hasReportIssue(check: string) {
  return sql`json_extract(${reports.details}, ${`$.checks.${check}.status`}) = 'issue'`;
}

export function jsonArrayContains(column: SQLWrapper, encodedArray: string) {
  return sql`${column} IN (SELECT value FROM json_each(${encodedArray}))`;
}

export function steamLibraryIds(encodedLibrary: string) {
  return sql`(SELECT json_extract(value, '$.appId') FROM json_each(${encodedLibrary}))`;
}

export function steamLibraryPlaytime(appId: SQLWrapper, encodedLibrary: string) {
  return sql`(SELECT json_extract(value, '$.minutes') FROM json_each(${encodedLibrary})
    WHERE json_extract(value, '$.appId') = ${appId} LIMIT 1)`;
}

// Read the SQLite representation for HTTP fields that expose raw JSON or epoch milliseconds.
export function storedValue<T>(column: AnySQLiteColumn) {
  return sql<T>`${column}`.as(column.name);
}

export function insertValue<T>(column: AnySQLiteColumn<{ data: T }>, value: T | null) {
  return sql`${sql.param(value, column)}`.as(column.name);
}

export function scalar<T>(query: SQLWrapper) {
  return sql<T>`(${query})`;
}

export function zeroIfMissing(expression: SQLWrapper) {
  return sql<number>`coalesce(${expression}, 0)`;
}

export function excluded(column: AnySQLiteColumn) {
  return sql`excluded.${sql.identifier(column.name)}`;
}

// Use a literal predicate matching the corresponding SQLite partial indexes.
export function reportVisibility(visibility: "public") {
  return sql`${reports.visibility} = ${sql`${visibility}`.inlineParams()}`;
}

export function unresolvedFlagsJson(reportId: SQLWrapper): SQL.Aliased<string> {
  return sql<string>`(SELECT json_group_array(json_object('id', ${flags.id}, 'reason', ${flags.reason}, 'detail', ${flags.detail}))
    FROM ${flags} WHERE ${flags.reportId} = ${reportId} AND ${flags.resolvedAt} IS NULL)`.as("flags");
}
