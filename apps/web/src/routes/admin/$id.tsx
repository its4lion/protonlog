import { createFileRoute } from "@tanstack/react-router";
import { AccountDetails } from "../../features/admin/accounts";

export const Route = createFileRoute("/admin/$id")({ component: AccountDetails });
