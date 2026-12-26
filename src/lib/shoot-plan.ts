// The session types and their lengths for Home's "Plan your shoot" (test,
// 2026-12-08): what a visitor chooses before the booking form, which then
// opens on that session and length (?service=&package=).
//
// Built on the server, like session-summaries.ts, so services.ts stays out of
// the browser bundle: the page gets a few titles, formatted prices and lengths.
// Only lengths the booking form can take (a package with an id) are offered.

import type { AlbumPhoto } from "@/src/lib/albums";
import type { SessionCard, SessionPicture } from "@/src/lib/session-summaries";
import type { Locale } from "@/src/lib/i18n/config";
import { formatSom } from "@/src/lib/packages";
import { PROFILE } from "@/src/lib/profile";
import { entryPackage, offeredGroups, offeredPackages, pickLocale, type ServiceData, type ServicePackage } from "@/src/lib/services";
import { formatDelivery, formatPhotoCountShort, packageDuration } from "@/src/lib/service-format";

export interface PlanTier {
  /** The booking form's package id. */
  id: string;
  /** A name set in the Studio ("Classic"); the length is the title without one. */
  name?: string;
  /** "1 hour", "Full day". */
  duration: string;
  /** "25–40 photos". */
  photos: string;
  /** "in 5 days". */
  delivery: string;
  price: string;
  /** Marked "Most popular". */
  highlight: boolean;
  /** "group session", "up to 5". */
  note?: string;
}

export interface PlanGroup {
  /** Set when the service sells its lengths in groups (graduation: on your own, as a group). */
  title?: string;
  tiers: PlanTier[];
}

export interface PlanSession {
  slug: string;
  title: string;
  tagline: string;
  /** "commercial" | "moments" | "fashion": the small label on the card (cat.*). */
  category: ServiceData["category"];
  /** "250 000 so'm", the lowest price on offer. */
  fromPrice: string | null;
  photo?: AlbumPhoto;
  /** CSS object-position, the Studio's focus point for the service's cover. */
  photoPosition?: string;
  /** A collage or colour card set in the Studio; none: the cover alone. */
  card?: SessionCard;
  groups: PlanGroup[];
}

function tier(pkg: ServicePackage, locale: Locale): PlanTier | null {
  if (!pkg.id) return null;
  return {
    id: pkg.id,
    ...(pkg.name ? { name: pickLocale(pkg.name, locale) } : {}),
    duration: packageDuration(pkg, locale),
    photos: formatPhotoCountShort(pkg.photos, locale),
    delivery: formatDelivery(pkg.delivery, locale),
    price: formatSom(pkg.priceUzs, locale),
    highlight: Boolean(pkg.highlight),
    ...(pkg.note ? { note: pickLocale(pkg.note, locale) } : {}),
  };
}

/**
 * The sessions Home offers (PROFILE.sessions, in that order), as the site shows
 * them: the Studio's titles and prices, the ones turned off left out, and a
 * session with nothing bookable left out too.
 */
export function planSessions(
  locale: Locale,
  photoFor: (slug: string) => SessionPicture | undefined,
  services: readonly ServiceData[],
  /** slug → its Home card (sessionCardsFor); none: the cover alone. */
  cardFor: (slug: string) => SessionCard | undefined = () => undefined,
): PlanSession[] {
  const out: PlanSession[] = [];
  for (const slug of PROFILE.sessions) {
    const service = services.find((s) => s.slug === slug);
    if (!service || service.off) continue;
    const groups: PlanGroup[] = service.packageGroups?.length
      ? offeredGroups(service).map((g) => ({
          title: pickLocale(g.title, locale),
          tiers: g.packages
            .filter((p) => !p.retired)
            .map((p) => tier(p, locale))
            .filter((t): t is PlanTier => t !== null),
        }))
      : [
          {
            tiers: offeredPackages(service)
              .map((p) => tier(p, locale))
              .filter((t): t is PlanTier => t !== null),
          },
        ];
    const bookable = groups.filter((g) => g.tiers.length > 0);
    if (bookable.length === 0) continue;
    const entry = entryPackage(service);
    const picture = photoFor(slug);
    const card = cardFor(slug);
    out.push({
      slug,
      title: pickLocale(service.title, locale),
      tagline: pickLocale(service.tagline, locale),
      category: service.category,
      fromPrice: entry ? formatSom(entry.priceUzs, locale) : null,
      ...(picture ? { photo: picture.photo, photoPosition: picture.position } : {}),
      ...(card ? { card } : {}),
      groups: bookable,
    });
  }
  return out;
}
