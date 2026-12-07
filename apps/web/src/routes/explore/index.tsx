import { createFileRoute } from "@tanstack/react-router";
import { Explore } from "../../features/catalog/explore";

export const Route = createFileRoute("/explore/")({ component: Explore });
