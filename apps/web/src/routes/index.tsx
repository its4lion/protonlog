import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../features/catalog/home";

export const Route = createFileRoute("/")({ component: Home });
