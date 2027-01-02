"use client";

// The Studio's section links. A Client Component only because the current
// section is read from the address; everything around it renders on the
// server.
//
// Galleries, Services, About me, Reviews (2026-12-28), Visitors (2027-01-02)
// and Uploads today.
// Bookings and Settings are added to ITEMS as each is built, and nothing else
// here changes.
//
// Two looks: a list with names in the sidebar, icons only in the phone's top
// bar.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, CloudUpload, Images, MessagesSquare, Tags, UserRound, type LucideIcon } from "lucide-react";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { STUDIO_ABOUT, STUDIO_HOME, STUDIO_REVIEWS, STUDIO_SERVICES, STUDIO_UPLOADS, STUDIO_VISITORS } from "@/src/lib/studio/config";

interface Item {
  href: string;
  /** A key in the Studio dictionary. */
  label: string;
  Icon: LucideIcon;
  /** Is this the section the address is in? */
  matches: (pathname: string) => boolean;
}

const ITEMS: Item[] = [
  {
    href: STUDIO_HOME,
    label: "nav.galleries",
    Icon: Images,
    matches: (p) => p === STUDIO_HOME || p === `${STUDIO_HOME}/new` || p.startsWith(`${STUDIO_HOME}/g/`),
  },
  {
    href: STUDIO_SERVICES,
    label: "nav.services",
    Icon: Tags,
    matches: (p) => p === STUDIO_SERVICES || p.startsWith(`${STUDIO_SERVICES}/`),
  },
  {
    href: STUDIO_ABOUT,
    label: "nav.about",
    Icon: UserRound,
    matches: (p) => p === STUDIO_ABOUT,
  },
  {
    href: STUDIO_REVIEWS,
    label: "nav.reviews",
    Icon: MessagesSquare,
    matches: (p) => p === STUDIO_REVIEWS,
  },
  {
    href: STUDIO_VISITORS,
    label: "nav.visitors",
    Icon: ChartNoAxesColumn,
    matches: (p) => p === STUDIO_VISITORS,
  },
  {
    href: STUDIO_UPLOADS,
    label: "nav.uploads",
    Icon: CloudUpload,
    matches: (p) => p === STUDIO_UPLOADS,
  },
];

export default function StudioNav({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const pathname = usePathname();
  const { t } = useT();

  if (compact) {
    return (
      <nav aria-label={t("brand")} className={className}>
        <ul className="flex items-center gap-0.5 max-[440px]:gap-0">
          {ITEMS.map(({ href, label, Icon, matches }) => {
            const active = matches(pathname);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-label={t(label)}
                  title={t(label)}
                  aria-current={active ? "page" : undefined}
                  // Smaller under 440px: five sections, the languages and
                  // Sign out share the bar with the name.
                  className={`inline-flex size-9 items-center justify-center rounded-md transition max-[440px]:size-[30px] max-[359px]:size-7 ${
                    active
                      ? "bg-foreground/8 text-foreground"
                      : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
                  }`}
                >
                  <Icon aria-hidden className="size-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={t("brand")} className={className}>
      <ul className="grid gap-1">
        {ITEMS.map(({ href, label, Icon, matches }) => {
          const active = matches(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm transition ${
                  active
                    ? "bg-foreground/8 font-semibold text-foreground"
                    : "text-muted-foreground hover:bg-foreground/6 hover:text-foreground"
                }`}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{t(label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
