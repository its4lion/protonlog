import { Button } from "@protonlog/ui/components/button";
import { Input } from "@protonlog/ui/components/input";
import { toast } from "@protonlog/ui/components/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@protonlog/ui/components/tooltip";
import { Check, Link2 } from "lucide-react";
import { useState } from "react";

export function CopyLinkButton({ href, date }: { href: string; date?: { dateTime: string; label: string } }) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const [shareUrl, setShareUrl] = useState("");

  async function copyLink() {
    const url = new URL(href, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
      toast.add({ title: "Report link copied", type: "success" });
    } catch {
      setShareUrl(url);
      setStatus("manual");
    }
  }

  return (
    <div className="grid justify-items-end gap-1">
      {date ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                className="inline-flex h-auto cursor-pointer items-center gap-2 py-0.5 text-muted-foreground hover:text-primary hover:underline"
                type="button"
                onClick={copyLink}
                aria-label={`Copy report link for ${date.label}`}
              >
                <time dateTime={date.dateTime}>{date.label}</time>
                {status === "copied" && <Check size={14} aria-hidden />}
              </Button>
            }
          />
          <TooltipContent>Copy report link</TooltipContent>
        </Tooltip>
      ) : (
        <Button className="text-muted-foreground hover:text-foreground" variant="ghost" onClick={copyLink}>
          {status === "copied" ? <Check aria-hidden /> : <Link2 aria-hidden />}
          {status === "copied" ? "Link copied" : "Copy link"}
        </Button>
      )}
      <span className="sr-only" role="status">
        {status === "copied"
          ? "Link copied to clipboard."
          : status === "manual"
            ? "Select and copy the shareable link."
            : ""}
      </span>
      {status === "manual" && (
        <Input
          aria-label={date ? "Report link" : "Shareable link"}
          className="w-[min(100%,15.625rem)] border-border bg-background px-2 py-1 text-sm"
          value={shareUrl}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
