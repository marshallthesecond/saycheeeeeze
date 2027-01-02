// Loads packages, taken days and blackouts, then hands them to the form.
//
// Note what does not cross to the client: `bookings` has RLS on with no
// policies and is read here through the service-role client, which sends down
// only { date, status }. No names, phone numbers or prices reach the browser.

import type { Metadata } from "next";
import { isLocale, type Locale } from "@/src/lib/i18n/config";
import { ogImages } from "@/src/lib/og-card";
import { PAGE_COPY, pageMetadata } from "@/src/lib/seo";
import { DEFAULT_AVAILABILITY, toISODate, todayInTashkent } from "@/src/lib/availability";
import {
  expireStalePending, listBlackoutDates, listTakenDays, listTakenSlots,
} from "@/src/lib/bookings";
import { MINI_EVENT } from "@/src/lib/mini-sessions";
import { getBookablePackages } from "@/src/lib/packages.server";
import { getServiceOverlay } from "@/src/lib/live-services";
import BookingClient from "./BookingClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMetadata("book", locale as Locale, "/book", await ogImages("book", PAGE_COPY.book.title[locale as Locale]));
}

// A calendar cached for an hour will offer a day taken 59 minutes ago. The
// INSERT re-checks regardless, so the worst case is a "just taken" message.
export const revalidate = 60;

export default async function BookingPage() {
  const fromISO = toISODate(todayInTashkent());

  // Awaited, not fired and forgotten: the ledger read below has to happen
  // after it, or the calendar greys out days this call just released. There is
  // no cron — the booking flow sweeps itself, so a stale hold lives exactly
  // until the next person looks at the page, and can never block a booking
  // because the POST route sweeps again before inserting.
  await expireStalePending(DEFAULT_AVAILABILITY.pendingHoldHours);

  // The event day is read at slot resolution, not day resolution. Every other
  // product is one-a-day and listTakenDays() answers for it; the mini-sessions
  // sell eight blocks of the same date, so "is 27 September taken" is the
  // wrong question there and only "is 16:45 taken" is the right one.
  const [packages, taken, blackouts, eventSlots, overlay] = await Promise.all([
    getBookablePackages(),
    listTakenDays(fromISO),
    listBlackoutDates(fromISO),
    listTakenSlots(MINI_EVENT.dateISO),
    // What the Studio published and turned off: the form prices with it.
    getServiceOverlay(),
  ]);

  return (
    <BookingClient
      packages={packages}
      taken={taken}
      blackouts={blackouts}
      eventSlots={eventSlots}
      availability={DEFAULT_AVAILABILITY}
      overlay={overlay}
    />
  );
}