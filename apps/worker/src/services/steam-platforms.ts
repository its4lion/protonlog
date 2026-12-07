import { games } from "@protonlog/d1";
import { fetchNativeLinuxSupport } from "@protonlog/steam";
import { and, inArray, isNull, lt, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

const batchSize = 96;
const batchesPerRun = 4;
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
  const updates = await Promise.all(
    batches.map(async (appIds) => {
      const support = await fetchNativeLinuxSupport(appIds);
      return [true, false, undefined].flatMap((nativeLinux) => {
        const matching = appIds.filter((id) => support.get(id) === nativeLinux);
        return matching.length
          ? [
              db
                .update(games)
                .set({ nativeLinux, platformsCheckedAt: checkedAt })
                .where(and(due, inArray(games.appId, matching))),
            ]
          : [];
      });
    }),
  );
  const [first, ...rest] = updates.flat();
  await db.batch([first, ...rest]);
  return dueGames.length;
}
