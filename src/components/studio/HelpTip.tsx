"use client";

// A "?" beside a section's title that opens a short explanation under it, for
// words worth having at hand but not worth a permanent line on the page.
// Opens on click (or Enter/Space), closes on a second click, Escape or a
// click elsewhere.

import { useEffect, useId, useRef, useState } from "react";
import { CircleHelp } from "lucide-react";

export default function HelpTip({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex size-8 items-center justify-center rounded-lg transition hover:bg-foreground/8 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring ${
          open ? "bg-foreground/8 text-foreground" : "text-muted-foreground"
        }`}
      >
        <CircleHelp aria-hidden className="size-[18px]" />
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute right-0 top-full z-30 mt-1.5 w-[min(18rem,calc(100vw-3rem))] rounded-lg border border-border bg-popover p-3 text-[13px] leading-5 text-popover-foreground shadow-[0_12px_32px_-12px_rgba(0,0,0,0.8)]"
      >
        {text}
      </div>
    </div>
  );
}
