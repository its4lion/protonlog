import { createFileRoute } from "@tanstack/react-router";
import { ContributePage } from "../../features/contribute/contribute";

export const Route = createFileRoute("/contribute/")({ component: ContributePage });
