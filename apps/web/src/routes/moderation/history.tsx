import { createFileRoute } from "@tanstack/react-router";
import { ModerationHistory } from "../../features/moderation/history";

export const Route = createFileRoute("/moderation/history")({ component: ModerationHistory });
