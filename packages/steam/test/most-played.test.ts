import { expect, spyOn, test } from "bun:test";
import { fetchSteamMostPlayed } from "../src";

test("most-played results preserve chart order and skip unavailable entries", async () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  try {
    fetchSpy.mockResolvedValueOnce(Response.json({ response: { ranks: [{ appid: 10 }, { appid: 20 }, { appid: 30 }, { appid: 10 }] } }));
    fetchSpy.mockResolvedValueOnce(Response.json({ response: { store_items: [
      { appid: 20, success: 1, visible: true, type: 0, name: "Second" },
      { appid: 30, success: 1, visible: false, type: 0, name: "Hidden" },
      { appid: 10, success: 1, visible: true, type: 0, name: "First" },
    ] } }));
    expect(await fetchSteamMostPlayed()).toEqual([{ appId: 10, title: "First" }, { appId: 20, title: "Second" }]);
  } finally {
    fetchSpy.mockRestore();
  }
});
