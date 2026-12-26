// One line per session type for the "Sessions" lists on Home and About:
// localised title, the cheapest price actually on offer, and a photograph.
//
// Built on the server so services.ts (70 KB of copy in three languages) stays
// out of the browser bundle for pages that only need four titles and prices.

import type { AlbumPhoto } from "@/src/lib/albums";
import type { Locale } from "@/src/lib/i18n/config";
import { formatSom } from "@/src/lib/packages";
import { PROFILE } from "@/src/lib/profile";
import { entryPackage, pickLocale, serviceCover, servicesData, type ServiceData } from "@/src/lib/services";
import { CARD_EXTRA, type CardColor, type CardStyle } from "@/src/lib/home-card";

export interface SessionSummary {
  slug: string;
  title: string;
  /** "250 000 so'm", already formatted for the locale; null when nothing is on offer. */
  fromPrice: string | null;
  photo?: AlbumPhoto;
  /** CSS object-position, the Studio's focus point: "50% 30%". */
  photoPosition?: string;
}

/** A session's picture and where its subject sits. */
export interface SessionPicture {
  photo: AlbumPhoto;
  /** CSS object-position: "50% 30%". */
  position: string;
}

/** A session's Home card as the Studio set it, its other photos resolved. */
export interface SessionCard {
  style: CardStyle;
  color: CardColor;
  /** Besides the cover, the ones its style shows and the site knows. */
  extras: AlbumPhoto[];
}

/** The photos the card's style shows besides the cover. */
function cardPaths(service: ServiceData): string[] {
  const card = service.homeCard;
  return card ? card.photos.slice(0, CARD_EXTRA[card.style]) : [];
}

/** The storage paths sessionPicturesFor and sessionCardsFor need resolved. */
export function sessionPicturePaths(services: readonly ServiceData[], fallback: Record<string, string>): string[] {
  return [
    ...new Set([...services.map((s) => serviceCover(s).path), ...services.flatMap(cardPaths), ...Object.values(fallback)]),
  ];
}

/**
 * Each session's Home card (2026-12-26): its style and colour, and the other
 * photos it shows, left out where the site has no row for the path.
 */
export function sessionCardsFor(
  services: readonly ServiceData[],
  index: Record<string, AlbumPhoto | undefined>,
): (slug: string) => SessionCard | undefined {
  return (slug) => {
    const service = services.find((s) => s.slug === slug);
    const card = service?.homeCard;
    if (!service || !card || card.style === "photo") return undefined;
    const extras = cardPaths(service).flatMap((p) => (index[p] ? [index[p] as AlbumPhoto] : []));
    return { style: card.style, color: card.color, extras };
  };
}

/**
 * Each session's picture (2026-12-20): the cover chosen for the service in the
 * Studio (serviceCover), so what Marshall picks there is what Home and About
 * show. The photograph named in about/photos.ts (SESSION_PHOTOS) stands in
 * only when the cover is not a photo the site knows (no row for its path),
 * and then without a focus point, which belongs to the cover.
 *
 * @param index storage path → photo, from getPhotosByPaths(sessionPicturePaths(...)).
 */
export function sessionPicturesFor(
  services: readonly ServiceData[],
  index: Record<string, AlbumPhoto | undefined>,
  fallback: Record<string, string>,
): (slug: string) => SessionPicture | undefined {
  return (slug) => {
    const service = services.find((s) => s.slug === slug);
    if (service) {
      const { path, focus } = serviceCover(service);
      const photo = index[path];
      if (photo) return { photo, position: `${focus.x}% ${focus.y}%` };
    }
    const spare = fallback[slug] ? index[fallback[slug]] : undefined;
    return spare ? { photo: spare, position: "50% 50%" } : undefined;
  };
}

/**
 * @param photoFor slug → picture, for the thumbnail (sessionPicturesFor).
 *                 Optional: a session with no picture simply shows none.
 * @param services the services as the site shows them (getLiveServices()):
 *                 the Studio's titles and prices, and the ones turned off left
 *                 out. Defaults to the code's.
 */
export function sessionSummaries(
  locale: Locale,
  photoFor: (slug: string) => SessionPicture | undefined = () => undefined,
  services: readonly ServiceData[] = servicesData,
): SessionSummary[] {
  const out: SessionSummary[] = [];
  for (const slug of PROFILE.sessions) {
    const service = services.find((s) => s.slug === slug);
    if (!service || service.off) continue;
    const entry = entryPackage(service);
    const picture = photoFor(slug);
    out.push({
      slug,
      title: pickLocale(service.title, locale),
      fromPrice: entry ? formatSom(entry.priceUzs, locale) : null,
      ...(picture ? { photo: picture.photo, photoPosition: picture.position } : {}),
    });
  }
  return out;
}
