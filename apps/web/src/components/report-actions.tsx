import { useState } from "react";
import { Alert } from "@protonlog/ui/components/alert";
import { Button } from "@protonlog/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@protonlog/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@protonlog/ui/components/dropdown-menu";
import { toast } from "@protonlog/ui/components/toast";
import { FlagIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { mutate, NavLink, type Report, type Session } from "../lib/api";
import { FlagReportDialog } from "./flag-report-dialog";
import { PendingButton } from "./widgets";

export function ReportActions({
  report,
  user,
  onDeleted,
}: {
  report: Report;
  user?: Session | null;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const title = report.title ?? "this report";
  async function remove() {
    setPending(true);
    setError("");
    try {
      await mutate(`/api/reports/${report.id}`, undefined, "DELETE");
      setDeleting(false);
      onDeleted();
      toast.add({ title: "Report deleted", type: "success" });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Report actions" />}
        >
          <MoreHorizontalIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem render={<NavLink href={`/reports/${report.id}/edit`} />}>
            <PencilIcon aria-hidden />
            Edit report
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setFlagging(true)}>
            <FlagIcon aria-hidden />
            Flag report
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
            <Trash2Icon aria-hidden />
            Delete report
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this report?</DialogTitle>
            <DialogDescription>
              Your report for {title} will be removed from ProtonLog and your profile. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {error && <Alert variant="destructive">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <PendingButton type="button" variant="destructive" loading={pending} onClick={() => void remove()}>
              Delete report
            </PendingButton>
          </div>
        </DialogContent>
      </Dialog>
      <FlagReportDialog report={report} user={user} open={flagging} onOpenChange={setFlagging} />
    </>
  );
}
