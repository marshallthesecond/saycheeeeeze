"use client";

// Visitors per day as thin columns: point at one (or press the arrow keys) for
// its day and numbers. A quarter is drawn by week, where ninety columns would
// be hairlines on a phone. One series, so no legend: the title names it.
//
// The same numbers are under the chart as a table, closed.

import { useId, useState } from "react";
import { useT } from "@/src/lib/i18n/LanguageProvider";

export interface ChartColumn {
  /** "2 Jan" or "28 Dec to 3 Jan", written on the server. */
  label: string;
  /** Under the axis; only some columns have one. */
  tick?: string;
  visitors: number;
  views: number;
}

/** A round number at or over n for the top line, and the lines under it. */
function scale(max: number): number[] {
  if (max <= 4) return [0, 2, 4];
  const power = 10 ** Math.floor(Math.log10(max));
  const top = [1, 2, 4, 5, 10].map((m) => m * power).find((v) => v >= max) ?? max;
  return [0, top / 2, top];
}

export default function VisitsChart({ columns, title, format }: { columns: ChartColumn[]; title: string; format: string }) {
  const { t } = useT();
  const [at, setAt] = useState<number | null>(null);
  const hintId = useId();
  const number = (n: number) => new Intl.NumberFormat(format).format(n);

  const lines = scale(Math.max(...columns.map((c) => c.visitors)));
  const top = lines[lines.length - 1];
  const shown = at === null ? null : columns[at];

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * columns.length);
    setAt(Math.min(columns.length - 1, Math.max(0, i)));
  };

  return (
    <figure>
      <div className="flex">
        {/* The lines' numbers, in a column of their own so no bar is under them. */}
        <div aria-hidden className="relative h-44 w-9 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground sm:h-52">
          {lines.map((v) => (
            <span key={v} className="absolute right-2 translate-y-1/2 leading-none" style={{ bottom: `${(v / top) * 100}%` }}>
              {number(v)}
            </span>
          ))}
        </div>

        <div
          role="img"
          tabIndex={0}
          aria-label={title}
          aria-describedby={hintId}
          className="relative h-44 min-w-0 flex-1 touch-pan-y outline-offset-4 sm:h-52"
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (e.key === "Escape") setAt(null);
            if (!by) return;
            e.preventDefault();
            setAt((i) => Math.min(columns.length - 1, Math.max(0, i === null ? columns.length - 1 : i + by)));
          }}
        >
          {lines.map((v) => (
            <span key={v} aria-hidden className="absolute inset-x-0 h-px bg-foreground/12" style={{ bottom: `${(v / top) * 100}%` }} />
          ))}
          <div aria-hidden className="absolute inset-0 flex items-end">
            {columns.map((c, i) => (
              <span key={c.label} className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
                <span
                  data-column
                  className={`w-full max-w-6 rounded-t transition-opacity duration-150 ${at === null || at === i ? "" : "opacity-45"}`}
                  style={{
                    height: c.visitors === 0 ? 0 : `max(2px, ${(c.visitors / top) * 100}%)`,
                    backgroundColor: "var(--chart-1)",
                  }}
                />
              </span>
            ))}
          </div>

          {shown && at !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-y-full whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[12px] leading-snug shadow-[0_12px_32px_-12px_rgba(0,0,0,0.8)]"
              // Kept inside the chart: pinned to the near edge at the ends.
              style={
                at < columns.length / 2
                  ? { left: `max(0px, calc(${((at + 0.5) / columns.length) * 100}% - 3.5rem))` }
                  : { right: `max(0px, calc(${((columns.length - at - 0.5) / columns.length) * 100}% - 3.5rem))` }
              }
            >
              <span className="block text-muted-foreground">{shown.label}</span>
              <span className="block font-semibold tabular-nums">{t("visits.chart.visitors", { n: number(shown.visitors) })}</span>
              <span className="block tabular-nums text-muted-foreground">{t("visits.chart.views", { n: number(shown.views) })}</span>
            </div>
          )}
        </div>
      </div>

      <div aria-hidden className="ml-9 mt-2 flex text-[11px] text-muted-foreground">
        {columns.map((c, i) => (
          <span key={c.label} className="relative h-4 min-w-0 flex-1">
            {c.tick && (
              <span
                className={`absolute top-0 whitespace-nowrap ${
                  i === 0 ? "left-0" : i === columns.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2"
                }`}
              >
                {c.tick}
              </span>
            )}
          </span>
        ))}
      </div>
      <p id={hintId} className="sr-only" aria-live="polite">
        {shown
          ? `${shown.label}: ${t("visits.chart.visitors", { n: number(shown.visitors) })}, ${t("visits.chart.views", { n: number(shown.views) })}`
          : t("visits.chart.hint")}
      </p>

      <details className="mt-3 text-[13px]">
        <summary className="inline-flex cursor-pointer list-none items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline [&::-webkit-details-marker]:hidden">
          {t("visits.chart.table")}
        </summary>
        <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 font-medium">{t("visits.chart.day")}</th>
                <th className="px-3 py-1.5 text-right font-medium">{t("visits.tiles.visitors")}</th>
                <th className="px-3 py-1.5 text-right font-medium">{t("visits.tiles.views")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...columns].reverse().map((c) => (
                <tr key={c.label}>
                  <td className="whitespace-nowrap px-3 py-1.5">{c.label}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{number(c.visitors)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{number(c.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
