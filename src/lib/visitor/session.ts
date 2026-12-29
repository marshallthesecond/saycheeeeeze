// Who is signed in on the site.

import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { isAuthOutage } from "@/src/lib/studio/config";
import { supabaseAdmin } from "@/src/lib/supabase";
import { SIGN_IN_METHODS, hasVisitorCookie, methodOf, type SignInMethod, type VisitorView } from "./config";
import { visitorSupabase } from "./supabase";

export interface Visitor extends VisitorView {
  id: string;
  /** Telegram's number for them, when it is one of their methods. */
  telegramId: number | null;
}

export type VisitorState =
  | { kind: "out" }
  /** Supabase did not answer. Not the same as signed out: the cookie is left alone. */
  | { kind: "unavailable" }
  | { kind: "in"; visitor: Visitor };

export interface IdentityFacts {
  methods: SignInMethod[];
  name: string;
  picture: string | null;
  telegramId: number | null;
  telegramUsername: string | null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** An https picture address, or nothing. It is only ever an <img> src. */
function pictureOf(v: unknown): string | null {
  const s = text(v);
  return /^https:\/\/[^\s"'<>]+$/.test(s) && s.length <= 1000 ? s : null;
}

/**
 * What Google and Telegram say about the person. Telegram's own number arrives
 * in custom_claims.id, because the provider is set up to keep that claim
 * (setup-telegram-sign-in.mjs); `sub` is a different number that only means
 * something to this bot's sign-in.
 */
export function identityFacts(user: User): IdentityFacts {
  const facts: IdentityFacts = { methods: [], name: "", picture: null, telegramId: null, telegramUsername: null };
  const byMethod = new Map<SignInMethod, Record<string, unknown>>();
  for (const identity of user.identities ?? []) {
    const method = methodOf(identity.provider);
    if (method) byMethod.set(method, (identity.identity_data ?? {}) as Record<string, unknown>);
  }
  for (const method of SIGN_IN_METHODS) {
    const data = byMethod.get(method);
    if (!data) continue;
    facts.methods.push(method);
    facts.name ||= text(data.name) || text(data.full_name) || [text(data.given_name), text(data.family_name)].filter(Boolean).join(" ");
    facts.picture ??= pictureOf(data.picture) ?? pictureOf(data.avatar_url);
    if (method === "telegram") {
      const claims = (data.custom_claims ?? {}) as Record<string, unknown>;
      const id = Number(claims.id);
      facts.telegramId = Number.isSafeInteger(id) && id > 0 ? id : null;
      facts.telegramUsername = text(data.preferred_username) || null;
    }
  }
  return facts;
}

/**
 * The person whose session this request carries. Without a session cookie the
 * answer is immediate; with one, Supabase confirms it is real and not revoked.
 *
 * A login that did not come through Google or Telegram, or never finished
 * signing in here (no row in `visitors`), is nobody.
 */
export const getVisitor = cache(async (): Promise<VisitorState> => {
  const store = await cookies();
  if (!hasVisitorCookie(store.getAll().map((c) => c.name))) return { kind: "out" };

  let user: User | null = null;
  try {
    const { data, error } = await (await visitorSupabase()).auth.getUser();
    if (isAuthOutage(error)) return { kind: "unavailable" };
    user = error ? null : (data?.user ?? null);
  } catch {
    return { kind: "unavailable" };
  }
  if (!user) return { kind: "out" };

  const facts = identityFacts(user);
  if (facts.methods.length === 0) return { kind: "out" };

  const { data: row, error } = await supabaseAdmin().from("visitors").select("name").eq("id", user.id).maybeSingle();
  if (error) {
    console.error(`[visitor] ${error.message}`);
    return { kind: "unavailable" };
  }
  if (!row) return { kind: "out" };

  return {
    kind: "in",
    visitor: { id: user.id, name: row.name, picture: facts.picture, methods: facts.methods, telegramId: facts.telegramId },
  };
});

/** For a route that needs somebody: who it is, or the reason there is nobody. */
export async function visitorOr(): Promise<Visitor | "signed_out" | "failed"> {
  const state = await getVisitor();
  if (state.kind === "in") return state.visitor;
  return state.kind === "out" ? "signed_out" : "failed";
}

/** Signed in, or null (which includes "could not tell"). */
export async function currentVisitor(): Promise<Visitor | null> {
  const state = await getVisitor();
  return state.kind === "in" ? state.visitor : null;
}
