// What a visitor's account holds, and what signing in does. Everything here
// uses the service key: the caller has already established whose session it is
// (session.ts), and the database gives a visitor's own session no rights.
//
// The tables and functions are in 20261229120000_visitor_accounts.sql.

import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { BookingStatus } from "@/src/lib/availability";
import { nextExpiry } from "@/src/lib/bunny-sign";
import type { LadderSources } from "@/src/lib/ladder";
import { photoLadder } from "@/src/lib/photo-files";
import { supabaseAdmin } from "@/src/lib/supabase";
import { methodOf } from "./config";
import { identityFacts } from "./session";
import { visitorSupabase } from "./supabase";

const admin = () => supabaseAdmin() as unknown as SupabaseClient;

/** Before 20261229120000 is run: the functions or the tables are not there. */
export function isAccountsMissing(error: { code?: string } | null): boolean {
  return Boolean(error && ["PGRST202", "PGRST205", "42883", "42P01", "42703"].includes(error.code ?? ""));
}

// ---------------------------------------------------------------------------
// Signing in
// ---------------------------------------------------------------------------

/**
 * Makes or refreshes the person's row from what Google and Telegram say now.
 * Called after a sign-in and after a method is connected or disconnected.
 * Throws when it could not: a login without a row counts as signed out.
 */
export async function recordSignIn(user: User, locale: string): Promise<void> {
  const facts = identityFacts(user);
  const { error } = await admin().rpc("visitor_sign_in", {
    p_user: user.id,
    // A link in a name is refused everywhere else; here it is simply dropped.
    p_name: facts.name.replace(/(https?:\/\/|www\.|t\.me\/)\S*/gi, ""),
    p_locale: locale,
    p_telegram_id: facts.telegramId,
    p_telegram_username: facts.telegramUsername,
  });
  if (error) throw new Error(`visitor_sign_in: ${error.message}`);
}

/** Saves galleries this browser holds the code of. Returns the slugs saved; none when it failed. */
export async function saveGalleries(visitorId: string, slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];
  const { data, error } = await admin().rpc("visitor_save_galleries", { p_visitor: visitorId, p_slugs: slugs });
  if (error) {
    console.error(`[visitor] save galleries: ${error.message}`);
    return [];
  }
  return ((data ?? []) as unknown[]).map(String);
}

/** Is this gallery on this account? False when it could not be asked: the code still opens it. */
export async function hasGallery(visitorId: string, galleryId: string): Promise<boolean> {
  const { data, error } = await admin().rpc("visitor_open_gallery", { p_visitor: visitorId, p_gallery: galleryId });
  if (error) {
    if (!isAccountsMissing(error)) console.error(`[visitor] open gallery: ${error.message}`);
    return false;
  }
  return data === true;
}

/** Puts bookings on the account. Returns the references added now. */
export async function claimBookings(visitorId: string, refs: string[]): Promise<string[]> {
  if (refs.length === 0) return [];
  const { data, error } = await admin().rpc("visitor_claim_bookings", { p_visitor: visitorId, p_refs: refs });
  if (error) {
    console.error(`[visitor] claim bookings: ${error.message}`);
    return [];
  }
  return ((data ?? []) as unknown[]).map(String);
}

/** The new name as stored, or null when it will not do. */
export async function setVisitorName(visitorId: string, name: string): Promise<string | null> {
  const { data, error } = await admin().rpc("visitor_set_name", { p_visitor: visitorId, p_name: name });
  if (error) {
    if (/visitor:name/.test(error.message)) return null;
    throw new Error(`visitor_set_name: ${error.message}`);
  }
  return String(data);
}

/**
 * Deletes the account and everything that hangs on it. True when it is gone.
 *
 * One login can be two things. Supabase joins a Google sign-in to an existing
 * login with the same email, so the photographer signing in here with Google
 * does it on the Studio's own login. Theirs is deleted all the same: the
 * account on the site goes, with Google and Telegram, and what stays is the
 * email and password that open the Studio.
 */
export async function deleteVisitor(visitorId: string): Promise<boolean> {
  const member = await admin().from("account_members").select("user_id").eq("user_id", visitorId).limit(1);
  if (member.error) {
    console.error(`[visitor] delete ${visitorId}: ${member.error.message}`);
    return false;
  }
  const opensStudio = (member.data ?? []).length > 0;

  // Either way the row in `visitors` takes the saved galleries and comments with it.
  const { error } = opensStudio
    ? await admin().from("visitors").delete().eq("id", visitorId)
    : await supabaseAdmin().auth.admin.deleteUser(visitorId);
  if (error) {
    console.error(`[visitor] delete ${visitorId}: ${error.message}`);
    return false;
  }
  if (opensStudio) await disconnectAll();
  return true;
}

/**
 * Takes Google and Telegram off the login of this request, and ends its
 * session on the site. The account is gone by now, so a failure here is
 * logged and no more: signing in again would only start a new, empty account.
 */
async function disconnectAll(): Promise<void> {
  try {
    const { auth } = await visitorSupabase();
    const { data, error } = await auth.getUserIdentities();
    if (error) console.error(`[visitor] disconnect: ${error.message}`);
    for (const identity of data?.identities ?? []) {
      if (!methodOf(identity.provider)) continue;
      const gone = await auth.unlinkIdentity(identity);
      if (gone.error) console.error(`[visitor] disconnect ${identity.provider}: ${gone.error.message}`);
    }
    await auth.signOut({ scope: "local" });
  } catch (e) {
    console.error(`[visitor] disconnect: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---------------------------------------------------------------------------
// The account page
// ---------------------------------------------------------------------------

export interface AccountGallery {
  slug: string;
  title: string;
  dateLabel: string;
  photoCount: number;
  expired: boolean;
  cover?: LadderSources;
  coverThumbhash?: string;
  accent: string;
}

export interface AccountBooking {
  ref: string;
  /** YYYY-MM-DD */
  date: string;
  startTime: string;
  durationMinutes: number;
  packageId: string;
  packageName: Record<string, string>;
  priceUzs: number;
  status: BookingStatus;
  /** The bot already writes to them about this one. */
  updatesOn: boolean;
}

export interface AccountComment {
  id: string;
  albumSlug: string;
  albumTitle: string;
  onPhoto: boolean;
  body: string;
  reply: string | null;
  date: string;
}

export interface AccountContents {
  galleries: AccountGallery[];
  bookings: AccountBooking[];
  comments: AccountComment[];
}

const COVER = "id, gallery_id, storage_path, checksum8, thumbhash, variants, ladder_rev, files_at";

/** The untyped client: rows are as loose as in client-galleries.ts. */
type Row = Record<string, unknown>;

async function accountGalleries(visitorId: string): Promise<AccountGallery[]> {
  const { data, error } = await admin()
    .from("gallery_members")
    .select(
      "created_at, galleries!inner(id, slug, title, date_label, year, accent_color, cover_path, expires_at, is_published, kind, photos(count))",
    )
    .eq("visitor_id", visitorId)
    .eq("galleries.is_published", true)
    .eq("galleries.kind", "client")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Account: galleries: ${error.message}`);

  const expiresAt = nextExpiry();
  return Promise.all(
    (data ?? []).map(async (member) => {
      const g = member.galleries as unknown as Row;
      const expired = Boolean(g.expires_at && new Date(String(g.expires_at)).getTime() <= Date.now());
      const photos = g.photos as { count?: number }[] | undefined;

      // The cover the gallery's own page shows: the chosen photo, else the first. Not of an expired one.
      let cover: Row | undefined;
      if (!expired) {
        const visible = () =>
          admin().from("photos").select(COVER).eq("gallery_id", String(g.id)).eq("status", "ready").eq("hidden", false);
        if (g.cover_path) cover = (await visible().eq("storage_path", String(g.cover_path)).limit(1)).data?.[0];
        cover ??= (await visible().order("sort_order").order("id").limit(1)).data?.[0];
      }
      return {
        slug: String(g.slug),
        title: String(g.title),
        dateLabel: String(g.date_label || g.year || ""),
        photoCount: photos?.[0]?.count ?? 0,
        expired,
        cover: cover ? photoLadder(cover as unknown as Parameters<typeof photoLadder>[0], "client", expiresAt) : undefined,
        coverThumbhash: typeof cover?.thumbhash === "string" ? cover.thumbhash : undefined,
        accent: String(g.accent_color ?? "#2a2f36"),
      };
    }),
  );
}

async function accountBookings(visitorId: string): Promise<AccountBooking[]> {
  const { data, error } = await admin()
    .from("bookings")
    .select("ref, session_date, start_time, duration_minutes, package_id, package_name, price_uzs, status, telegram_chat_id")
    .eq("visitor_id", visitorId)
    .order("session_date", { ascending: false })
    .limit(100);
  if (error) throw new Error(`Account: bookings: ${error.message}`);
  return (data ?? []).map((b) => ({
    ref: String(b.ref),
    date: String(b.session_date),
    startTime: String(b.start_time ?? ""),
    durationMinutes: Number(b.duration_minutes) || 0,
    packageId: String(b.package_id ?? ""),
    packageName: (b.package_name ?? {}) as Record<string, string>,
    priceUzs: Number(b.price_uzs) || 0,
    status: b.status as BookingStatus,
    updatesOn: b.telegram_chat_id != null,
  }));
}

async function accountComments(visitorId: string): Promise<AccountComment[]> {
  const { data, error } = await admin()
    .from("comments")
    .select("id, photo_id, body, reply, created_at, galleries!inner(slug, title, is_published)")
    .eq("visitor_id", visitorId)
    .eq("hidden", false)
    .eq("galleries.is_published", true)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Account: comments: ${error.message}`);
  return (data ?? []).map((c) => {
    const g = c.galleries as unknown as Row;
    return {
      id: String(c.id),
      albumSlug: String(g.slug),
      albumTitle: String(g.title),
      onPhoto: c.photo_id != null,
      body: String(c.body),
      reply: typeof c.reply === "string" ? c.reply : null,
      date: String(c.created_at),
    };
  });
}

export async function getAccountContents(visitorId: string): Promise<AccountContents> {
  const [galleries, bookings, comments] = await Promise.all([
    accountGalleries(visitorId),
    accountBookings(visitorId),
    accountComments(visitorId),
  ]);
  return { galleries, bookings, comments };
}
