"use client";

// The photographer, from the portrait to Book: the About page's main section
// since 2026-11-17 (until then it was the left column of Home, and About had
// a card with a cover photo in its place).
//
// The portrait, the name, the headline (the page's only h1), what he shoots,
// the bio and the details list, the links on one line, and Book with Telegram
// beside it. A vertical "SHAMSHOD" ran beside the bio until 2026-12-11, when
// Marshall had it removed.
//
// 2026-12-18, at Marshall's request:
//   - Book and Telegram are much lower everywhere: 28px on a phone (were
//     36px), 32px from 768px (were 44px).
//   - On a phone only (below 768px):
//     - the links leave the card and sit right under it, on the page's black,
//       on one line and centred
//     - the name is in the italic serif
//     - the details list stands out: red labels, bold values, a size up.
//   The computer layout keeps the rest as it was.
//
// The same layout at every size: the portrait on the left, the words on the
// right. Below 768px it is a smaller copy (2026-11-17) that takes at most
// 40% of the screen's height: when a long bio would not fit, the bio is cut
// with a fade, and everything else stays whole. From 768px it is the full
// size, as it sits in About's middle column on a computer.
//
// The portrait is plain: the viewfinder corner marks and focus square that
// once framed it were removed on 2026-11-10 at Marshall's request.
//
// The portraits that take turns in it are chosen in the Studio since
// 2026-12-20 (About me, Profile pictures), each cropped around the point
// chosen there. With none chosen, the files in public/pfps (src/lib/pfps.ts).

import Link from "next/link";
import { Send } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { pfps } from "@/src/lib/pfps";
import { PROFILE } from "@/src/lib/profile";
import { CARD_SHAPE } from "@/src/components/profile/RailCards";
import ProfilePhotos, { type ProfileImage } from "@/src/components/common/ProfilePhotos";
import BioTypewriter from "@/src/components/common/BioTypewriter";
import SocialLinks from "@/src/components/common/SocialLinks";

/** The pictures in the code, for when none are chosen in the Studio. */
const BUILT_IN: ProfileImage[] = pfps.map((src) => ({ src }));

export default function ProfilePanel({
  albumsCount,
  photosCount,
  portraits = [],
}: {
  albumsCount: number;
  photosCount: number;
  /** Chosen in the Studio, in order. Empty: BUILT_IN. */
  portraits?: ProfileImage[];
}) {
  const { t, locale } = useT();
  const bio = useRef<HTMLDivElement>(null);

  // Fades the bio's last line only when it is actually cut.
  useLayoutEffect(() => {
    const el = bio.current;
    if (!el) return;
    const check = () => {
      el.dataset.cut = String(el.scrollHeight > el.clientHeight + 1);
    };
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, []);

  // The third flag hides a row on phones: "Shoots" repeats the tags right
  // under the title, and on a small phone its two lines are the bio's room.
  const details: [string, string, boolean?][] = [
    [t("profile.basedIn"), t("profile.basedInValue")],
    [t("profile.since"), String(PROFILE.sinceYear)],
    [t("profile.shoots"), t("profile.shootsValue"), true],
    [t("profile.archive"), t("profile.archiveValue", { albums: albumsCount, photos: photosCount })],
  ];

  return (
    <div className="flex flex-col gap-3">
      <section
        aria-label={t("profile.name")}
        className={
          // Phone: two columns, one row that is at most 40% of the screen.
          `grid max-h-[40dvh] grid-cols-[minmax(0,36%)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-3 ${CARD_SHAPE} bg-card p-3 sm:p-4 ` +
          // 768px and up: as it was.
          "md:max-h-none md:grid-rows-[auto] md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:gap-6 md:p-5 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]"
        }
      >
        <ProfilePhotos
          images={portraits.length > 0 ? portraits : BUILT_IN}
          interval={4000}
          alt={t("profile.portraitAlt")}
          progress={false}
          frameClassName="h-full w-full min-h-0 rounded-lg border-0! md:min-h-[360px] md:rounded-xl"
          sizes="(min-width: 1536px) 304px, (min-width: 1280px) 256px, (min-width: 1024px) 304px, (min-width: 768px) 272px, 36vw"
        />

        <div className="flex min-h-0 min-w-0 flex-col gap-1.5 md:gap-3.5">
          <div className="flex shrink-0 flex-col gap-1 md:gap-2">
            {/* The italic serif on a phone (Instrument Serif, and Playfair
                Display for Cyrillic: the site's display faces, already loaded). */}
            <p className="font-serif text-[30px] italic leading-none md:font-sans md:text-[34px] md:font-extrabold md:not-italic md:tracking-[-0.03em]">
              {t("profile.name")}
            </p>
            <h1 className="text-xs font-semibold leading-snug md:text-[15px]">{t("about.heroTitle")}</h1>
            <ul className="flex flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {PROFILE.specialties.map((s) => (
                <li
                  key={s}
                  className="shrink-0 whitespace-nowrap rounded-full border border-border px-2 py-px text-[10px] text-foreground md:px-2.5 md:py-0.5 md:text-[11px]"
                >
                  {t(`profile.tags.${s}`)}
                </li>
              ))}
            </ul>
          </div>

          {/* Bio and details: the only part that gives way when the phone
              version runs out of height. */}
          <div className="flex min-h-0 min-w-0 flex-col gap-2 md:gap-3">
            <div
              ref={bio}
              className="min-h-0 overflow-hidden data-[cut=true]:[mask-image:linear-gradient(to_bottom,black_65%,transparent)]"
            >
              <BioTypewriter size="compact" className="max-md:leading-[1.45]! md:text-sm" />
            </div>
            <dl className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 gap-y-1 md:gap-x-3">
              {details.map(([k, v, deskOnly]) => (
                <div key={k} className={deskOnly ? "hidden md:contents" : "contents"}>
                  {/* Label and value a step smaller on the narrowest phones (under 360px), so
                      "7 альбомов, 49 фото" stays on one line. */}
                  <dt className="text-[11px] font-medium text-accent-warm max-md:leading-tight max-[359px]:text-[10px] md:text-xs md:font-normal md:text-muted-foreground">
                    {k}
                  </dt>
                  <dd className="text-[12.5px] font-semibold text-foreground max-md:leading-tight max-[359px]:text-[11px] md:text-[13px] md:font-normal">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* In the card from 768px; a phone has them under it (below). */}
          <SocialLinks
            links={PROFILE.socials}
            maxPx={12}
            spread={false}
            label={t("profile.links")}
            className="hidden shrink-0 md:block"
          />

          <div className="mt-auto flex shrink-0 gap-2">
            <Link
              href={`/${locale}/book`}
              className="btn-glass-primary flex h-7 min-w-0 flex-1 items-center justify-center whitespace-nowrap px-2 text-[11px] font-semibold md:h-8 md:text-[13px]"
            >
              {t("about.ctaButton")}
            </Link>
            <a
              href={PROFILE.telegram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Telegram"
              className="btn-glass flex size-7 shrink-0 items-center justify-center md:h-8 md:w-auto md:px-3.5 md:text-[13px] md:font-semibold"
            >
              {/* An icon on a phone, where "Telegram" is also in the links just under the card. */}
              <Send aria-hidden className="size-3.5 md:hidden" />
              <span aria-hidden className="hidden md:inline">Telegram</span>
            </a>
          </div>
        </div>
      </section>

      {/* A phone: the links under the card, on the page, one line, centred. */}
      <SocialLinks links={PROFILE.socials} maxPx={13} center label={t("profile.links")} className="md:hidden" />
    </div>
  );
}
