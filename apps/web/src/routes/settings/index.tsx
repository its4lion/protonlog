import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "../../features/account/account";

export const Route = createFileRoute("/settings/")({ component: Settings });
