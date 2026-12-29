// Bookings this browser has just made, so that signing in right after puts
// them on the account. The reference alone would not do: it is short enough to
// guess, and it would hand over somebody else's booking. So the booking route
// leaves a signed, httpOnly cookie, good for a day, and only what is in it can
// be claimed.
//
// "<unix expiry>.<ref,ref>.<signature>"

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const BOOKING_CLAIM_COOKIE = "sc-booked";
export const BOOKING_CLAIM_MAX_AGE = 60 * 60 * 24;
/** The newest few are enough. */
const MAX_REFS = 5;
const REF = /^[A-Z0-9-]{4,24}$/;

function secret(): string | null {
  const s = process.env.GALLERY_COOKIE_SECRET;
  return s && s.length >= 32 ? s : null;
}

function sign(expires: number, refs: string, key: string): string {
  return createHmac("sha256", key).update(`booking-claim:${expires}:${refs}`).digest("base64url");
}

export function readBookingClaim(value: string | undefined, now = Date.now()): string[] {
  const key = secret();
  const [rawExpires, refs, signature] = (value ?? "").split(".");
  const expires = Number(rawExpires);
  if (!key || !refs || !signature || !Number.isInteger(expires) || expires * 1000 <= now) return [];
  const want = Buffer.from(sign(expires, refs, key));
  const got = Buffer.from(signature);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return [];
  return refs.split(",").filter((r) => REF.test(r));
}

/** The cookie's new value with `ref` added; null when it cannot be signed. */
export function addBookingClaim(current: string | undefined, ref: string, now = Date.now()): string | null {
  const key = secret();
  if (!key || !REF.test(ref)) return null;
  const refs = [ref, ...readBookingClaim(current, now).filter((r) => r !== ref)].slice(0, MAX_REFS).join(",");
  const expires = Math.floor(now / 1000) + BOOKING_CLAIM_MAX_AGE;
  return `${expires}.${refs}.${sign(expires, refs, key)}`;
}
