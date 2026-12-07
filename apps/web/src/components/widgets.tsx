import { Alert } from "@protonlog/ui/components/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { Button } from "@protonlog/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@protonlog/ui/components/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@protonlog/ui/components/empty";
import { Spinner } from "@protonlog/ui/components/spinner";
import type { ComponentProps, ReactElement, ReactNode } from "react";

export function PendingButton({
  loading,
  disabled,
  children,
  ...props
}: ComponentProps<typeof Button> & { loading: boolean }) {
  return (
    <Button {...props} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading && <Spinner aria-hidden="true" className="motion-reduce:animate-none" />}
      {children}
    </Button>
  );
}

export function SuccessAlert({ children }: { children: ReactNode }) {
  return (
    <Alert className="border-emerald-500/30 text-emerald-700 dark:text-emerald-300" role="status">
      {children}
    </Alert>
  );
}

export function ContributorAvatar({ src, fallback = "?" }: { src?: string; fallback?: string }) {
  return (
    <Avatar className="size-12 flex-none rounded-md border border-border">
      {src && <AvatarImage className="object-cover" src={src} alt="" />}
      <AvatarFallback className="bg-muted font-semibold text-muted-foreground">{fallback}</AvatarFallback>
    </Avatar>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Empty className="rounded-xl border border-border bg-card px-5 py-9">
      <EmptyHeader>
        <EmptyTitle>
          <h3 className="text-xl font-bold">{title}</h3>
        </EmptyTitle>
        {description && <EmptyDescription className="max-w-[68ch] leading-relaxed text-muted-foreground">{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function ReportDialog({
  title,
  description,
  trigger,
  className,
  children,
  ...props
}: Pick<ComponentProps<typeof Dialog>, "open" | "onOpenChange"> & {
  title: string;
  description: string;
  trigger: ReactElement;
  className: string;
  children: ReactNode;
}) {
  return (
    <Dialog {...props}>
      <DialogTrigger render={trigger} />
      <DialogContent className={className}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
