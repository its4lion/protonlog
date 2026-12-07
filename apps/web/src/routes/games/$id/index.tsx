import { createFileRoute } from "@tanstack/react-router";
import { GamePage } from "../../../features/game/game";

export const Route = createFileRoute("/games/$id/")({ component: GamePage });
