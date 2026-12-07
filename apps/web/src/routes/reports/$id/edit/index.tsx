import { createFileRoute } from "@tanstack/react-router";
import { Contribute } from "../../../../features/account/account";

export const Route = createFileRoute("/reports/$id/edit/")({ component: EditReport });

function EditReport() {
  return <Contribute edit />;
}
