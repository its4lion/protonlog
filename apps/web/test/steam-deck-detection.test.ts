import { expect, test } from "bun:test";
import { mayBeSteamDeck } from "../src/features/account/steam-deck-detection";

test("suggests a Steam Deck for Linux at the expected screen size", () => {
  expect(mayBeSteamDeck("Mozilla/5.0 (X11; Linux x86_64)", 1280, 800, 1)).toBe(true);
  expect(mayBeSteamDeck("Linux", 1024, 640, 1.25)).toBe(true);
});

test("does not suggest a Steam Deck when the browser or display does not match", () => {
  expect(mayBeSteamDeck("Windows NT", 1280, 800, 1)).toBe(false);
  expect(mayBeSteamDeck("Linux", 1920, 1080, 1)).toBe(false);
  expect(mayBeSteamDeck("Linux", 1280, 800, 2)).toBe(false);
});
