// Sharing: what the share pop-up (components/common/ShareSheet.tsx) is given
// and the links it opens. The pictures it makes for a story: src/lib/stories.
// Browser only.

import type { LadderSources } from "@/src/lib/ladder";

export interface SharePhoto {
  src: string;
  ladder?: LadderSources;
  thumbhash?: string;
  width?: number;
  height?: number;
  fileName?: string;
  /** Its place in the album, from 1: the frame's number on a story's film. */
  n?: number;
}

export interface ShareTarget {
  /**
   * What is being sent. "album": a link, its first photos on the card.
   * "photo": one photo, as a link or as the picture itself. "photos": a few
   * chosen ones, which only the phone's own share can carry.
   */
  kind: "album" | "photo" | "photos";
  url: string;
  /** The album's name, under the picture and in the message. */
  title: string;
  /** Small, after the name: "Tashkent, 2026". */
  meta?: string;
  /** Where and when, for a story. "Tashkent, 2026". */
  place?: string;
  /** Album: up to three for the card, its cover first. Photo: the one. Photos: all of them. */
  photos: SharePhoto[];
  /** Album: all of its photos in order, for its stories to choose from. */
  pool?: SharePhoto[];
  /** Said under the card: what the other person needs besides the link. */
  note?: string;
}

/** An album's photos with their places in it. */
export const numbered = <T extends SharePhoto>(photos: T[]): (T & { n: number })[] => photos.map((p, i) => ({ ...p, n: i + 1 }));

export const telegramShare = (url: string, text: string): string =>
  `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;

export const whatsappShare = (url: string, text: string): string => `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;

/** Height over width. Unknown: the usual upright frame. */
export function ratioOfPhoto(p: SharePhoto | undefined): number {
  return p?.width && p.height ? p.height / p.width : 1.5;
}

/** "https://www.saycheeeeeze.studio/en/albums/sara" as an address on an envelope. */
export function addressLines(url: string): string[] {
  try {
    const u = new URL(url);
    const parts = decodeURIComponent(u.pathname).split("/").filter(Boolean);
    const last = parts.slice(2).join("/") || parts.slice(1).join("/");
    return [u.host.replace(/^www\./, ""), parts.slice(0, 2).join("/"), ...(parts.length > 2 ? [last] : [])].filter(Boolean);
  } catch {
    return [url];
  }
}

export type DeviceShare = "shared" | "cancelled" | "unavailable";

/** The device's own share, with files or a link. */
export async function deviceShare(data: ShareData): Promise<DeviceShare> {
  try {
    if (typeof navigator.share !== "function") return "unavailable";
    if (data.files && !navigator.canShare?.({ files: data.files })) return "unavailable";
    await navigator.share(data);
    return "shared";
  } catch (e) {
    return (e as Error)?.name === "AbortError" ? "cancelled" : "unavailable";
  }
}

/** Can this browser hand files over at all? Asked with an empty picture. */
export function canShareFiles(): boolean {
  try {
    return Boolean(navigator.canShare?.({ files: [new File([""], "photo.jpg", { type: "image/jpeg" })] }));
  } catch {
    return false;
  }
}

/** Saves a file made in the browser. */
export function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
