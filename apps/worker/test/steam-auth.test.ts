import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { authFor } from "@protonlog/auth";

test("Steam creates and reuses a user through the D1 adapter", async () => {
  const db = new Database(":memory:");
  const originalFetch = globalThis.fetch;
  try {
    const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
    for (const file of (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort()) db.exec(await readFile(new URL(file, dir), "utf8"));
    const binding = { prepare(sql: string) { return { bind(...params: unknown[]) {
      const statement = db.query(sql);
      return {
        async raw() { return statement.values(...params as never[]); },
        async all() { return { results: statement.all(...params as never[]) }; },
        async run() { statement.run(...params as never[]); return { success: true, meta: { changes: db.changes } }; },
      };
    } }; } };
    const auth = authFor({ DB: binding as never, BETTER_AUTH_SECRET: "test-secret-with-at-least-32-characters-long", STEAM_WEB_API_KEY: "test", APP_ORIGIN: "http://localhost" });
    if (!auth) throw new Error("Auth unavailable");
    let profileName = "Player";
    let profileAvailable = true;
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).startsWith("https://steamcommunity.com/openid/login")) return new Response("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n");
      if (String(input).startsWith("https://api.steampowered.com/")) return profileAvailable ? Response.json({ response: { players: [{ steamid: "76561198000000000", personaname: profileName, avatarfull: "https://avatars.steamstatic.com/avatar.jpg", profileurl: "https://steamcommunity.com/id/player" }] } }) : new Response("Unavailable", { status: 503 });
      throw new Error(`Unexpected fetch: ${input}`);
    }) as typeof fetch;
    async function login(nonce: string) {
      const start = await auth!.handler(new Request("http://localhost/api/auth/steam/login", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost" }, body: JSON.stringify({ callbackURL: "/profile", errorCallbackURL: "/profile?status=signin-failed" }) }));
      expect(start.status).toBe(200);
      const returnTo = new URL((await start.json() as { url: string }).url).searchParams.get("openid.return_to")!;
      const callback = new URL(returnTo);
      const claimed = "https://steamcommunity.com/openid/id/76561198000000000";
      for (const [key, value] of Object.entries({
        "openid.ns": "http://specs.openid.net/auth/2.0", "openid.mode": "id_res", "openid.op_endpoint": "https://steamcommunity.com/openid/login", "openid.claimed_id": claimed,
        "openid.identity": claimed, "openid.return_to": returnTo, "openid.response_nonce": `${new Date().toISOString().slice(0, 19)}Z${nonce}`,
        "openid.assoc_handle": "handle", "openid.signed": "op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle", "openid.sig": "c2lnbmF0dXJl",
      })) callback.searchParams.set(key, value);
      const cookie = start.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
      return auth!.handler(new Request(callback, { headers: { cookie } }));
    }
    const [first, second] = await Promise.all([login("first"), login("second")]);
    expect(first.headers.get("location")).toBe("/profile");
    const user = db.query("SELECT id, steam_id FROM user").get() as { id: string; steam_id: string };
    expect(user.steam_id).toBe("76561198000000000");
    expect(second.headers.get("location")).toBe("/profile");
    expect((await login("existing")).headers.get("location")).toBe("/profile");
    expect(db.query("SELECT count(*) AS count FROM user").get()).toEqual({ count: 1 });
    expect(db.query("SELECT count(*) AS count FROM account").get()).toEqual({ count: 1 });
    expect(db.query("SELECT count(*) AS count FROM session").get()).toEqual({ count: 3 });
    profileName = "Updated Player";
    expect((await login("updated")).headers.get("location")).toBe("/profile");
    expect(db.query("SELECT name, image FROM user").get()).toEqual({ name: "Updated Player", image: "https://avatars.steamstatic.com/avatar.jpg" });
    profileAvailable = false;
    expect((await login("unavailable")).headers.get("location")).toBe("/profile");
    expect(db.query("SELECT name, image FROM user").get()).toEqual({ name: "Updated Player", image: "https://avatars.steamstatic.com/avatar.jpg" });
  } finally { globalThis.fetch = originalFetch; db.close(); }
});
