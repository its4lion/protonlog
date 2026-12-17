import { createFileRoute } from "@tanstack/react-router";
import { ContributePage } from "../../../../features/contribute/contribute";

export const Route = createFileRoute("/reports/$id/edit/")({ component: EditReport });

function EditReport() {
  const { id } = Route.useParams();
  return <ContributePage editId={id} />;
}
