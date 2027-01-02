// Stories for the share pop-up: which designs there are for what is being
// shared, which of its photos go in each, and the finished picture.
// Browser only, and loaded when someone asks for a story (StoryPicker.tsx).

import { fetchPhotoFile, sharePhotoUrl } from "@/src/lib/gallery";
import { hasLadder } from "@/src/lib/ladder";
import type { SharePhoto } from "@/src/lib/share";
import { freeSheets, isUpright, sheet, type StoryFonts } from "./canvas";
import { DESIGNS, type StoryDesign, type StoryPhoto, type StoryWords } from "./designs";

export type { StoryDesign, StoryFonts, StoryWords };

/** An album of one photo is that photo. */
export const designsFor = (several: boolean, count: number): StoryDesign[] =>
  several && count > 1 ? DESIGNS.filter((d) => d.of === "many" && d.photos[0] <= count) : DESIGNS.filter((d) => d.of === "one");

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const stands = (p: SharePhoto): boolean => isUpright({ width: p.width ?? 2, height: p.height ?? 3 });

/**
 * The photos for one design, the one that leads it first. `turn` 0 starts from
 * `lead` (the album's cover); every next turn brings others, until all of them
 * have been seen.
 */
export function choose(design: StoryDesign, pool: SharePhoto[], lead: SharePhoto | undefined, turn: number): SharePhoto[] {
  const most = Math.min(design.photos[1], pool.length);
  // Nearly every design crops its photos to one shape: the one most of them have.
  // Prints and a cover take either.
  let from = pool;
  if (design.id !== "prints" && design.id !== "cover") {
    const upright = pool.filter(stands);
    const shape = upright.length * 2 >= pool.length ? upright : pool.filter((p) => !stands(p));
    if (shape.length >= design.photos[0]) from = shape;
  }

  // The lead, then the others in long even steps through the album, so that
  // neighbours, which are often nearly the same picture, don't meet.
  const at = lead ? from.findIndex((p) => p.src === lead.src) : -1;
  const others = at < 0 ? from : from.filter((_, i) => i !== at);
  const n = others.length;
  let step = Math.max(1, Math.round(n * 0.382));
  while (n > 1 && gcd(step, n) !== 1) step++;
  const order = [...(at < 0 ? [] : [from[at]]), ...others.map((_, i) => others[(i * step) % n])];

  if (design.id === "contact") {
    // Frames as they were shot, one after another, round the one that is ringed.
    const row = stands(from[0]) ? 3 : 2;
    const count = Math.floor(Math.min(most, from.length, row === 3 ? 12 : 6) / row) * row;
    const first = order[turn % order.length];
    const start = Math.max(0, Math.min(from.length - count, from.indexOf(first) - Math.floor(count / 2)));
    return [first, ...from.slice(start, start + count).filter((p) => p !== first)];
  }
  const count = Math.min(most, order.length);
  // Few photos: every turn at least puts another one first.
  const jump = order.length > count ? count : 1;
  return Array.from({ length: count }, (_, i) => order[(turn * jump + i) % order.length]);
}

/** One photo of several is small in the picture: a small file will do. */
async function pictureOf(photo: SharePhoto, design: StoryDesign): Promise<ImageBitmap> {
  if (design.of === "many" && hasLadder(photo.ladder)) {
    const { base, widths, query } = photo.ladder;
    const width = widths.find((w) => w >= design.sharp) ?? widths[widths.length - 1];
    try {
      return await createImageBitmap(await fetchPhotoFile(`${base}/${width}.webp${query}`));
    } catch {
      // The share file is the one that is always allowed to be read.
    }
  }
  return createImageBitmap(await fetchPhotoFile(sharePhotoUrl(photo)));
}

/** All the letters the designs will ask for, before anything is drawn. */
async function lettersReady(words: StoryWords, fonts: StoryFonts): Promise<void> {
  const text = `${words.title} ${words.place ?? ""} saycheeeeeze.studio 0123456789A`;
  const wanted = [
    [400, fonts.sans], [500, fonts.sans], [600, fonts.sans],
    [400, fonts.accent], [500, fonts.accent], [600, fonts.accent],
    [800, fonts.tall], [900, fonts.tall],
  ] as const;
  await Promise.all(wanted.map(([weight, family]) => document.fonts.load(`${weight} 40px ${family}`, text).catch(() => [])));
}

/** The finished story, 1080 × 1920. */
export async function makeStory(design: StoryDesign, photos: SharePhoto[], words: StoryWords, fonts: StoryFonts): Promise<File> {
  await lettersReady(words, fonts);
  // One that can't be fetched leaves the story, unless it can't do without.
  const got = await Promise.allSettled(photos.map(async (p): Promise<StoryPhoto> => ({ picture: await pictureOf(p, design), n: p.n })));
  const ready = got.flatMap((g) => (g.status === "fulfilled" ? [g.value] : []));
  try {
    if (ready.length < design.photos[0]) throw new Error("not enough photos");
    const [canvas, ctx] = sheet();
    design.draw(ctx, ready, words, fonts);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("no picture");
    return new File([blob], `saycheeeeeze-${design.id}.jpg`, { type: "image/jpeg" });
  } finally {
    ready.forEach(({ picture }) => "close" in picture && picture.close());
    freeSheets();
  }
}
