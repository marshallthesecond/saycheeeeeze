// Sets up "Continue with Telegram" in Supabase, or updates it.
//
//   node --env-file=.env.local scripts/setup-telegram-sign-in.mjs
//
// Supabase has a Google switch in its dashboard but none for Telegram, so
// Telegram is added as a custom provider, through Supabase's admin API: the
// settings below have to be exactly these, and here they cannot be mistyped.
// Safe to run again: it updates what is there. Afterwards it is listed in the
// dashboard under Authentication, Sign In / Providers, Custom Providers.
//
// FIRST, in Telegram: @BotFather, open its mini app, choose the bot, Login
// Widget. Switch it to OpenID Connect if it offers to, add this to the allowed
// URLs (the script prints it too):
//
//     https://<project>.supabase.co/auth/v1/callback
//
// and copy the Client ID and Client Secret into .env.local:
//
//     TELEGRAM_LOGIN_CLIENT_ID=...
//     TELEGRAM_LOGIN_CLIENT_SECRET=...
//
// They are needed only while this runs, not by the site and not in Vercel.
// Also read from .env.local: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and
// SUPABASE_SERVICE_ROLE_KEY. Nothing secret is printed.

import process from "node:process";

const IDENTIFIER = "custom:telegram"; // PROVIDER_OF in src/lib/visitor/config.ts
const ISSUER = "https://oauth.telegram.org";

const env = process.env;
const url = (env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const key = env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SECRET_KEY ?? "";
const clientId = (env.TELEGRAM_LOGIN_CLIENT_ID ?? "").trim();
const clientSecret = (env.TELEGRAM_LOGIN_CLIENT_SECRET ?? "").trim();

function stop(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

if (!url || !key) stop("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed in .env.local.");
console.log(`\n  Allowed URL for BotFather, Login Widget:\n\n    ${url}/auth/v1/callback\n`);
if (!clientId || !clientSecret) {
  stop("Then put TELEGRAM_LOGIN_CLIENT_ID and TELEGRAM_LOGIN_CLIENT_SECRET in .env.local and run this again.");
}
if (!/^\d+$/.test(clientId)) stop("TELEGRAM_LOGIN_CLIENT_ID should be a number. Is it the secret?");

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`${url}/auth/v1/admin/custom-providers${path}`, {
      method,
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    stop(`Supabase did not answer: ${e instanceof Error ? e.message : e}`);
  }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

const settings = {
  name: "Telegram",
  client_id: clientId,
  client_secret: clientSecret,
  issuer: ISSUER,
  // The name, username and picture; and leave to write to them, which Telegram
  // asks for on the same screen. Not the phone number: that comes later.
  scopes: ["openid", "profile", "telegram:bot_access"],
  pkce_enabled: true,
  // Telegram has no e-mail address to give.
  email_optional: true,
  // Telegram's own number for the person. `sub` is another number, and the bot
  // can only write to this one.
  custom_claims_allowlist: ["id"],
  enabled: true,
};

// The colon stays a colon: Supabase does not decode %3A here.
const path = `/${IDENTIFIER}`;
const there = await api("GET", path);
if (there.status === 401 || there.status === 403) {
  stop("Supabase refused the key. Is SUPABASE_SERVICE_ROLE_KEY the service role one?");
}
if (!there.ok && there.status !== 404) {
  stop(`Supabase answered ${there.status}: ${there.data.msg ?? there.data.message ?? "no reason given"}`);
}

const result = there.ok
  ? await api("PUT", path, settings)
  : await api("POST", "", { provider_type: "oidc", identifier: IDENTIFIER, ...settings });

if (!result.ok) {
  stop(`Supabase answered ${result.status}: ${result.data.msg ?? result.data.message ?? "no reason given"}`);
}
console.log(`  Telegram sign-in ${there.ok ? "updated" : "added"} in Supabase.\n`);
