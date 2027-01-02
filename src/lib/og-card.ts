// The picture a shared link shows in Telegram, WhatsApp, Instagram and
// Facebook: 1200 × 630, made from the site's own photos by /og/… (src/app/og).
//
//   home, about, book     three photos side by side
//   album/sara            its cover and two more
//   photo/sara/3f9a1c2e   that one photo, whole, over itself out of focus
//   service/portraits     its cover and its first picks, or samples
//
// Here: which photos each card is made of, and its address. The address ends
// in a code made from them (?v=), so a card with new photos is a new address
// and the apps, which remember pictures for weeks, fetch it again.

import "server-only";

import { createHash } from "node:crypto";
import {
  getAlbumBySlug,
  getMixedAlbumPhotos,
  getPhotosByPaths,
  getPlacements,
  getPortfolioPhotos,
  getProfilePictures,
  type AlbumPhoto,
} from "./albums";
import { fallbackSrcUpTo, hasLadder, shareSrc } from "./ladder";
import { getLiveServices } from "./live-services";
import { BEST_PICKS_PLACE, servicePlace } from "./placements";
import { PROFILE } from "./profile";
import { SITE_URL } from "./site-url";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
const WHOLE = 3;

export interface CardPhoto {
  /** A WebP wide enough for the card. */
  src: string;
  /** Where its subject sits, in percent, when the Studio says. */
  focus?: { x: number; y: number };
}

export interface OgCard {
  photos: CardPhoto[];
  /** One photo shown whole rather than cropped to fill. */
  whole: boolean;
  /** A JPEG to answer with if the card can't be drawn. */
  plain: string;
}

/** A photo with its smaller copies. Without them there is only the original, tens of megabytes. */
function usable(photo: AlbumPhoto | undefined): photo is AlbumPhoto {
  return Boolean(photo && hasLadder(photo.ladder));
}

const upright = (p: AlbumPhoto) => !p.width || !p.height || p.height >= p.width;

function card(photos: { photo: AlbumPhoto; focus?: { x: number; y: number } }[], whole = false): OgCard | null {
  const seen = new Set<string>();
  const list = photos.filter(({ photo }) => usable(photo) && !seen.has(photo.src) && seen.add(photo.src));
  if (list.length === 0) return null;
  // Two halves of a wide photo each say nothing: three or one.
  const used = whole || list.length < WHOLE ? list.slice(0, 1) : list.slice(0, WHOLE);
  const alone = used.length === 1;
  return {
    photos: used.map(({ photo, focus }) => ({ src: fallbackSrcUpTo(photo.ladder!, alone ? 1440 : 1080), ...(focus ? { focus } : {}) })),
    // An upright photo cropped to a wide card loses most of itself.
    whole: whole || (alone && upright(used[0].photo)),
    plain: shareSrc(used[0].photo.ladder!),
  };
}

const plainList = (photos: AlbumPhoto[]) => photos.map((photo) => ({ photo }));

/** Upright photos first: a third of the card is an upright frame. */
function uprightFirst(photos: AlbumPhoto[]): AlbumPhoto[] {
  return [...photos.filter(upright), ...photos.filter((p) => !upright(p))];
}

/** Best picks as chosen in the Studio, then the portfolio's. */
async function bestPicks(): Promise<AlbumPhoto[]> {
  const [placements, portfolio] = await Promise.all([getPlacements(), getPortfolioPhotos()]);
  const chosen = (placements?.[BEST_PICKS_PLACE] ?? []).map((p) => p.photo);
  return uprightFirst([...chosen, ...portfolio.filter((p) => !p.hidden)]);
}

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;

/** What the card at this path is made of. Null when there is no such card, or nothing to draw it from. */
export async function ogCard(path: string): Promise<OgCard | null> {
  const [kind, slug, photoId] = path.split("/");

  if (kind === "home") return card(plainList(await bestPicks()));

  if (kind === "about") {
    const [portraits, picks] = await Promise.all([getProfilePictures(), bestPicks()]);
    const me = portraits[0];
    // Home's three, moved on by two, so the two links don't look alike.
    return card([
      ...(me ? [{ photo: me.photo, focus: percent(me.position) }] : []),
      ...plainList(picks.slice(WHOLE)),
      ...plainList(picks),
    ]);
  }

  if (kind === "book") {
    const services = (await getLiveServices()).filter((s) => !s.off && (PROFILE.sessions as readonly string[]).includes(s.slug));
    const covers = await getPhotosByPaths(services.map((s) => s.coverPath));
    const found = services.flatMap((s) => (covers[s.coverPath] ? [{ photo: covers[s.coverPath], focus: s.coverFocus }] : []));
    return card(found.length >= WHOLE ? found : [...found, ...plainList(await bestPicks())]);
  }

  if (kind === "service" && slug && SLUG.test(slug)) {
    const service = (await getLiveServices()).find((s) => s.slug === slug && !s.off);
    if (!service) return null;
    const [covers, placements, samples] = await Promise.all([
      getPhotosByPaths([service.coverPath]),
      getPlacements(),
      getMixedAlbumPhotos(service.sampleAlbums ?? [], 12),
    ]);
    const cover = covers[service.coverPath];
    return card([
      ...(cover ? [{ photo: cover, focus: service.coverFocus }] : []),
      ...plainList((placements?.[servicePlace(slug)] ?? []).map((p) => p.photo)),
      ...plainList(uprightFirst(samples)),
    ]);
  }

  if (kind === "album" && slug && SLUG.test(slug)) {
    const album = await getAlbumBySlug(slug);
    if (!album) return null;
    const cover = album.photos.find((p) => p.src === album.cover) ?? album.photos[0];
    return card(plainList([...(cover ? [cover] : []), ...uprightFirst(album.photos)]));
  }

  if (kind === "photo" && slug && SLUG.test(slug) && photoId) {
    const found = await photoInAlbum(slug, photoId);
    return found ? card([{ photo: found.photo }], true) : null;
  }
  return null;
}

/** "50% 20%" as numbers. */
function percent(position: string | undefined): { x: number; y: number } | undefined {
  const m = /^(\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%$/.exec(position ?? "");
  return m ? { x: Number(m[1]), y: Number(m[2]) } : undefined;
}

/** The photo a link like /albums/sara/3f9a1c2e names: the first eight characters of its id. */
export async function photoInAlbum(slug: string, shortId: string) {
  if (!/^[0-9a-f]{8}$/.test(shortId)) return null;
  const album = await getAlbumBySlug(slug);
  const photo = album?.photos.find((p) => p.id?.startsWith(shortId));
  return album && photo ? { album, photo } : null;
}

export function cardCode(found: OgCard): string {
  // Without the signature of a private file: it changes with the calendar, the photo does not.
  const made = found.photos.map((p) => `${p.src.split("?")[0]}@${p.focus?.x ?? ""},${p.focus?.y ?? ""}`).join("|");
  return createHash("sha256").update(made).digest("hex").slice(0, 10);
}

/** For a page's metadata: its card, or nothing when there is none to draw. */
export async function ogImages(path: string, alt: string) {
  const found = await ogCard(path).catch(() => null);
  if (!found) return undefined;
  return [{ url: `${SITE_URL}/og/${path}.jpg?v=${cardCode(found)}`, width: OG_WIDTH, height: OG_HEIGHT, type: "image/jpeg", alt }];
}
