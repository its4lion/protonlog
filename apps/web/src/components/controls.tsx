import { Button } from "@protonlog/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@protonlog/ui/components/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@protonlog/ui/components/popover";
import { ChevronDown } from "lucide-react";
import { lazy, type ReactNode, Suspense, useState } from "react";
import { date, Loading } from "../lib/api";

export function Disclosure({
  title,
  children,
  className,
  defaultOpen,
  open,
  onOpenChange,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Collapsible className={className} defaultOpen={defaultOpen} open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-muted">
        {title}
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground group-data-panel-open:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent keepMounted className="px-3 pb-3 text-sm">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

const Calendar = lazy(() =>
  import("@protonlog/ui/components/calendar").then(({ Calendar }) => ({ default: Calendar })),
);

export function TestedDateField({ value: initial, latest }: { value: string; latest: string }) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  return (
    <div className="grid min-w-0 gap-1.5 text-sm text-muted-foreground">
      <span>Date tested</span>
      <input type="hidden" name="testedOn" value={value} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              className="h-11 border-input rounded-lg bg-background text-foreground"
              aria-label={`Date tested, ${date(value)}`}
            >
              {date(value)}
            </Button>
          }
        />
        <PopoverContent align="start" className="w-max">
          <Suspense fallback={<Loading />}>
            <Calendar
              mode="single"
              required
              defaultMonth={new Date(`${value}T12:00:00`)}
              selected={new Date(`${value}T12:00:00`)}
              disabled={{ after: new Date(`${latest}T23:59:59`) }}
              onSelect={(day) => {
                setValue(
                  `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
                );
                setOpen(false);
              }}
            />
          </Suspense>
        </PopoverContent>
      </Popover>
    </div>
  );
}
