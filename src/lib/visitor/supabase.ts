// The Supabase client for a visitor's own session, from their cookie. Used to
// ask who they are and to sign them in and out, nothing else: what an account
// may do goes through data.ts, which checks the person first and then uses
// the service key. A visitor's session has no rights in the database.
//
// A new client per request, for the reason studio/supabase.ts gives.

import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { studioSupabaseEnv } from "@/src/lib/studio/config";
import { VISITOR_COOKIE_OPTIONS } from "./config";

export async function visitorSupabase(): Promise<SupabaseClient> {
  // The same address and public key the Studio uses.
  const env = studioSupabaseEnv();
  if (!env) {
    throw new Error("Visitor accounts need NEXT_PUBLIC_SUPABASE_URL and the anon (publishable) key.");
  }
  const store = await cookies();

  return createServerClient(env.url, env.anon, {
    cookieOptions: VISITOR_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) store.set(name, value, options);
        } catch {
          // Read-only while a page renders. The proxy has refreshed the
          // session for the pages that read it, so nothing is lost; in the
          // API routes the write goes through.
        }
      },
    },
  });
}
