import { createFileRoute } from "@tanstack/react-router";
import { Moderation } from "../../features/moderation/moderation";

export const Route = createFileRoute("/moderation/")({ component: Moderation });
