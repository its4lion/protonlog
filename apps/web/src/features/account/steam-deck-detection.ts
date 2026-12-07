export function mayBeSteamDeck(userAgent: string, screenWidth: number, screenHeight: number, pixelRatio: number) {
  return userAgent.toLowerCase().includes("linux") &&
    screenWidth * pixelRatio === 1280 && screenHeight * pixelRatio === 800;
}
