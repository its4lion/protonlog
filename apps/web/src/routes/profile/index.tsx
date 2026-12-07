import { createFileRoute } from "@tanstack/react-router";
import { Profile } from "../../features/account/account";

export const Route = createFileRoute("/profile/")({ component: Profile });
