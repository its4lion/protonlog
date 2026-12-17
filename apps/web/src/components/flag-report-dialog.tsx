import { type FormEvent, useId, useState } from "react";
import { Alert } from "@protonlog/ui/components/alert";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@protonlog/ui/components/dialog";
import { Textarea } from "@protonlog/ui/components/textarea";
import {
  actionLinkClassName,
  dialogActionsClassName,
  fieldLabelClassName,
  filledActionLinkClassName,
  primaryButtonClassName,
  textareaClassName,
} from "./app-styles";
import { Select } from "../features/catalog/catalog";
import { date, mutate, permalink, type Report, type Session, signIn } from "../lib/api";
import { PendingButton, SuccessAlert } from "./widgets";

export function FlagReportDialog({
  report,
  user,
  open,
  onOpenChange,
  onSent,
}: {
  report: Pick<Report, "id" | "app_id" | "short_id" | "tested_at">;
  user?: Session | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: () => void;
}) {
  const detailsId = useId();
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const input = Object.fromEntries(new FormData(event.currentTarget));
    if (!input.reason) {
      setStatus("Choose a reason.");
      setPending(false);
      return;
    }
    try {
      await mutate(`/api/reports/${report.id}/flag`, input);
      setStatus("sent");
      onSent?.();
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  const close = (label: string) => <DialogClose className={actionLinkClassName}>{label}</DialogClose>;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setStatus("");
      }}
    >
      <DialogContent className="max-h-[min(34rem,calc(100dvh-2rem))] overflow-auto border-input bg-card">
        <DialogHeader>
          <DialogTitle>Flag report</DialogTitle>
          <DialogDescription>
            Report from {date(report.tested_at)}. Your flag goes to ProtonLog moderators.
          </DialogDescription>
        </DialogHeader>
        {status === "sent" ? (
          <div className="grid gap-[13px]">
            <SuccessAlert>Report flagged for review.</SuccessAlert>
            <div className={dialogActionsClassName}>{close("Done")}</div>
          </div>
        ) : !user ? (
          <div className={dialogActionsClassName}>
            {close("Cancel")}
            <a className={filledActionLinkClassName} href={signIn(permalink(report.app_id, report.short_id, true))}>
              Sign in with Steam
            </a>
          </div>
        ) : (
          <form className="grid gap-[13px]" onSubmit={submit}>
            <Select
              required
              label="Reason"
              name="reason"
              options={{
                "": "Choose a reason",
                spam: "Spam",
                harassment: "Harassment",
                privacy: "Private information",
                "wrong-game": "Wrong game or configuration",
                other: "Other",
              }}
            />
            <label className={fieldLabelClassName} htmlFor={detailsId}>
              <span>Details (optional)</span>
              <Textarea id={detailsId} className={textareaClassName} name="detail" maxLength={400} rows={4} />
            </label>
            {status && <Alert variant="destructive">{status}</Alert>}
            <div className={dialogActionsClassName}>
              {close("Cancel")}
              <PendingButton className={primaryButtonClassName} type="submit" loading={pending}>
                Send to moderators
              </PendingButton>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
