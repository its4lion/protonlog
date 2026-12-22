import { games } from "@protonlog/d1";
import type { DeckStatus } from "@protonlog/catalog";
import { fetchSteamPlatformSupport } from "@protonlog/steam";
import { and, inArray, isNull, lt, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { bumpContentVersion } from "./cache";

const batchSize = 96;
const batchesPerRun = 8;
const refreshInterval = 30 * 24 * 60 * 60 * 1000;

export async function syncSteamPlatforms(binding: D1Database, checkedAt = new Date()) {
  const db = drizzle(binding);
  const unchecked = isNull(games.platformsCheckedAt);
  const expired = lt(games.platformsCheckedAt, new Date(checkedAt.getTime() - refreshInterval));
  const due = or(unchecked, expired);
  const limit = batchSize * batchesPerRun;
  const selectGames = () =>
    db.select({ appId: games.appId }).from(games).orderBy(games.platformsCheckedAt, games.appId);
  const dueGames = await selectGames().where(unchecked).limit(limit);
  if (dueGames.length < limit) {
    dueGames.push(
      ...(await selectGames()
        .where(expired)
        .limit(limit - dueGames.length)),
    );
  }
  if (!dueGames.length) return 0;

  const batches = [];
  for (let offset = 0; offset < dueGames.length; offset += batchSize) {
    batches.push(dueGames.slice(offset, offset + batchSize).map(({ appId }) => appId));
  }
  let updated = 0;
  for (const appIds of batches) {
    const support = await fetchSteamPlatformSupport(appIds);
    const groups = new Map<
      string,
      { nativeLinux: boolean | null; deckStatus: DeckStatus | null; appIds: number[] }
    >();
    for (const appId of appIds) {
      const value = support.get(appId);
      if (!value) continue;
      const nativeLinux = value.nativeLinux ?? null;
      const deckStatus = value.deckStatus ?? null;
      const key = `${nativeLinux}:${deckStatus}`;
      const group = groups.get(key);
      if (group) group.appIds.push(appId);
      else groups.set(key, { nativeLinux, deckStatus, appIds: [appId] });
    }
    const statements = [...groups.values()].map(({ nativeLinux, deckStatus, appIds: matching }) =>
      db
        .update(games)
        .set({ nativeLinux, deckStatus, platformsCheckedAt: checkedAt })
        .where(and(due, inArray(games.appId, matching))),
    );
    const [first, ...rest] = statements;
    if (first) await db.batch([first, ...rest]);
    updated += [...groups.values()].reduce((total, group) => total + group.appIds.length, 0);
  }
  if (updated > 0) await bumpContentVersion(binding);
  return updated;
}
