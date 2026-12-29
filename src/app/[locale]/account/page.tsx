// Someone's account: their private galleries, bookings and comments, the name
// their comments carry, and how they sign in (Marshall, 2026-12-29). Signed
// out, the same page is where to sign in.
//
// Rendered for each request, from the session cookie; the proxy has refreshed
// it by now. Kept out of the search index.

import type { Metadata, Viewport } from "next";
import { isLocale, type Locale } from "@/src/lib/i18n/config";
import { getDictionary } from "@/src/lib/i18n/dictionaries";
import { formatDay } from "@/src/lib/format-day";
import { describeSlot } from "@/src/lib/availability";
import { isCeremonyPackage } from "@/src/lib/booking-services";
import { formatSom, pick } from "@/src/lib/packages";
import { SIGN_IN_PROBLEMS, type SignInProblem } from "@/src/lib/visitor/config";
import { getAccountContents, type AccountContents } from "@/src/lib/visitor/data";
import { getVisitor } from "@/src/lib/visitor/session";
import AccountView, { AccountShell, type BookingRow } from "./AccountView";

export const dynamic = "force-dynamic";
export const viewport: Viewport = { themeColor: "#000000" };

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = (await getDictionary(locale as Locale)) as unknown as { account: { yours: string } };
  return { title: dict.account.yours, robots: { index: false, follow: false } };
}

function bookingRows(bookings: AccountContents["bookings"], locale: Locale): BookingRow[] {
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const rows = bookings.map((b) => {
    const day = formatDay(b.date, locale);
    const when = day ? `${day.weekday}, ${day.date}${b.date.slice(0, 4) === today.slice(0, 4) ? "" : ` ${b.date.slice(0, 4)}`}` : b.date;
    const coming = b.date >= today && (b.status === "pending" || b.status === "confirmed");
    return {
      ref: b.ref,
      title: pick(b.packageName as { en: string }, locale),
      // A ceremony package has no hour of its own.
      when: isCeremonyPackage(b.packageId) ? when : `${when}, ${describeSlot(b.startTime.slice(0, 5), b.durationMinutes)}`,
      price: formatSom(b.priceUzs, locale),
      status: b.status,
      coming,
      updatesHref: coming && !b.updatesOn && bot ? `https://t.me/${bot}?start=${b.ref}` : null,
    };
  });
  // The next shoot first, then the ones behind, the latest first (they arrive latest first).
  return [...rows.filter((r) => r.coming).reverse(), ...rows.filter((r) => !r.coming)];
}

export default async function AccountPage({ params, searchParams }: Props) {
  const locale = (await params).locale as Locale;
  const state = await getVisitor();
  if (state.kind === "out") return <AccountShell state="out" />;
  if (state.kind === "unavailable") return <AccountShell state="unavailable" />;

  let contents: AccountContents;
  try {
    contents = await getAccountContents(state.visitor.id);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return <AccountShell state="unavailable" />;
  }

  const raw = (await searchParams).connect;
  const problem: SignInProblem | null = SIGN_IN_PROBLEMS.find((p) => p === raw) ?? null;
  const { name, picture, methods } = state.visitor;
  return (
    <AccountView
      visitor={{ name, picture, methods }}
      galleries={contents.galleries}
      bookings={bookingRows(contents.bookings, locale)}
      comments={contents.comments}
      connectProblem={problem}
    />
  );
}
