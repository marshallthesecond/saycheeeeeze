// How a session's card looks in Home's "Plan your shoot" (Marshall,
// 2026-12-26: more than one photo, a collage, or a colour card in the spirit
// of the playlist cards he likes). Chosen per service in the Studio
// (Services, a service, "Card on Home") and published with the rest of it.
//
//   photo    the cover, as before
//   collage  the cover and up to three more photos in a grid
//   poster   a colour ground, the session's name large, the cover and up to
//            two more photos as overlapping circles
//
// The cover is always the first photo; `photos` are the others, as storage
// paths in published, public albums (a visitor has to be able to load them).
// Client-safe: no imports.

export const CARD_STYLES = ["photo", "collage", "poster"] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

/** The poster's grounds: deep enough for white type, one family with the brand's red. */
export const CARD_COLORS = {
  pomegranate: "oklch(0.47 0.15 15)",
  plum: "oklch(0.42 0.11 335)",
  indigo: "oklch(0.43 0.11 275)",
  teal: "oklch(0.46 0.08 205)",
  olive: "oklch(0.47 0.09 125)",
  clay: "oklch(0.52 0.12 45)",
  slate: "oklch(0.40 0.03 250)",
  ink: "oklch(0.26 0.02 15)",
} as const;
export type CardColor = keyof typeof CARD_COLORS;
export const CARD_COLOR_NAMES = Object.keys(CARD_COLORS) as CardColor[];

/** The most photos besides the cover each style takes. */
export const CARD_EXTRA: Record<CardStyle, number> = { photo: 0, collage: 3, poster: 2 };

export interface HomeCard {
  style: CardStyle;
  /** Besides the cover, in order. */
  photos: string[];
  /** The poster's ground. Kept when the style changes, so switching back finds it. */
  color: CardColor;
}

export const DEFAULT_CARD: HomeCard = { style: "photo", photos: [], color: "pomegranate" };

export function isCardStyle(v: unknown): v is CardStyle {
  return typeof v === "string" && (CARD_STYLES as readonly string[]).includes(v);
}

export function isCardColor(v: unknown): v is CardColor {
  return typeof v === "string" && Object.hasOwn(CARD_COLORS, v);
}
