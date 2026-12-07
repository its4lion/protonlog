import { Button } from "@protonlog/ui/components/button";
import { motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { type ReactNode, useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

function subscribeMedia(callback: () => void) {
  const media = window.matchMedia("(min-width: 1600px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
function subscribeEffects(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduced-effects"] });
  return () => observer.disconnect();
}
export function FilterDock({
  id,
  open,
  onClose,
  children,
}: {
  id?: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const hasSpace = useSyncExternalStore(
    subscribeMedia,
    () => window.matchMedia("(min-width: 1600px)").matches,
    () => false,
  );
  const reducedEffects = useSyncExternalStore(
    subscribeEffects,
    () => document.documentElement.hasAttribute("data-reduced-effects"),
    () => false,
  );
  const reducedMotion = useReducedMotion();
  return createPortal(
    <div
      className={`fixed top-14 bottom-0 right-[max(0px,calc((100vw-64rem)/2-18rem))] z-40 w-[min(18rem,100vw)] overflow-hidden ${open ? "" : "pointer-events-none"}`}
    >
      <motion.aside
        id={id}
        aria-labelledby={titleId}
        aria-hidden={!open}
        inert={!open}
        initial={false}
        animate={{ x: open ? "0%" : hasSpace ? "-100%" : "100%" }}
        transition={{ duration: reducedMotion || reducedEffects ? 0 : open ? 0.3 : 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 overflow-y-auto border-x border-t border-border bg-background p-5 shadow-xl"
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold">
            Filters
          </h2>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close filters" onClick={onClose}>
            <X aria-hidden />
          </Button>
        </div>
        {children}
      </motion.aside>
    </div>,
    document.body,
  );
}
