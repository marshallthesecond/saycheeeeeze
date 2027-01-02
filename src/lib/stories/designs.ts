// The pictures the share pop-up makes for a story: what each one looks like.
// Seven for one photo, eight for an album or a few chosen photos (Marshall,
// 2027-01-03: "several beautiful options"). Each is 1080 × 1920 and keeps its
// words clear of Instagram's own buttons.
//
// To add one: a draw function, a line in DESIGNS, and its name in the three
// dictionaries under "share.designs".

import { qrPath } from "@/src/lib/qr";
import {
  carriedUp,
  deep,
  dice,
  falloff,
  fill,
  film,
  fit,
  fitted,
  H,
  INK,
  isUpright,
  lightAbove,
  nameLines,
  nameOnOne,
  outOfFocus,
  envelope,
  pale,
  PAPER,
  pencilRing,
  perforated,
  POMEGRANATE,
  postmark,
  rounded,
  SAFE_BOTTOM,
  SAFE_TOP,
  shadow,
  sheet,
  tonesOf,
  turned,
  W,
  write,
  type Ctx,
  type Frame,
  type Picture,
  type StoryFonts,
} from "./canvas";

export interface StoryPhoto {
  picture: Picture;
  /** Its place in the album, from 1. */
  n?: number;
}

export interface StoryWords {
  title: string;
  /** "Tashkent, 2026". */
  place?: string;
  /** What the QR code on a cover opens. */
  link: string;
}

export interface StoryDesign {
  id: string;
  /** For one photo, or for several. */
  of: "one" | "many";
  /** The fewest and the most photos it holds. */
  photos: [min: number, max: number];
  /** How wide a photo has to be to stay sharp in it. */
  sharp: number;
  draw: (ctx: Ctx, photos: StoryPhoto[], words: StoryWords, fonts: StoryFonts) => void;
}

const SITE = "saycheeeeeze.studio";

/** The site's address, small, in the middle. */
function signature(ctx: Ctx, y: number, fonts: StoryFonts, ink = PAPER): void {
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `500 32px ${fonts.sans}`;
  ctx.fillText(SITE, W / 2, y);
  ctx.textAlign = "left";
}

/** A photo printed on paper, its middle at 0, 0. `foot` is the paper under it, where the name goes. */
function print(ctx: Ctx, p: Picture, w: number, h: number, edge: number, foot: number, name?: { text: string; place?: string }, fonts?: StoryFonts): void {
  const cw = w + edge * 2;
  const ch = h + edge + foot;
  const x = -cw / 2;
  const y = -ch / 2;
  shadow(ctx, 60, 26, 0.55, () => {
    ctx.fillStyle = PAPER;
    ctx.fillRect(x, y, cw, ch);
  });
  falloff(ctx, x, y, cw, ch, 0.1);
  fill(ctx, p, x + edge, y + edge, w, h);
  if (!name || !fonts) return;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  const title = fitted(ctx, name.text, (px) => `400 ${px}px ${fonts.accent}`, { width: w, height: foot * (name.place ? 0.48 : 0.62), lines: 2, from: 40, leading: 1.2 });
  const small = 27;
  const block = title.lines.length * title.leading + (name.place ? small * 1.35 : 0);
  let at = y + edge + h + (foot - block) / 2 + title.px * 0.92;
  write(ctx, title.lines, x + edge, at, title.leading);
  if (!name.place) return;
  at += (title.lines.length - 1) * title.leading + small * 1.5;
  ctx.globalAlpha = 0.7;
  ctx.font = `400 ${small}px ${fonts.sans}`;
  ctx.fillText(name.place, x + edge, at);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// One photo
// ---------------------------------------------------------------------------

/** A print on top of itself, out of focus. */
const drawPrint: StoryDesign["draw"] = (ctx, [{ picture }], words, fonts) => {
  outOfFocus(ctx, picture, 0.5);
  const [w, h] = fit(picture, isUpright(picture) ? 776 : 900, 1120);
  turned(ctx, W / 2, 915, -3, () => print(ctx, picture, w, h, 32, 158, { text: nameOnOne(words.title), place: words.place }, fonts));
  signature(ctx, H - 250, fonts);
};

/** The photo on a magazine, with the site's name across the top. */
const drawCover: StoryDesign["draw"] = (ctx, [{ picture }], words, fonts) => {
  const tones = tonesOf(picture);
  const whole = isUpright(picture);
  let ink = "#fff";
  const masthead = () => {
    const name = fitted(ctx, "saycheeeeeze", (px) => `800 ${px}px ${fonts.tall}`, { width: W - 96, lines: 1, from: 420 });
    ctx.font = `800 ${name.px}px ${fonts.tall}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = ink;
    ctx.fillText("saycheeeeeze", W / 2, 420);
    ctx.textAlign = "left";
  };
  if (whole) {
    // Lower than the page, or the name would be across the eyes.
    carriedUp(ctx, picture, 320);
    const top = ctx.createLinearGradient(0, 0, 0, 640);
    top.addColorStop(0, "rgba(0,0,0,0.5)");
    top.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, 640);
    const foot = ctx.createLinearGradient(0, 1000, 0, H);
    foot.addColorStop(0, "rgba(0,0,0,0)");
    foot.addColorStop(0.45, "rgba(0,0,0,0.46)");
    foot.addColorStop(1, "rgba(0,0,0,0.78)");
    ctx.fillStyle = foot;
    ctx.fillRect(0, 1000, W, H - 1000);
  } else {
    ctx.fillStyle = deep(tones, 0.36);
    ctx.fillRect(0, 0, W, H);
    ink = pale(tones, 0.94);
    // Landscape: a band across a cover of its own colour.
    const h = Math.min(840, Math.max(W * 0.78, W * (picture.height / picture.width)));
    fill(ctx, picture, 0, 510 + (840 - h) / 2, W, h);
  }
  masthead();

  // The code where a magazine has its bar code.
  const qr = qrPath(words.link);
  const box = 190;
  const qx = W - 56 - box;
  const qy = SAFE_BOTTOM + 30 - box;
  if (qr) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(qx, qy, box, box);
    ctx.save();
    ctx.translate(qx + 17, qy + 17);
    ctx.scale((box - 34) / qr.size, (box - 34) / qr.size);
    ctx.fillStyle = "#000";
    ctx.fill(new Path2D(qr.d));
    ctx.restore();
  }

  ctx.fillStyle = ink;
  ctx.textBaseline = "alphabetic";
  const room = W - 56 * 2 - box - 50;
  const title = fitted(ctx, nameLines(words.title).join("\n"), (px) => `600 ${px}px ${fonts.accent}`, { width: room, height: 330, lines: 3, from: 96, leading: 1.12 });
  const last = SAFE_BOTTOM + 30 - (words.place ? 58 : 4);
  write(ctx, title.lines, 56, last - (title.lines.length - 1) * title.leading, title.leading);
  if (words.place) {
    ctx.font = `400 36px ${fonts.sans}`;
    ctx.fillText(words.place, 56, SAFE_BOTTOM + 30 - 2);
  }
};

/** The film behind everything: light coming up through the table. */
function lightTable(ctx: Ctx): void {
  const glow = ctx.createRadialGradient(W / 2, 860, 100, W / 2, 900, 1250);
  glow.addColorStop(0, "#FFFFFF");
  glow.addColorStop(1, "#D5D8DA");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
}

/** A frame on film, as large as the story. */
const drawFilm: StoryDesign["draw"] = (ctx, [{ picture, n = 1 }], words, fonts) => {
  const before = Math.max(0, n - 1);
  lightTable(ctx);
  if (isUpright(picture)) {
    const mm = W / 35;
    const frames: Frame[] = [
      { picture, n: before, dim: 0.62 },
      { picture, n },
      { picture, n: n + 1, dim: 0.62 },
    ];
    const marks = [SITE, nameOnOne(words.title), words.place ?? ""].filter(Boolean);
    ctx.drawImage(film({ width: W, length: H, shift: 925 - 56 * mm, frames, words: marks }, fonts), 0, 0);
    return;
  }
  const mm = (W * 0.94) / 36;
  const length = W * 1.3;
  const frames: Frame[] = [
    { picture, n: before, dim: 0.55 },
    { picture, n },
    { picture, n: n + 1, dim: 0.55 },
  ];
  const strip = film({ width: 35 * mm, length, shift: length / 2 - 56 * mm, frames, words: [SITE] }, fonts, true);
  turned(ctx, W / 2, 860, -4, () => shadow(ctx, 40, 14, 0.36, () => ctx.drawImage(strip, -strip.width / 2, -strip.height / 2)));
  tape(ctx, W / 2, 1500, 2, nameOnOne(words.title), words.place, fonts);
};

const yearOf = (place?: string): string => place?.match(/\d{4}/)?.[0] ?? "";
const townOf = (place?: string): string => place?.replace(/,?\s*\d{4}/, "").trim() ?? "";
const POST_INK = "rgba(24,14,20,0.86)";

/** The photo as a postage stamp, posted. The site's address is in the postmark. */
const drawStamp: StoryDesign["draw"] = (ctx, [{ picture }], words, fonts) => {
  ctx.fillStyle = envelope(tonesOf(picture));
  ctx.fillRect(0, 0, W, H);
  falloff(ctx, 0, 0, W, H, 0.14);
  const [w, h] = isUpright(picture) ? fit(picture, 760, 1080) : fit(picture, 880, 1080);
  const edge = 46;
  const foot = 132;
  const cw = w + edge * 2;
  const ch = h + edge + foot;
  const y0 = isUpright(picture) ? 850 : 890;
  turned(ctx, W / 2, y0, 2.5, () => {
    shadow(ctx, 46, 20, 0.38, () => {
      ctx.fillStyle = "#FCFAF6";
      perforated(ctx, cw, ch, 13);
      ctx.fill();
    });
    const x = -w / 2;
    const y = -ch / 2 + edge;
    fill(ctx, picture, x, y, w, h);
    ctx.fillStyle = INK;
    ctx.textBaseline = "alphabetic";
    const base = y + h + foot * 0.58;
    const title = fitted(ctx, nameOnOne(words.title), (px) => `400 ${px}px ${fonts.accent}`, { width: w - 190, height: 92, lines: 2, from: 42, leading: 1.14 });
    write(ctx, title.lines, x, base - (title.lines.length - 1) * title.leading * 0.5, title.leading);
  });
  postmark(ctx, W / 2 + cw / 2 - 130, y0 + ch / 2 + 62, 178, -11, POST_INK, { round: SITE, middle: [townOf(words.place), yearOf(words.place)] }, fonts);
};

/** The name as large as it goes, over the photo and its own colour. */
const drawPoster: StoryDesign["draw"] = (ctx, [{ picture }], words, fonts) => {
  const tones = tonesOf(picture);
  ctx.fillStyle = deep(tones, 0.34);
  ctx.fillRect(0, 0, W, H);

  // Every line of the name is as wide as the page, so each has its own size.
  const wide = W - 96;
  const most = isUpright(picture) ? 640 : 760;
  const font = (px: number) => `900 ${px}px ${fonts.tall}`;
  const { rows, sizes, lines, height } = filling(ctx, nameLines(words.title), font, wide, most);
  const foot = SAFE_TOP - 20 + height;
  // The last line stands on the photo's edge, unless the photo is as light as
  // the letters there. The photo keeps its top, where the head is.
  const edge = lightAbove(picture) ? foot + 60 : foot - sizes[sizes.length - 1] * 0.2;
  const h = isUpright(picture) ? H - edge : Math.min(W * (picture.height / picture.width) + 110, H - edge);
  fill(ctx, picture, 0, edge, W, h, 0);
  ctx.fillStyle = pale(tones, 0.93);
  ctx.textBaseline = "alphabetic";
  rows.forEach((row, i) => {
    ctx.font = font(sizes[i]);
    ctx.fillText(row, 48 - sizes[i] * 0.02, SAFE_TOP - 20 + lines[i]);
  });
  const end = ctx.createLinearGradient(0, 1300, 0, H);
  end.addColorStop(0, "rgba(0,0,0,0)");
  end.addColorStop(0.55, "rgba(0,0,0,0.5)");
  end.addColorStop(1, "rgba(0,0,0,0.65)");
  if (edge + h > SAFE_BOTTOM - 20) {
    ctx.fillStyle = end;
    ctx.fillRect(0, 1300, W, H - 1300);
  }
  ctx.fillStyle = pale(tones, 0.95);
  ctx.font = `500 34px ${fonts.sans}`;
  if (words.place) ctx.fillText(words.place, 50, SAFE_BOTTOM + 20);
  ctx.textAlign = "right";
  ctx.fillText(SITE, W - 50, SAFE_BOTTOM + 20);
  ctx.textAlign = "left";
};

/**
 * Sets a name into lines that each fill the width, in whatever grouping of its
 * words covers the most of the height there is: "WIUT Fashion" over a large
 * "Show". `lines` are the baselines, from the top of the first line's letters.
 */
function filling(
  ctx: Ctx,
  parts: string[],
  font: (px: number) => string,
  width: number,
  most: number,
): { rows: string[]; sizes: number[]; lines: number[]; height: number } {
  const words = parts.flatMap((part, p) => part.split(/\s+/).map((text, i, all) => ({ text, ends: i === all.length - 1 && p < parts.length - 1 })));
  let best = { rows: [""], sizes: [100], lines: [0], height: 0 };
  let score = -1;
  // Each bit: is there a line break after that word?
  const gaps = Math.min(Math.max(0, words.length - 1), 7);
  for (let breaks = 0; breaks < 2 ** gaps; breaks++) {
    const rows: string[] = [];
    let row: string[] = [];
    let kept = true;
    words.forEach((word, i) => {
      row.push(word.text);
      const cut = i < gaps && Boolean(breaks & (1 << i));
      if (word.ends && i < gaps && !cut) kept = false;
      if (cut || i === words.length - 1) {
        rows.push(row.join(" "));
        row = [];
      }
    });
    if (!kept) continue;
    // Letters as they are, tails included, so no line runs into the next one.
    ctx.font = font(100);
    const box = rows.map((r) => {
      const m = ctx.measureText(r);
      const px = Math.min(640, (width / m.width) * 100);
      return { px, up: (m.actualBoundingBoxAscent / 100) * px, down: (m.actualBoundingBoxDescent / 100) * px };
    });
    let height = 0;
    const lines = box.map(({ px, up, down }, i) => {
      const line = height + up;
      height = line + (i < box.length - 1 ? down + px * 0.07 : 0);
      return line;
    });
    const k = Math.min(1, most / height);
    if (height * k * k > score) {
      score = height * k * k;
      best = { rows, sizes: box.map(({ px }) => px * k), lines: lines.map((l) => l * k), height: height * k };
    }
  }
  return best;
}

/** A wink: the photo is one eye, the smile is the site's. */
const drawWink: StoryDesign["draw"] = (ctx, [{ picture }], words, fonts) => face(ctx, [picture], words, fonts);

/** Only the photo. */
const drawFull: StoryDesign["draw"] = (ctx, [{ picture }], words, fonts) => {
  if (isUpright(picture)) fill(ctx, picture, 0, 0, W, H);
  else {
    outOfFocus(ctx, picture, 0.42);
    const h = (W * picture.height) / picture.width;
    ctx.drawImage(picture, 0, 915 - h / 2, W, h);
  }
  const foot = ctx.createLinearGradient(0, 1180, 0, H);
  foot.addColorStop(0, "rgba(0,0,0,0)");
  foot.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = foot;
  ctx.fillRect(0, 1180, W, H - 1180);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "alphabetic";
  const title = fitted(ctx, nameOnOne(words.title), (px) => `400 ${px}px ${fonts.accent}`, { width: W - 112, lines: 2, from: 44, leading: 1.2 });
  write(ctx, title.lines, 56, SAFE_BOTTOM - 26 - (title.lines.length - 1) * title.leading, title.leading);
  ctx.globalAlpha = 0.85;
  ctx.font = `400 32px ${fonts.sans}`;
  ctx.fillText([words.place, SITE].filter(Boolean).join(", "), 56, SAFE_BOTTOM + 28);
  ctx.globalAlpha = 1;
};

// ---------------------------------------------------------------------------
// Several
// ---------------------------------------------------------------------------

/** The site's own mark with photos for eyes. One photo: it winks. */
function face(ctx: Ctx, eyes: Picture[], words: StoryWords, fonts: StoryFonts): void {
  ctx.fillStyle = POMEGRANATE;
  ctx.fillRect(0, 0, W, H);
  const rx = 216;
  const ry = eyes.every(isUpright) ? 324 : 232;
  const y = 650;
  [W / 2 - 242, W / 2 + 242].forEach((x, i) => {
    const eye = eyes[i];
    ctx.save();
    ctx.beginPath();
    if (eye) {
      ctx.ellipse(x, y, rx, ry, 0, 0, 7);
      ctx.clip();
      fill(ctx, eye, x - rx, y - ry, rx * 2, ry * 2);
    } else {
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 64;
      ctx.lineCap = "round";
      ctx.moveTo(x - rx + 40, y + 60);
      ctx.quadraticCurveTo(x, y - 150, x + rx - 40, y + 60);
      ctx.stroke();
    }
    ctx.restore();
  });
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 64;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(170, 1100);
  ctx.quadraticCurveTo(W / 2, 1530, W - 170, 1100);
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const title = fitted(ctx, nameOnOne(words.title), (px) => `500 ${px}px ${fonts.accent}`, { width: 880, height: 130, lines: 2, from: 56, leading: 1.16 });
  write(ctx, title.lines, W / 2, 1510 - (title.lines.length - 1) * title.leading * 0.5, title.leading);
  ctx.textAlign = "left";
  signature(ctx, 1510 + (title.lines.length - 1) * title.leading * 0.5 + 70, fonts);
}

/** Prints thrown on the table, the cover on top. */
const drawPrints: StoryDesign["draw"] = (ctx, photos, words, fonts) => {
  const [top, ...under] = photos;
  outOfFocus(ctx, top.picture, 0.55);
  const places: [x: number, y: number, turn: number][] = [
    [265, 540, -10],
    [820, 500, 8],
    [250, 1230, 7],
    [835, 1250, -9],
  ];
  under.slice(0, 4).forEach(({ picture }, i) => {
    const [w, h] = isUpright(picture) ? fit(picture, 440, 640) : fit(picture, 620, 440);
    turned(ctx, ...places[under.length === 1 ? 1 : i], () => print(ctx, picture, w, h, 20, 64));
  });
  const [w, h] = isUpright(top.picture) ? fit(top.picture, 560, 830) : fit(top.picture, 780, 560);
  turned(ctx, W / 2, 920, -2.5, () => print(ctx, top.picture, w, h, 26, 138, { text: nameOnOne(words.title), place: words.place }, fonts));
  signature(ctx, H - 180, fonts);
};

/** Do most of them stand? The rest are cropped to match. */
const standing = (photos: StoryPhoto[]): boolean => photos.filter((p) => isUpright(p.picture)).length * 2 >= photos.length;

/** The contact sheet: the frames as they were shot, the best one ringed in red. */
const drawContact: StoryDesign["draw"] = (ctx, photos, words, fonts) => {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const lead = photos[0];
  const shot = [...photos].sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
  const gap = 12;
  const base = "#1B1617";
  let ring: [x: number, y: number, rx: number, ry: number] = [0, 0, 0, 0];

  if (standing(photos)) {
    // Three strips side by side, down the page.
    const width = (W - gap * 4) / 3;
    const mm = width / 35;
    const rows = Math.min(4, Math.floor(shot.length / 3));
    const top = rows === 4 ? 46 : SAFE_TOP - 30;
    for (let col = 0; col < 3; col++) {
      const frames = Array.from({ length: rows }, (_, r) => shot[r * 3 + col]);
      const x = gap + col * (width + gap);
      ctx.drawImage(film({ width, length: (rows * 38 + 2) * mm, shift: 2 * mm, frames, words: [SITE], base }, fonts), x, top);
      const at = frames.indexOf(lead);
      if (at >= 0) ring = [x + width / 2, top + (at * 38 + 20) * mm, 16 * mm, 21 * mm];
    }
  } else {
    // Strips of two across it.
    const width = 470;
    const mm = width / 35;
    const rows = Math.min(3, Math.floor(shot.length / 2));
    for (let row = 0; row < rows; row++) {
      const frames = shot.slice(row * 2, row * 2 + 2);
      const y = 70 + row * (width + gap);
      ctx.drawImage(film({ width, length: W + 40, shift: (W - 74 * mm) / 2 + 20, frames, words: [SITE], base }, fonts, true), -20, y);
      const at = frames.indexOf(lead);
      if (at >= 0) ring = [(W - 74 * mm) / 2 + (at * 38 + 18) * mm, y + width / 2, 20.5 * mm, 15.5 * mm];
    }
  }
  pencilRing(ctx, ...ring, 15);

  ctx.fillStyle = "#F2EFEA";
  ctx.textBaseline = "alphabetic";
  const title = fitted(ctx, nameOnOne(words.title), (px) => `400 ${px}px ${fonts.accent}`, { width: W - 120, lines: 2, height: 120, from: 56, leading: 1.18 });
  write(ctx, title.lines, 60, 1640 - (title.lines.length - 1) * title.leading, title.leading);
  ctx.font = `400 32px ${fonts.sans}`;
  ctx.globalAlpha = 0.75;
  ctx.fillText([words.place, SITE].filter(Boolean).join(", "), 60, 1696);
  ctx.globalAlpha = 1;
};

/** Strips of film on the light table, and a piece of tape with the name. */
const drawStrips: StoryDesign["draw"] = (ctx, photos, words, fonts) => {
  lightTable(ctx);
  const marks = [SITE, nameOnOne(words.title)].filter(Boolean);
  const lay = (x: number, y: number, angle: number, strip: HTMLCanvasElement) =>
    turned(ctx, x, y, angle, () => shadow(ctx, 34, 12, 0.34, () => ctx.drawImage(strip, -strip.width / 2, -strip.height / 2)));
  // Round and round when there are few of them, never the same one twice running.
  const from = (start: number, count: number) => Array.from({ length: count }, (_, i) => photos[(start + i) % photos.length]);
  if (standing(photos)) {
    const width = 560;
    const mm = width / 35;
    const length = 2300;
    const half = Math.ceil(photos.length / 2);
    lay(790, H / 2, 5, film({ width, length, shift: 120 - 18 * mm, frames: from(half, 4), words: marks }, fonts));
    lay(292, H / 2, -4, film({ width, length, shift: 60 + 2 * mm, frames: from(0, 4), words: marks }, fonts));
  } else {
    const width = 610;
    const mm = width / 35;
    const length = 1500;
    const put = (y: number, angle: number, shift: number, start: number) =>
      lay(W / 2, y, angle, film({ width, length, shift: shift * mm, frames: from(start, 3), words: marks }, fonts, true));
    put(1560, 4, -6, 4);
    put(300, -3, -12, 2);
    put(925, -6, 6, 0);
  }
  tape(ctx, W / 2, 1500, -2, nameOnOne(words.title), words.place, fonts);
};

/** A torn piece of paper tape with the name on it. */
function tape(ctx: Ctx, x: number, y: number, angle: number, title: string, place: string | undefined, fonts: StoryFonts): void {
  const name = fitted(ctx, title, (px) => `500 ${px}px ${fonts.accent}`, { width: 740, height: 124, lines: 2, from: 54, leading: 1.18 });
  const second = [place, SITE].filter(Boolean).join(", ");
  ctx.font = `400 30px ${fonts.sans}`;
  const under = ctx.measureText(second).width;
  ctx.font = `500 ${name.px}px ${fonts.accent}`;
  const w = Math.max(under, ...name.lines.map((l) => ctx.measureText(l).width)) + 120;
  const words = name.lines.length * name.leading;
  const h = words + 96;
  const next = dice(11);
  turned(ctx, x, y, angle, () => {
    shadow(ctx, 22, 8, 0.35, () => {
      ctx.beginPath();
      ctx.moveTo(-w / 2, -h / 2);
      ctx.lineTo(w / 2, -h / 2);
      for (let i = 1; i <= 14; i++) ctx.lineTo(w / 2 + (i % 2 ? 9 : 0) * (0.5 + next()), -h / 2 + (h * i) / 14);
      ctx.lineTo(-w / 2, h / 2);
      for (let i = 13; i >= 1; i--) ctx.lineTo(-w / 2 - (i % 2 ? 9 : 0) * (0.5 + next()), -h / 2 + (h * i) / 14);
      ctx.closePath();
      ctx.fillStyle = "#F6EEDC";
      ctx.fill();
    });
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.font = `500 ${name.px}px ${fonts.accent}`;
    write(ctx, name.lines, 0, -h / 2 + 26 + name.px * 0.9, name.leading);
    ctx.font = `400 30px ${fonts.sans}`;
    ctx.fillText(second, 0, h / 2 - 30);
    ctx.textAlign = "left";
  });
}

/** Two strips from a photo booth, against its curtain. */
const drawBooth: StoryDesign["draw"] = (ctx, photos, words, fonts) => {
  curtain(ctx);
  const size = 352;
  const edge = 26;
  const foot = 118;
  const strip = (x: number, y: number, angle: number, four: StoryPhoto[], last: boolean) => {
    const w = size + edge * 2;
    const h = (size + 16) * 4 - 16 + edge + foot;
    turned(ctx, x, y, angle, () => {
      shadow(ctx, 44, 20, 0.5, () => {
        ctx.fillStyle = "#FBF8F3";
        rounded(ctx, -w / 2, -h / 2, w, h, 5);
        ctx.fill();
      });
      falloff(ctx, -w / 2, -h / 2, w, h, 0.08);
      four.forEach((p, i) => fill(ctx, p.picture, -size / 2, -h / 2 + edge + i * (size + 16), size, size));
      ctx.fillStyle = INK;
      ctx.textBaseline = "middle";
      const text = last ? (words.place ? `${words.place}\n${SITE}` : SITE) : nameLines(words.title).join("\n");
      const t = fitted(ctx, text, (px) => (last ? `500 ${px}px ${fonts.sans}` : `400 ${px}px ${fonts.accent}`), { width: size, height: foot - 24, lines: last ? 2 : 3, from: last ? 30 : 40, leading: 1.2 });
      write(ctx, t.lines, -size / 2, h / 2 - foot / 2 - ((t.lines.length - 1) * t.leading) / 2, t.leading);
    });
  };
  const half = photos.length >= 8 ? 4 : 0;
  strip(785, 955, 5, photos.slice(half || Math.max(0, photos.length - 4), half ? 8 : photos.length), true);
  strip(310, 855, -4, photos.slice(0, 4), false);
};

/** Folds of cloth in the site's red. */
function curtain(ctx: Ctx): void {
  ctx.fillStyle = POMEGRANATE;
  ctx.fillRect(0, 0, W, H);
  const next = dice(5);
  for (let x = -40; x < W; ) {
    const w = 90 + next() * 90;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, "rgba(40,0,10,0.62)");
    g.addColorStop(0.35, "rgba(255,160,160,0.16)");
    g.addColorStop(0.6, "rgba(120,0,30,0.06)");
    g.addColorStop(1, "rgba(40,0,10,0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w + 1, H);
    x += w;
  }
  const down = ctx.createLinearGradient(0, 0, 0, H);
  down.addColorStop(0, "rgba(0,0,0,0.35)");
  down.addColorStop(0.3, "rgba(0,0,0,0)");
  down.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = down;
  ctx.fillRect(0, 0, W, H);
}

/** Stamps still joined, one postmark over them all. */
const drawStamps: StoryDesign["draw"] = (ctx, photos, words, fonts) => {
  ctx.fillStyle = envelope(tonesOf(photos[0].picture));
  ctx.fillRect(0, 0, W, H);
  falloff(ctx, 0, 0, W, H, 0.14);
  const [cols, rows, cw, ch] = standing(photos) ? [2, 2, 438, 590] : [1, 3, 690, 470];
  const hem = 120;
  const w = cw * cols;
  const h = ch * rows + hem;
  const [canvas, c] = sheet(w + 40, h + 40);
  c.translate(w / 2 + 20, h / 2 + 20);
  c.fillStyle = "#FCFAF6";
  perforated(c, w, h, 11);
  c.fill();
  photos.slice(0, cols * rows).forEach(({ picture }, i) => {
    const x = -w / 2 + (i % cols) * cw;
    const y = -h / 2 + Math.floor(i / cols) * ch;
    fill(c, picture, x + 32, y + 32, cw - 64, ch - 64);
  });
  c.fillStyle = INK;
  c.textBaseline = "middle";
  const title = fitted(c, nameOnOne(words.title), (px) => `400 ${px}px ${fonts.accent}`, { width: w - 290, height: hem - 40, lines: 2, from: 40, leading: 1.14 });
  write(c, title.lines, -w / 2 + 34, h / 2 - hem / 2 - 4 - ((title.lines.length - 1) * title.leading) / 2, title.leading);

  c.globalCompositeOperation = "destination-out";
  const holes = (x: number, y: number, dx: number, dy: number) => {
    const n = Math.round(Math.max(dx, dy) / 32);
    for (let i = 0; i < n; i++) {
      c.beginPath();
      c.arc(x + (dx * (i + 0.5)) / n, y + (dy * (i + 0.5)) / n, 9, 0, 7);
      c.fill();
    }
  };
  for (let row = 1; row <= rows; row++) holes(-w / 2, -h / 2 + ch * row, w, 0);
  if (cols === 2) holes(0, -h / 2, 0, ch * rows);

  const y0 = 850;
  turned(ctx, W / 2, y0, -2, () => shadow(ctx, 46, 20, 0.38, () => ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2)));
  postmark(ctx, W / 2 + w / 2 - (cols === 2 ? 110 : 30), y0 + h / 2 + 50, 178, -11, POST_INK, { round: SITE, middle: [townOf(words.place), yearOf(words.place)] }, fonts);
};

/** The whole story covered in photos, one tile left for the name. */
const drawWall: StoryDesign["draw"] = (ctx, photos, words, fonts) => {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const gap = 10;
  const tones = tonesOf(photos[0].picture);
  const tile = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = deep(tones, 0.38);
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = pale(tones, 0.94);
    ctx.textBaseline = "alphabetic";
    const name = fitted(ctx, nameLines(words.title).join("\n"), (px) => `500 ${px}px ${fonts.accent}`, { width: w - 76, height: h - 180, lines: 4, from: 76, leading: 1.16 });
    write(ctx, name.lines, x + 38, y + 38 + name.px * 0.86, name.leading);
    ctx.font = `400 30px ${fonts.sans}`;
    ctx.fillText(SITE, x + 38, y + h - 40);
    if (words.place) ctx.fillText(words.place, x + 38, y + h - 84);
  };
  const put = (i: number, x: number, y: number, w: number, h: number) => {
    if (photos[i]) fill(ctx, photos[i].picture, x, y, w, h);
  };
  const left = 590;
  const right = W - left - gap;
  const x = left + gap;
  if (!standing(photos)) {
    put(0, 0, 0, W, 700);
    tile(0, 700 + gap, 480, 480);
    put(1, 480 + gap, 700 + gap, W - 480 - gap, 480);
    put(2, 0, 1180 + gap * 2, W, H - 1180 - gap * 2);
    return;
  }
  put(0, 0, 0, left, 760);
  if (photos.length >= 5) {
    put(2, 0, 760 + gap, left, 560);
    put(4, 0, 1320 + gap * 2, left, H - 1320 - gap * 2);
  } else put(2, 0, 760 + gap, left, H - 760 - gap);
  put(1, x, 0, right, 640);
  tile(x, 640 + gap, right, 470);
  put(3, x, 1110 + gap * 2, right, H - 1110 - gap * 2);
};

const drawSmile: StoryDesign["draw"] = (ctx, photos, words, fonts) => face(ctx, photos.map((p) => p.picture), words, fonts);

/** In the order they are offered. */
export const DESIGNS: StoryDesign[] = [
  { id: "print", of: "one", photos: [1, 1], sharp: 1080, draw: drawPrint },
  { id: "film", of: "one", photos: [1, 1], sharp: 1080, draw: drawFilm },
  { id: "cover", of: "one", photos: [1, 1], sharp: 1440, draw: drawCover },
  { id: "poster", of: "one", photos: [1, 1], sharp: 1080, draw: drawPoster },
  { id: "stamp", of: "one", photos: [1, 1], sharp: 1080, draw: drawStamp },
  { id: "wink", of: "one", photos: [1, 1], sharp: 720, draw: drawWink },
  { id: "full", of: "one", photos: [1, 1], sharp: 1440, draw: drawFull },

  { id: "prints", of: "many", photos: [2, 5], sharp: 720, draw: drawPrints },
  { id: "strips", of: "many", photos: [6, 8], sharp: 720, draw: drawStrips },
  { id: "cover", of: "many", photos: [1, 1], sharp: 1440, draw: drawCover },
  { id: "booth", of: "many", photos: [4, 8], sharp: 480, draw: drawBooth },
  { id: "stamps", of: "many", photos: [4, 4], sharp: 480, draw: drawStamps },
  { id: "smile", of: "many", photos: [2, 2], sharp: 720, draw: drawSmile },
  { id: "contact", of: "many", photos: [6, 12], sharp: 480, draw: drawContact },
  { id: "wall", of: "many", photos: [4, 5], sharp: 720, draw: drawWall },
];
