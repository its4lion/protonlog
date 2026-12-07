import { createFileRoute } from "@tanstack/react-router";
import { Library } from "../../features/catalog/catalog";

export const Route = createFileRoute("/library/")({ component: Library });
