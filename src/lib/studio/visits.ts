// The Studio's Visitors page: the numbers, through studio_visits()
// (20270102120000_site_visits.sql), shaped for the page.

import "server-only";

import { isMissingFunction } from "@/src/lib/feedback";
import type { StudioSession } from "./session";
import { studioSupabase } from "./supabase";

/** The migration is not run yet: the page says so instead of failing. */
export class VisitsNotSetUp extends Error {}

export const VISIT_PERIODS = [7, 30, 90] as const;
export type VisitPeriod = (typeof VISIT_PERIODS)[number];

export interface VisitDay {
  /** "2027-01-02", in Tashkent. */
  day: string;
  visitors: number;
  views: number;
}

export interface StudioVisits {
  from: string;
  to: string;
  /** The first day anything was counted; null: nothing yet. */
  since: string | null;
  /** On the site in the last five minutes. */
  now: number;
  totals: { visitors: number; views: number; onePage: number; services: number; opened: number; picked: number; booked: number };
  /** The same many days before. Null while counting does not go back that far. */
  before: { visitors: number; views: number; opened: number; booked: number } | null;
  /** Every day of the period, the empty ones too. */
  days: VisitDay[];
  sources: { key: string; visitors: number; opened: number; booked: number }[];
  pages: { key: string; visitors: number; views: number }[];
  actions: { kind: string; detail: string | null; count: number }[];
  devices: { key: string; visitors: number }[];
  locales: { key: string; visitors: number }[];
  places: { country: string; city: string | null; visitors: number }[];
}

const DAY_MS = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function getStudioVisits(session: StudioSession, days: VisitPeriod): Promise<StudioVisits> {
  const supabase = await studioSupabase();
  const { data, error } = await supabase.rpc("studio_visits", { p_account: session.account.id, p_days: days });
  if (isMissingFunction(error)) throw new VisitsNotSetUp();
  if (error) throw new Error(`Studio: could not load the visits: ${error.message}`);

  const raw = data as unknown as Omit<StudioVisits, "before"> & { before: NonNullable<StudioVisits["before"]> };
  const byDay = new Map(raw.days.map((d) => [d.day, d]));
  const every: VisitDay[] = [];
  for (let at = utc(raw.from); at <= utc(raw.to); at += DAY_MS) {
    const day = iso(at);
    every.push(byDay.get(day) ?? { day, visitors: 0, views: 0 });
  }
  return {
    ...raw,
    days: every,
    before: raw.since && utc(raw.since) <= utc(raw.from) - days * DAY_MS ? raw.before : null,
  };
}
