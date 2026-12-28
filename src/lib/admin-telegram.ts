// Messages to the photographer's Telegram, from the bot: a new review, a new
// comment. The booking notification (api/booking/route.ts) and the bot's
// webhook (api/telegram/webhook/route.ts) predate this and keep their own
// copies; this is for everything newer.
//
// HTML, not MarkdownV2, for the reason given in the booking route: HTML
// reserves three characters, MarkdownV2 eighteen, and these messages carry
// whatever a visitor typed.
//
// Never throws: a message that did not go out must not fail the write it is
// about. Call it inside after(), so the visitor does not wait on Telegram and
// Vercel does not freeze the request before it is sent.

import "server-only";

export interface TelegramButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export function esc(s: string): string {
  return s.replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));
}

/** A URL button only takes a public https address; localhost is refused. */
export function publicUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !/^(localhost|127\.|\[::1\])/.test(u.hostname);
  } catch {
    return false;
  }
}

/** True when Telegram took the message. */
export async function sendToAdmin(text: string, keyboard: TelegramButton[][]): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return false;

  const rows = keyboard
    .map((row) => row.filter((b) => (b.url ? publicUrl(b.url) : true)))
    .filter((row) => row.length > 0);

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(rows.length > 0 ? { reply_markup: { inline_keyboard: rows } } : {}),
      }),
    });
    if (!res.ok) {
      console.error(`Telegram sendMessage failed (${res.status}):`, await res.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error("Telegram sendMessage threw:", String(e));
    return false;
  }
}

/** Hide / Show again, the first row of a review's or a comment's message. */
export function hideButton(kind: "rv" | "cm", id: string, hidden: boolean): TelegramButton {
  return hidden
    ? { text: "🙈 Hidden · Show again", callback_data: `${kind}:show:${id}` }
    : { text: "🙈 Hide", callback_data: `${kind}:hide:${id}` };
}

/** Five characters for the stars, filled and empty. */
export function starLine(rating: number): string {
  const n = Math.max(0, Math.min(5, Math.round(rating)));
  return "★".repeat(n) + "☆".repeat(5 - n);
}
