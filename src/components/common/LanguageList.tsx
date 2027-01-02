"use client";

// The look and the behaviour of the language button, shared by the site
// (LanguageSwitcher) and the Studio (LocaleSwitch), which change the language
// in different ways: `option` is the button for one of the other two.
//
// Closed it is one small button. Open, the same ground grows to hold the
// others under it (or over it, with `up`). Closes on a choice, a press
// anywhere else, Escape, and when the keyboard moves past it.

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { locales, localeNames, localeShort, type Locale } from "@/src/lib/i18n/config";

export interface LanguageOptionProps {
  className: string;
  title: string;
  "aria-label": string;
  lang: string;
  tabIndex: number;
}

export default function LanguageList({
  label,
  active,
  option,
  up = false,
  className = "",
}: {
  /** "Language", for the button. */
  label: string;
  active: Locale;
  option: (locale: Locale, props: LanguageOptionProps) => React.ReactElement<{ type?: string }>;
  /** Opens upwards: where there is no room under it. */
  up?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const options = [...(box.current?.querySelectorAll<HTMLElement>("[data-option]") ?? [])];
      const at = options.findIndex((o) => o.contains(document.activeElement));
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const to = (at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + options.length) % options.length;
        options[to]?.querySelector<HTMLElement>("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const others = locales.filter((l) => l !== active);

  return (
    // Holds the closed button's place, so nothing beside it moves when it opens.
    <div ref={box} role="group" aria-label={label} data-language={open ? "open" : "closed"} className={`relative h-7 w-[46px] shrink-0 ${className}`}>
      <div
        // Its own frosted ground rather than a tint of whatever is behind it:
        // the top bar is transparent over a hero photograph until you scroll,
        // so it has to read on a photo as well as on the page.
        className={`absolute inset-x-0 flex overflow-hidden rounded-lg backdrop-blur-md transition-[background-color,box-shadow] duration-200 ${
          up ? "bottom-0 flex-col-reverse" : "top-0 flex-col"
        } ${
          open
            ? "bg-popover shadow-[0_14px_30px_-12px_rgba(0,0,0,0.9)] ring-1 ring-foreground/15"
            : "bg-[color-mix(in_oklab,var(--background)_82%,transparent)] ring-1 ring-foreground/12 hover:ring-foreground/25"
        }`}
      >
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={`${label}: ${localeNames[active]}`}
          title={localeNames[active]}
          onClick={() => setOpen((v) => !v)}
          className="flex h-7 shrink-0 items-center justify-center gap-0.5 pl-1 text-[11px] font-bold leading-none text-foreground outline-offset-[-2px]"
        >
          {localeShort[active]}
          <ChevronDown
            aria-hidden
            className={`size-3 text-foreground/60 transition-transform duration-300 ${open !== up ? "rotate-180" : ""}`}
            strokeWidth={2.5}
          />
        </button>
        {/* 0fr to 1fr: the height grows with no number for it written down. */}
        <div
          className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
        >
          <ul id={listId} aria-hidden={!open} className="min-h-0 overflow-hidden">
            {others.map((loc, i) => (
              <li
                key={loc}
                data-option
                className={`border-foreground/10 transition-[opacity,transform] duration-300 ${up ? "border-b" : "border-t"} ${
                  open ? "translate-y-0 opacity-100" : `opacity-0 ${up ? "translate-y-1.5" : "-translate-y-1.5"}`
                }`}
                style={{ transitionDelay: open ? `${60 + i * 50}ms` : "0ms" }}
                onClick={() => setOpen(false)}
              >
                {option(loc, {
                  className:
                    "flex h-8 w-full items-center justify-center text-[11px] font-bold leading-none text-foreground/75 outline-offset-[-2px] transition-colors hover:bg-foreground/10 hover:text-foreground",
                  title: localeNames[loc],
                  "aria-label": localeNames[loc],
                  lang: loc,
                  tabIndex: open ? 0 : -1,
                })}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
