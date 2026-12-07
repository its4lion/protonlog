import { useState } from "react";
import type { Game } from "../lib/api";

export function GameArtwork({
  game,
  backdrop = false,
}: {
  game: Pick<Game, "app_id" | "image_url">;
  backdrop?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const steam = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.app_id}`;
  const hero = `${steam}/library_hero.jpg`;
  const artwork = backdrop ? [hero, game.image_url] : [game.image_url, hero];
  const source = [...artwork, `${steam}/header.jpg`].find((url) => url && !failed.includes(url));
  if (!source)
    return backdrop ? null : <span className="absolute inset-0 grid place-items-center bg-muted text-muted-foreground" />;
  return (
    <img
      key={source}
      src={source}
      alt=""
      className="size-full object-cover transition-transform duration-150 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      loading={backdrop ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed((urls) => [...urls, source])}
    />
  );
}
