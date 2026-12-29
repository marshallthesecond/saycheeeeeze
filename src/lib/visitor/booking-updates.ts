// Someone signed in with Telegram and allowed messages: the bot can write to
// them without the separate "press Start". So their coming bookings get their
// updates there from now on, which is what "Get updates on Telegram" does.
//
// Whether messages are allowed is not in what Telegram sends back, so it is
// found out by writing: a message that arrives links the booking, one that is
// refused changes nothing, and the account page keeps offering the button.
//
// Runs in after(): nobody waits for it.

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { esc } from "@/src/lib/admin-telegram";
import { describeSlot } from "@/src/lib/availability";
import { isCeremonyPackage } from "@/src/lib/booking-services";
import { bindTelegramChat } from "@/src/lib/bookings";
import { formatDay } from "@/src/lib/format-day";
import { supabaseAdmin } from "@/src/lib/supabase";

const LINKED: Record<string, string> = {
  en: "👋 Your booking is on your account. I'll write here when it's confirmed.",
  ru: "👋 Запись сохранена в вашем аккаунте. Напишу сюда, когда подтвержу её.",
  uz: "👋 Buyurtmangiz hisobingizda saqlandi. Tasdiqlaganimda shu yerga yozaman.",
};

export async function linkBookingsToTelegram(visitorId: string, chatId: number, locale: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  try {
    const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    const { data, error } = await (supabaseAdmin() as unknown as SupabaseClient)
      .from("bookings")
      .select("ref, session_date, start_time, duration_minutes, package_id")
      .eq("visitor_id", visitorId)
      .eq("status", "pending")
      .is("telegram_chat_id", null)
      .gte("session_date", today)
      .order("created_at", { ascending: false })
      .limit(3);
    if (error || !data) return;

    for (const b of data) {
      const label = formatDay(String(b.session_date), locale);
      const day = label ? `${label.weekday}, ${label.date}` : String(b.session_date);
      const slot = isCeremonyPackage(b.package_id) ? "" : `, ${describeSlot(String(b.start_time), Number(b.duration_minutes))}`;
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          parse_mode: "HTML",
          text: `${LINKED[locale] ?? LINKED.ru}\n\n<b>${esc(day)}${esc(slot)}</b>\n<code>${esc(String(b.ref))}</code>`,
        }),
      });
      // 403: they did not allow messages. The others would be refused too.
      if (!res.ok) return;
      await bindTelegramChat(String(b.ref), chatId);
    }
  } catch (e) {
    console.error(`[visitor] booking updates: ${e instanceof Error ? e.message : String(e)}`);
  }
}
