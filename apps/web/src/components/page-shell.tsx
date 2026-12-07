import { cn } from "@protonlog/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";
import { panelClassName } from "./app-styles";

export function PageShell({
  children,
  width = "standard",
  className,
}: {
  children: ReactNode;
  width?: "standard" | "narrow";
  className?: string;
}) {
  return (
    <main
      id="main"
      className={cn(
        "@container mx-auto w-full min-w-0 max-w-5xl flex-1 py-4 pb-12 sm:py-6 sm:pb-12",
        width === "narrow" && "max-w-[790px]",
        className,
      )}
    >
      {children}
    </main>
  );
}

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cn(panelClassName, className)} />;
}
