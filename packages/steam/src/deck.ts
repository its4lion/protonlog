const checks: Record<string, string> = {
  DefaultControllerConfigFullyFunctional: "The default controller layout can operate the entire game.",
  ControllerGlyphsMatchDeckDevice: "The game displays Steam Deck button icons.",
  InterfaceTextIsLegible: "Interface text is readable on the Deck screen.",
  DefaultConfigurationIsPerformant: "The default graphics settings perform well on Deck.",
  ControllerGlyphsDoNotMatchDeckDevice: "Some prompts use keyboard or other controller icons.",
  TextInputDoesNotAutomaticallyInvokesKeyboard: "You may need to open the on-screen keyboard manually.",
  InterfaceTextIsNotLegible: "Some in-game text may be difficult to read on Deck.",
  DefaultControllerConfigNotFullyFunctional: "Some actions require a different controller layout or another input device.",
  RequiresManualKeyboardInvoke: "You may need to open the on-screen keyboard manually.",
  UnsupportedAntiCheat: "The anti-cheat configuration is unsupported on Deck.",
  UnsupportedAntiCheatConfiguration: "The anti-cheat configuration is unsupported on Deck.",
  UnsupportedAntiCheat_Other: "The game's anti-cheat prevents it from running on Deck.",
  UnsupportedGraphicsPerformance: "Valve found performance problems when testing on Deck.",
  UnstablePerformance: "Valve found unstable performance when testing on Deck.",
  RequiresInternetConnection: "An internet connection is required.",
};

export type DeckResult = {
  appid?: number;
  resolved_category?: number;
  resolved_items?: { display_type?: number; loc_token?: string }[];
};

export function deckChecks(result: DeckResult | undefined) {
  return (result?.resolved_items ?? []).flatMap(({ loc_token, display_type }) => {
    const key = loc_token?.replace(/^#SteamDeckVerified_TestResult_/, "");
    const label = key && checks[key];
    return label ? [{ label, positive: display_type === 4 }] : [];
  });
}
