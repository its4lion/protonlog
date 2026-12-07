import { afterEach, expect, test } from "bun:test";
import { fetchNativeLinuxSupport, fetchSteamPlatformSupport } from "../src";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("maps native Linux and Steam Deck categories from StoreBrowse", async () => {
  globalThis.fetch = (async () =>
    Response.json({
      response: {
        store_items: [
          { appid: 10, success: 1, platforms: { windows: true, steamos_linux: true, steam_deck_compat_category: 3 } },
          { appid: 20, success: 1, platforms: { windows: true, steamos_linux: false, steam_deck_compat_category: 1 } },
          { appid: 30, success: 1, platforms: { windows: true, steam_deck_compat_category: 0 } },
          { appid: 40, success: 0, platforms: { windows: true } },
        ],
      },
    })) as unknown as typeof fetch;

  const support = await fetchSteamPlatformSupport([10, 20, 30, 40]);
  expect(support.get(10)).toEqual({ nativeLinux: true, deckStatus: "verified" });
  expect(support.get(20)).toEqual({ nativeLinux: false, deckStatus: "unsupported" });
  expect(support.get(30)).toEqual({ nativeLinux: false, deckStatus: "unknown" });
  expect(support.has(40)).toBe(false);

  const native = await fetchNativeLinuxSupport([10, 20, 30]);
  expect([...native]).toEqual([
    [10, true],
    [20, false],
    [30, false],
  ]);
});
