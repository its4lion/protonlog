import { expect, spyOn, test } from "bun:test";
import { catalogRoutes } from "../src/routes/catalog";

test("Steam search returns matching games and reports upstream failures", async () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  try {
    fetchSpy.mockResolvedValueOnce(Response.json({ items: [{ id: 4262460, name: "ROB RUN", type: "app" }] }));
    const response = await catalogRoutes.request("http://localhost/api/steam/search?q=rob%20run");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ appId: 4262460, title: "ROB RUN", imageUrl: null }]);

    fetchSpy.mockRejectedValueOnce(new Error("Steam is unavailable"));
    const failure = await catalogRoutes.request("http://localhost/api/steam/search?q=rob%20run");
    expect(failure.status).toBe(503);
  } finally {
    fetchSpy.mockRestore();
  }
});
