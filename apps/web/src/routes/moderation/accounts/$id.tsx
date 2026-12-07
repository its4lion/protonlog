import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/moderation/accounts/$id")({
  beforeLoad: ({ params, location }) => {
    throw redirect({ to: "/admin/$id", params: { id: params.id }, search: location.search, replace: true });
  },
});
