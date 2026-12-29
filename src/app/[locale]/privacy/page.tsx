// What the site keeps about people, in the three languages (2026-12-29). Google
// asks for a page like this, linked from Home, before it shows the site's own
// name when someone signs in.

import type { Metadata, Viewport } from "next";
import StickyHeader from "@/src/components/common/StickyHeader";
import { CONTACT } from "@/src/lib/gallery";
import { isLocale, type Locale } from "@/src/lib/i18n/config";
import { PROFILE } from "@/src/lib/profile";
import { alternatesFor } from "@/src/lib/seo";
import { PRIVACY } from "./text";

type Props = { params: Promise<{ locale: string }> };

export const viewport: Viewport = { themeColor: "#000000" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: PRIVACY[locale as Locale].title, alternates: alternatesFor(locale as Locale, "/privacy") };
}

export default async function PrivacyPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  const text = PRIVACY[locale];
  const link = "font-semibold text-foreground underline-offset-2 hover:underline";

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <StickyHeader title={text.title} backHref={`/${locale}`} fadeOver={60} />
      <main
        className="mx-auto flex w-full max-w-xl flex-col px-5 pb-32 sm:px-6"
        style={{ paddingTop: "calc(4.25rem + env(safe-area-inset-top))" }}
      >
        <h1 className="text-2xl font-bold tracking-tight">{text.title}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">{text.updated}</p>
        <p className="mt-4 text-[15px] leading-relaxed">{text.intro}</p>
        {text.sections.map((s) => (
          <section key={s.title} className="mt-7">
            <h2 className="text-[16px] font-bold tracking-tight">{s.title}</h2>
            {s.body.map((line) => (
              <p key={line} className="mt-1.5 text-[14.5px] leading-relaxed text-muted-foreground">
                {line}
              </p>
            ))}
          </section>
        ))}
        <p className="mt-9 border-t border-border pt-5 text-[14.5px] leading-relaxed text-muted-foreground">
          {text.contact}{" "}
          <a href={`mailto:${CONTACT.email}`} className={link}>
            {CONTACT.email}
          </a>
          {", "}
          <a href={PROFILE.telegram} target="_blank" rel="noopener noreferrer" className={link}>
            Telegram
          </a>
        </p>
      </main>
    </div>
  );
}
