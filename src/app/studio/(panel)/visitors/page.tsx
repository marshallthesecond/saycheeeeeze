// Visitors (Marshall, 2027-01-02): how many people come to the site, from
// where, what they look at and how many of them book. By ?days=7|30|90.
// How it is counted: src/app/api/seen and 20270102120000_site_visits.sql.

import type { Metadata } from "next";
import Link from "next/link";
import HelpTip from "@/src/components/studio/HelpTip";
import OwnBrowser from "@/src/components/studio/visits/OwnBrowser";
import VisitsChart, { type ChartColumn } from "@/src/components/studio/visits/VisitsChart";
import { getAllAlbums } from "@/src/lib/albums";
import { localeNames, type Locale } from "@/src/lib/i18n/config";
import { getLiveServices } from "@/src/lib/live-services";
import { pickLocale } from "@/src/lib/services";
import { STUDIO_VISITORS } from "@/src/lib/studio/config";
import { getStudioDictionary, translator } from "@/src/lib/studio/i18n";
import { getStudioLocale } from "@/src/lib/studio/locale";
import { requireStudio } from "@/src/lib/studio/session";
import { VISIT_PERIODS, VisitsNotSetUp, getStudioVisits, type StudioVisits, type VisitPeriod } from "@/src/lib/studio/visits";

type T = ReturnType<typeof translator>;

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getStudioDictionary(await getStudioLocale()));
  return { title: t("visits.title") };
}

const intl = (locale: Locale) => (locale === "uz" ? "uz-Latn" : locale);

/** A quarter by week, anything shorter by day. */
function columnsOf(v: StudioVisits, period: VisitPeriod, locale: Locale): ChartColumn[] {
  const date = new Intl.DateTimeFormat(intl(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  const name = (day: string) => date.format(new Date(`${day}T00:00:00Z`));
  const size = period === 90 ? 7 : 1;
  // Counted back from today, so the last column is always a full week.
  const groups: StudioVisits["days"][] = [];
  for (let end = v.days.length; end > 0; end -= size) groups.unshift(v.days.slice(Math.max(0, end - size), end));
  // Five dates at most, and none so near the last one that they touch on a phone.
  const every = Math.ceil(groups.length / 5);
  return groups.map((g, i) => {
    const first = name(g[0].day);
    const last = name(g[g.length - 1].day);
    const middle = i % every === 0 && i <= groups.length - 1 - every * 0.9;
    return {
      label: g.length === 1 ? first : `${first} – ${last}`,
      ...(i === 0 || i === groups.length - 1 || middle ? { tick: i === groups.length - 1 ? last : first } : {}),
      visitors: g.reduce((n, d) => n + d.visitors, 0),
      views: g.reduce((n, d) => n + d.views, 0),
    };
  });
}

export default async function StudioVisitorsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const session = await requireStudio();
  const locale = await getStudioLocale();
  const t = translator(await getStudioDictionary(locale));
  const asked = Number((await searchParams).days);
  const period: VisitPeriod = VISIT_PERIODS.find((d) => d === asked) ?? 30;

  let v: StudioVisits;
  try {
    v = await getStudioVisits(session, period);
  } catch (e) {
    if (!(e instanceof VisitsNotSetUp)) throw e;
    return (
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-semibold leading-tight">{t("visits.title")}</h1>
        <p className="mt-4 max-w-prose rounded-lg border border-border bg-card px-4 py-3 text-sm">{t("visits.notSetUp")}</p>
      </div>
    );
  }

  const [albums, services] = await Promise.all([getAllAlbums(), getLiveServices()]);
  const number = (n: number) => new Intl.NumberFormat(intl(locale)).format(n);
  const pageName = (path: string): string => {
    const [, section, slug] = path.split("/");
    if (section === "services" && slug) {
      const service = services.find((s) => s.slug === slug);
      return service ? pickLocale(service.title, locale) : path;
    }
    if (section === "albums" && slug) return albums.find((a) => a.slug === slug)?.title ?? path;
    return say(t, `visits.pages.${section || "home"}`, path);
  };

  const shares = v.actions.filter((a) => a.kind === "share");
  const did = [
    ...(["telegram", "instagram", "samples", "download"] as const).map((kind) => ({
      key: kind,
      name: t(`visits.did.${kind}`),
      n: v.actions.filter((a) => a.kind === kind).reduce((n, a) => n + a.count, 0),
      note: "",
    })),
    {
      key: "share",
      name: t("visits.did.share"),
      n: shares.reduce((n, a) => n + a.count, 0),
      note: shares
        .filter((a) => a.detail)
        .slice(0, 3)
        .map((a) => `${say(t, `visits.channels.${a.detail}`, a.detail ?? "")} ${number(a.count)}`)
        .join(", "),
    },
  ]
    .filter((a) => a.n > 0)
    .sort((a, b) => b.n - a.n);

  const funnel = (["visitors", "opened", "picked", "booked"] as const).map((k) => ({ key: k, name: t(`visits.funnel.${k}`), n: v.totals[k] }));
  const country = new Intl.DisplayNames([intl(locale), "en"], { type: "region" });
  const was = (n: number | undefined) => (n === undefined ? "" : t("visits.was", { n: number(n), days: period }));

  return (
    <div className="mx-auto max-w-4xl">
      <OwnBrowser />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-semibold leading-tight">{t("visits.title")}</h1>
          <HelpTip label={t("visits.help.label")} text={t("visits.help.text")} />
        </div>
        <nav aria-label={t("visits.period")}>
          <ul className="flex rounded-lg bg-foreground/6 p-0.5">
            {VISIT_PERIODS.map((d) => (
              <li key={d}>
                <Link
                  href={`${STUDIO_VISITORS}?days=${d}`}
                  aria-current={d === period ? "page" : undefined}
                  className={`flex h-8 items-center whitespace-nowrap rounded-md px-3 text-[13px] transition ${
                    d === period ? "bg-foreground font-semibold text-background" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t("visits.days", { n: d })}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      {v.since === null ? (
        <p className="mt-6 max-w-prose rounded-lg border border-border bg-card px-4 py-3 text-sm">{t("visits.empty")}</p>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Tile name={t("visits.tiles.visitors")} value={number(v.totals.visitors)} note={was(v.before?.visitors)} />
            <Tile name={t("visits.tiles.views")} value={number(v.totals.views)} note={was(v.before?.views)} />
            <Tile name={t("visits.tiles.opened")} value={number(v.totals.opened)} note={was(v.before?.opened)} />
            <Tile name={t("visits.tiles.booked")} value={number(v.totals.booked)} note={was(v.before?.booked)} />
          </dl>

          <section aria-labelledby="visits-chart-h" className="mt-8">
            <div className="mb-8 flex items-baseline justify-between gap-3">
              <h2 id="visits-chart-h" className="text-base font-semibold">
                {t(period === 90 ? "visits.chart.byWeek" : "visits.chart.byDay")}
              </h2>
              {v.now > 0 && (
                <p className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-muted-foreground">
                  <span aria-hidden className="size-2 rounded-full bg-emerald-500" />
                  {t("visits.now", { n: number(v.now) })}
                </p>
              )}
            </div>
            <VisitsChart
              key={period}
              columns={columnsOf(v, period, locale)}
              title={t(period === 90 ? "visits.chart.byWeek" : "visits.chart.byDay")}
              format={intl(locale)}
            />
          </section>

          <div className="mt-10 grid gap-x-10 gap-y-10 md:grid-cols-2">
            <Bars
              title={t("visits.funnel.title")}
              rows={funnel.map((f) => ({
                key: f.key,
                name: f.name,
                n: f.n,
                value: number(f.n),
                // One in a hundred still says something: not rounded to 0.
                note: f.key === "visitors" || v.totals.visitors === 0 ? "" : percent(f.n / v.totals.visitors, intl(locale)),
              }))}
              most={v.totals.visitors}
            />
            <Bars
              title={t("visits.sources.title")}
              help={<HelpTip label={t("visits.sources.helpLabel")} text={t("visits.sources.help")} />}
              rows={v.sources.map((s) => ({
                key: s.key,
                name: say(t, `visits.sources.names.${s.key}`, s.key),
                n: s.visitors,
                value: number(s.visitors),
                note: s.booked > 0 ? t("visits.sources.booked", { n: number(s.booked) }) : "",
              }))}
            />
            <Bars
              title={t("visits.pages.title")}
              rows={v.pages.map((p) => ({
                key: p.key,
                name: pageName(p.key),
                href: p.key === "/galleries" || p.key === "/account" ? undefined : p.key,
                n: p.visitors,
                value: number(p.visitors),
                note: "",
              }))}
            />
            <div className="flex flex-col gap-10">
              <Bars
                title={t("visits.did.title")}
                empty={t("visits.did.empty")}
                rows={did.map((d) => ({ key: d.key, name: d.name, n: d.n, value: number(d.n), note: d.note }))}
              />
              <Bars
                title={t("visits.devices.title")}
                rows={v.devices.map((d) => ({ key: d.key, name: t(`visits.devices.${d.key}`), n: d.visitors, value: number(d.visitors), note: "" }))}
              />
            </div>
            <Bars
              title={t("visits.locales")}
              rows={v.locales.map((l) => ({ key: l.key, name: localeNames[l.key as Locale] ?? l.key, n: l.visitors, value: number(l.visitors), note: "" }))}
            />
            {v.places.length > 0 && (
              <Bars
                title={t("visits.places")}
                rows={v.places.map((p) => ({
                  key: `${p.country}-${p.city ?? ""}`,
                  name: [p.city, country.of(p.country) ?? p.country].filter(Boolean).join(", "),
                  n: p.visitors,
                  value: number(p.visitors),
                  note: "",
                }))}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** A dictionary word, or the plain value when there is none ("afisha.uz"). */
function say(t: T, key: string, fallback: string): string {
  const word = t(key);
  return word === key ? fallback : word;
}

function percent(share: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: share > 0 && share < 0.1 ? 1 : 0 }).format(share);
}

function Tile({ name, value, note }: { name: string; value: string; note: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card px-3.5 py-3">
      <dt className="text-[13px] leading-snug text-muted-foreground">{name}</dt>
      <dd className="mt-auto pt-1 text-2xl font-semibold leading-tight">{value}</dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

interface BarRow {
  key: string;
  name: string;
  href?: string;
  n: number;
  value: string;
  /** Small, after the name. */
  note: string;
}

/** A list with a thin bar under each name, longest first. */
function Bars({ title, help, rows, most, empty }: { title: string; help?: React.ReactNode; rows: BarRow[]; most?: number; empty?: string }) {
  const max = Math.max(1, most ?? Math.max(0, ...rows.map((r) => r.n)));
  return (
    <section className="min-w-0">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {help}
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 grid gap-3">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">
                  {r.href ? (
                    <a href={r.href} target="_blank" rel="noopener" className="underline-offset-4 hover:underline">
                      {r.name}
                    </a>
                  ) : (
                    r.name
                  )}
                  {r.note && <span className="ml-2 text-[13px] text-muted-foreground">{r.note}</span>}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{r.value}</span>
              </div>
              <span aria-hidden className="mt-1.5 block h-1.5 rounded-r bg-foreground/8">
                <span
                  className="block h-full rounded-r"
                  style={{ width: r.n === 0 ? 0 : `max(2px, ${(r.n / max) * 100}%)`, backgroundColor: "var(--chart-1)" }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
