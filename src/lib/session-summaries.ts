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

/** The storage paths sessionPicturesFor needs resolved. */
export function sessionPicturePaths(services: readonly ServiceData[], fallback: Record<string, string>): string[] {
  return [...new Set([...services.map((s) => serviceCover(s).path), ...Object.values(fallback)])];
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
