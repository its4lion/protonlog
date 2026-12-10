import { cn } from "@protonlog/ui/lib/utils";
import { type ReactNode, useState } from "react";
import { NavLink } from "../lib/api";
import { actionLinkClassName, filledActionLinkClassName } from "./app-styles";

export function ErrorPage({
  code,
  title,
  description,
  image,
  onRetry,
  detail,
  standalone = false,
}: {
  code?: string;
  title: string;
  description: ReactNode;
  image?: { src: string; width: number; height: number };
  onRetry?: () => void;
  detail?: string;
  standalone?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(image) && !imageFailed;
  return (
    <main
      className={
        standalone ? "grid min-h-svh place-items-center px-4 py-10" : "grid flex-1 place-items-center py-8"
      }
      id="main"
    >
      <div className={cn("mx-auto grid w-full gap-6 text-center", standalone ? "max-w-md" : "max-w-lg")}>
        {standalone ? (
          <NavLink aria-label="ProtonLog home" className="block w-fit justify-self-center" href="/">
            <img alt="" className="size-8 dark:hidden" src="/protonlog-black.svg" />
            <img alt="" className="hidden size-8 dark:block" src="/protonlog-white.svg" />
          </NavLink>
        ) : null}
        {showImage && image ? (
          <img
            alt=""
            className="aspect-[3/2] w-full rounded-xl object-cover"
            decoding="async"
            height={image.height}
            onError={() => setImageFailed(true)}
            src={image.src}
            width={image.width}
          />
        ) : null}
        <div className="grid gap-5">
          <div className="grid gap-2">
            {code ? <p className="font-mono text-xs text-muted-foreground">{code}</p> : null}
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
          {detail ? (
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted p-3 text-left font-mono text-xs">
              {detail}
            </pre>
          ) : null}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onRetry ? (
              <button className={filledActionLinkClassName} onClick={onRetry} type="button">
                Try again
              </button>
            ) : null}
            <NavLink className={onRetry ? actionLinkClassName : filledActionLinkClassName} href="/">
              Go home
            </NavLink>
            {onRetry ? null : (
              <NavLink className={actionLinkClassName} href="/explore">
                Explore reports
              </NavLink>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
