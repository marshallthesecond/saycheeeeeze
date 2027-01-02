// What the story designs (designs.ts) are drawn with. Browser only.

/** An Instagram story, and its edges: Instagram's own buttons lie over the rest. */
export const W = 1080;
export const H = 1920;
export const SAFE_TOP = 250;
export const SAFE_BOTTOM = 1600;

export type Ctx = CanvasRenderingContext2D;
export type Picture = ImageBitmap | HTMLCanvasElement;

export interface StoryFonts {
  /** The site's body font. */
  sans: string;
  /** The font of the names on postcards. */
  accent: string;
  /** Narrow and tall, for a magazine's name and a poster. */
  tall: string;
}

export const PAPER = "#F5ECE1";
export const INK = "#2B1E1F";
export const POMEGRANATE = "#B8334A";
/** The marks a film factory prints along the edge. */
export const AMBER = "#EFA43A";

// Safari on an iPhone stops giving out canvases when the ones it gave hold too
// much, and is in no hurry to take them back: freeSheets() empties them.
const out: HTMLCanvasElement[] = [];

export function sheet(w = W, h = H): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement("canvas");
  out.push(canvas);
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  return [canvas, ctx];
}

export function freeSheets(): void {
  for (const canvas of out.splice(0)) canvas.width = canvas.height = 0;
}

/** Tall enough to stand in a story. A square counts as lying: it is shown whole. */
export const isUpright = (p: { width: number; height: number }): boolean => p.height >= p.width * 1.15;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Draws around a point, turned. `draw` has that point at 0, 0. */
export function turned(ctx: Ctx, x: number, y: number, degrees: number, draw: () => void): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad(degrees));
  draw();
  ctx.restore();
}

export function shadow(ctx: Ctx, blur: number, down: number, strength: number, draw: () => void): void {
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${strength})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = down;
  draw();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

/**
 * Fills the box with the photo. What doesn't fit is cut: evenly at the sides,
 * and more from the bottom than from the top, where the faces are. `above` is
 * how much of it comes off the top.
 */
export function fill(ctx: Ctx, p: Picture, x: number, y: number, w: number, h: number, above = 0.32): void {
  const k = Math.max(w / p.width, h / p.height);
  const sw = w / k;
  const sh = h / k;
  ctx.drawImage(p, (p.width - sw) / 2, (p.height - sh) * above, sw, sh, x, y, w, h);
}

/**
 * The photo's size when it is as large as the box lets it be. Never narrower or
 * flatter than two to one: a panorama is cropped to that, or its print would be
 * a ribbon with no room for a name.
 */
export function fit(p: Picture, w: number, h: number): [number, number] {
  const shape = Math.min(2, Math.max(0.5, p.width / p.height));
  const wide = Math.min(w, h * shape);
  return [Math.round(wide), Math.round(wide / shape)];
}

/**
 * The photo out of focus, over the whole story. Drawn a few pixels wide and
 * stretched, twice, so the steps between pixels melt: Safari has no blur.
 */
export function outOfFocus(ctx: Ctx, p: Picture, darker: number): void {
  const [small, s] = sheet(18, 32);
  fill(s, p, 0, 0, 18, 32);
  const [middle, m] = sheet(135, 240);
  m.drawImage(small, 0, 0, 135, 240);
  ctx.drawImage(middle, 0, 0, W, H);
  ctx.fillStyle = `rgba(0,0,0,${darker})`;
  ctx.fillRect(0, 0, W, H);
}

/**
 * Fills everything under `top` with the photo and carries what is at its upper
 * edge on above it, out of focus, so that the head is well below the top of the
 * picture and nothing looks added.
 */
export function carriedUp(ctx: Ctx, p: Picture, top: number): void {
  fill(ctx, p, 0, top, W, H - top, 0);
  const seam = 130;
  // The photo's own upper edge, upside down, so that it meets itself.
  const k = Math.max(W / p.width, (H - top) / p.height);
  const [small, s] = sheet(14, 6);
  s.translate(0, 6);
  s.scale(1, -1);
  s.drawImage(p, (p.width - W / k) / 2, 0, W / k, Math.min(p.height, (top + seam) / k) * 0.5, 0, 0, 14, 6);
  const [middle, m] = sheet(108, 48);
  m.drawImage(small, 0, 0, 108, 48);
  const [band, b] = sheet(W, top + seam);
  b.drawImage(middle, 0, 0, W, top + seam);
  const fade = b.createLinearGradient(0, top, 0, top + seam);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  b.globalCompositeOperation = "destination-in";
  b.fillStyle = fade;
  b.fillRect(0, 0, W, top + seam);
  ctx.drawImage(band, 0, 0);
}

// ---------------------------------------------------------------------------
// Colours taken from the photo
// ---------------------------------------------------------------------------

/** A colour as the eye has it: how light, how strong, which hue (degrees). */
type Lch = [l: number, c: number, h: number];

function toLch(r8: number, g8: number, b8: number): Lch {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [lin(r8 / 255), lin(g8 / 255), lin(b8 / 255)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

/** The same colour for the canvas, a little weaker where the screen can't show it. */
export function colour(l: number, c: number, h: number): string {
  for (let strength = c; ; strength *= 0.92) {
    const a = strength * Math.cos(rad(h));
    const b = strength * Math.sin(rad(h));
    const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
      -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
      -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
    ];
    if (strength < 0.004 || rgb.every((v) => v > -0.002 && v < 1.002)) {
      const out = rgb.map((v) => {
        const u = Math.min(1, Math.max(0, v));
        return Math.round(255 * (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055));
      });
      return `rgb(${out.join(",")})`;
    }
  }
}

export interface Tones {
  hue: number;
  /** 0: the photo is black and white, or as good as. */
  strength: number;
}

/**
 * The colour a photo is remembered by. Skin is in nearly every one, so it
 * counts for little: what is asked is what the person is wearing or standing in.
 */
export function tonesOf(p: Picture): Tones {
  const [, ctx] = sheet(40, 40);
  ctx.drawImage(p, 0, 0, 40, 40);
  const { data } = ctx.getImageData(0, 0, 40, 40);
  const bins = Array.from({ length: 18 }, () => ({ weight: 0, x: 0, y: 0, c: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const [l, c, h] = toLch(data[i], data[i + 1], data[i + 2]);
    if (c < 0.025 || l < 0.12 || l > 0.97) continue;
    const skin = h > 25 && h < 80 && l > 0.35 && c < 0.13;
    const weight = c * (skin ? 0.18 : 1);
    // Half to the next one over as well: a colour on the line between two is one colour.
    for (const [bin, share] of [[Math.floor(h / 20) % 18, 1], [Math.floor((h + 10) / 20) % 18, 0.5]] as const) {
      const into = bins[bin];
      into.weight += weight * share;
      into.x += Math.cos(rad(h)) * weight * share;
      into.y += Math.sin(rad(h)) * weight * share;
      into.c += c * weight * share;
    }
  }
  const best = bins.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.weight < 1.2) return { hue: 20, strength: 0 };
  return { hue: ((Math.atan2(best.y, best.x) * 180) / Math.PI + 360) % 360, strength: Math.min(1, best.c / best.weight / 0.13) };
}

/** Is the photo's top too light for pale letters to stand on? */
export function lightAbove(p: Picture): boolean {
  const [, ctx] = sheet(16, 4);
  ctx.drawImage(p, 0, 0, p.width, p.height * 0.1, 0, 0, 16, 4);
  const { data } = ctx.getImageData(0, 0, 16, 4);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += toLch(data[i], data[i + 1], data[i + 2])[0];
  return sum / (data.length / 4) > 0.6;
}

/** A field of that colour, deep enough for white letters. */
export const deep = (t: Tones, l = 0.33): string => colour(l, 0.02 + 0.095 * t.strength, t.hue);
/** An envelope of that colour: light enough for a postmark to show. */
export const envelope = (t: Tones): string => colour(0.66, 0.025 + 0.075 * t.strength, t.hue);
/** And the same one pale, for letters on it. */
export const pale = (t: Tones, l = 0.92): string => colour(l, 0.012 + 0.05 * t.strength, t.hue);

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** "Aziza | Graduation" is two lines wherever there is room for two. */
export const nameLines = (title: string): string[] =>
  title.split("|").map((s) => s.trim()).filter(Boolean);

/** The name on one line, as it would be said. */
export const nameOnOne = (title: string): string => nameLines(title).join(", ");

function wrapped(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const part of text.split("\n")) {
    let line = "";
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (!line || ctx.measureText(next).width <= width) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** As large as the width, the height and the number of lines allow. Never cut short. */
export function fitted(
  ctx: Ctx,
  text: string,
  font: (px: number) => string,
  { width, height = Infinity, lines, from, leading = 1.1 }: { width: number; height?: number; lines: number; from: number; leading?: number },
): { px: number; lines: string[]; leading: number } {
  for (let px = from; ; px *= 0.95) {
    ctx.font = font(px);
    const out = wrapped(ctx, text, width);
    const fits = out.length <= lines && out.length * px * leading <= height && out.every((l) => ctx.measureText(l).width <= width);
    if (fits || px < 9) return { px, lines: out, leading: px * leading };
  }
}

/** Lines one under another, the first one's baseline at y. */
export function write(ctx: Ctx, lines: string[], x: number, y: number, leading: number): void {
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * leading));
}

/** Words round a circle, from the middle of its top (or along its bottom, upright). */
export function round(ctx: Ctx, text: string, r: number, along: "top" | "bottom"): void {
  const letters = [...text];
  const widths = letters.map((l) => ctx.measureText(l).width);
  const whole = widths.reduce((a, b) => a + b, 0) / r;
  ctx.save();
  ctx.textAlign = "center";
  let at = -whole / 2;
  letters.forEach((letter, i) => {
    const half = widths[i] / r / 2;
    at += half;
    ctx.save();
    ctx.rotate(along === "top" ? at : -at);
    ctx.fillText(letter, 0, along === "top" ? -r : r);
    ctx.restore();
    at += half;
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Things a photographer has on the table
// ---------------------------------------------------------------------------

export function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A stamp's outline, its middle at 0, 0: half-circles bitten out along every edge. */
export function perforated(ctx: Ctx, w: number, h: number, r: number): void {
  const across = Math.round(w / (r * 3.1));
  const down = Math.round(h / (r * 3.1));
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  const edge = (x: number, y: number, dx: number, dy: number, n: number, angle: number) => {
    for (let i = 0; i < n; i++) ctx.arc(x + (dx * (i + 0.5)) / n, y + (dy * (i + 0.5)) / n, r, angle, angle + Math.PI, true);
    ctx.lineTo(x + dx, y + dy);
  };
  edge(-w / 2, -h / 2, w, 0, across, Math.PI);
  edge(w / 2, -h / 2, 0, h, down, -Math.PI / 2);
  edge(w / 2, h / 2, -w, 0, across, 0);
  edge(-w / 2, h / 2, 0, -h, down, Math.PI / 2);
  ctx.closePath();
}

/** Always the same scatter: a story drawn twice is the same picture. */
export function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** The ink didn't take everywhere. */
function worn(ctx: Ctx, w: number, h: number, specks: number, seed: number): void {
  const next = dice(seed);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < specks; i++) {
    ctx.globalAlpha = 0.25 + next() * 0.6;
    ctx.beginPath();
    ctx.arc(next() * w, next() * h, 0.6 + next() * next() * 3.4, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

/** A postmark with its waves: the place and the year, in ink. Its ring's middle at x, y. */
export function postmark(ctx: Ctx, x: number, y: number, r: number, degrees: number, ink: string, words: { round: string; middle: string[] }, fonts: StoryFonts): void {
  const w = r * 5.4;
  const h = r * 2.3;
  const [canvas, c] = sheet(w, h);
  c.translate(w - r * 1.15, h / 2);
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineWidth = r * 0.045;
  for (const ring of [1, 0.66]) {
    c.beginPath();
    c.arc(0, 0, r * ring, 0, 7);
    c.stroke();
  }
  // The words round the ring, as large as the ring holds.
  let px = r * 0.25;
  c.font = `600 ${px}px ${fonts.sans}`;
  const room = Math.PI * 1.9 * r * 0.76;
  const wide = c.measureText(words.round).width;
  if (wide > room) px *= room / wide;
  c.font = `600 ${px}px ${fonts.sans}`;
  round(c, words.round, r * 0.83 - px * 0.34, "top");
  c.textAlign = "center";
  c.textBaseline = "middle";
  const lines = words.middle.filter(Boolean);
  if (!lines.length) {
    // No place, no year: the site's smile.
    c.save();
    c.lineCap = "round";
    c.lineWidth = r * 0.1;
    c.beginPath();
    c.moveTo(-r * 0.3, -r * 0.06);
    c.quadraticCurveTo(0, r * 0.34, r * 0.3, -r * 0.06);
    c.stroke();
    c.restore();
  }
  const each = fitted(c, lines.join("\n"), (s) => `600 ${s}px ${fonts.sans}`, { width: r * 1.1, height: r * 0.95, lines: lines.length, from: r * 0.42 });
  c.font = `600 ${each.px}px ${fonts.sans}`;
  write(c, each.lines, 0, -((each.lines.length - 1) * each.leading) / 2, each.leading);
  // The waves that run off to the left.
  c.lineWidth = r * 0.05;
  for (let i = -2; i <= 2; i++) {
    c.beginPath();
    for (let s = 0; s <= 60; s++) {
      const px2 = -r * 1.08 - (s / 60) * r * 3;
      const py = i * r * 0.3 + Math.sin((s / 60) * Math.PI * 6) * r * 0.075;
      if (s === 0) c.moveTo(px2, py);
      else c.lineTo(px2, py);
    }
    c.stroke();
  }
  worn(c, w, h, Math.round(r * 9), 7);
  turned(ctx, x, y, degrees, () => ctx.drawImage(canvas, -(w - r * 1.15), -h / 2));
}

export interface Frame {
  picture: Picture;
  /** The number printed under it: its place in the album. */
  n?: number;
  dim?: number;
}

export interface Strip {
  /** Across the film, 35 mm of it. */
  width: number;
  /** How much of it is seen. */
  length: number;
  /** How far the first frame is from its start. */
  shift: number;
  frames: Frame[];
  /** Printed along the edge at every frame, as many of them as fit beside it. */
  words: string[];
  /** The film itself: lighter on a black sheet, or its edge can't be seen. */
  base?: string;
}

/**
 * A strip of 35 mm film. The sizes are the real ones: frames of 36 by 24 every
 * 38, holes every 4.75. Upright frames stand on a strip that runs down the
 * page; `across` is the same strip lying on its side, for landscape ones.
 */
export function film(strip: Strip, fonts: StoryFonts, across = false): HTMLCanvasElement {
  if (!across) return runningDown(strip, fonts, false);
  const down = runningDown({ ...strip, frames: strip.frames.map((f) => ({ ...f, picture: onItsSide(f.picture) })) }, fonts, true);
  const [canvas, c] = sheet(strip.length, strip.width);
  c.translate(0, canvas.height);
  c.rotate(-Math.PI / 2);
  c.drawImage(down, 0, 0);
  return canvas;
}

function onItsSide(p: Picture): HTMLCanvasElement {
  // No larger than it will be seen.
  const k = Math.min(1, 1200 / p.width);
  const [canvas, c] = sheet(p.height * k, p.width * k);
  c.translate(canvas.width, 0);
  c.rotate(Math.PI / 2);
  c.drawImage(p, 0, 0, canvas.height, canvas.width);
  return canvas;
}

function runningDown({ width, length, shift, frames, words, base = "#0C0A0A" }: Strip, fonts: StoryFonts, across: boolean): HTMLCanvasElement {
  const mm = width / 35;
  const [canvas, c] = sheet(width, length);
  c.fillStyle = base;
  c.fillRect(0, 0, width, length);
  const margin = 5.5 * mm;
  const step = 38 * mm;

  frames.forEach((f, i) => {
    const y = shift + i * step;
    if (y > length || y + 36 * mm < 0) return;
    c.save();
    rounded(c, margin, y, 24 * mm, 36 * mm, 0.5 * mm);
    c.clip();
    fill(c, f.picture, margin, y, 24 * mm, 36 * mm, across ? 0.5 : undefined);
    if (f.dim) {
      c.fillStyle = `rgba(0,0,0,${f.dim})`;
      c.fillRect(margin, y, 24 * mm, 36 * mm);
    }
    c.restore();
  });

  // The factory's marks along both edges, outside the holes.
  c.fillStyle = AMBER;
  c.textBaseline = "middle";
  const px = 1.55 * mm;
  c.font = `600 ${px}px ${fonts.sans}`;
  let edge = "";
  for (const word of words) {
    const next = edge ? `${edge}   ${word}` : word;
    if (edge && c.measureText(next).width > 36 * mm) break;
    edge = next;
  }
  const along = (x: number, y: number, text: string, angle: number, weight = 600) => {
    c.font = `${weight} ${px}px ${fonts.sans}`;
    turned(c, x, y, angle, () => c.fillText(text, 0, 0));
  };
  frames.forEach((f, i) => {
    const y = shift + i * step;
    const n = f.n ?? i + 1;
    along(width - 0.98 * mm, y + 1 * mm, edge, 90);
    // Upright whichever way the strip lies.
    along(0.98 * mm, y + 10 * mm, String(n), across ? 90 : -90);
    along(0.98 * mm, y + 29 * mm, `${n}A`, across ? 90 : -90);
    const tip = y + (across ? 8.8 : 11.2) * mm;
    const back = y + (across ? 7.4 : 12.6) * mm;
    c.beginPath();
    c.moveTo(0.4 * mm, back);
    c.lineTo(1.6 * mm, back);
    c.lineTo(1 * mm, tip);
    c.fill();
  });

  c.globalCompositeOperation = "destination-out";
  const first = ((shift % (4.75 * mm)) + 4.75 * mm) % (4.75 * mm);
  for (let y = first - 4.75 * mm; y < length; y += 4.75 * mm) {
    for (const x of [2.01 * mm, width - 4.81 * mm]) {
      rounded(c, x, y + 0.4 * mm, 2.8 * mm, 1.98 * mm, 0.5 * mm);
      c.fill();
    }
  }
  return canvas;
}

/** A turn and a bit of red wax pencil round a frame, as an editor marks the one to print. */
export function pencilRing(ctx: Ctx, x: number, y: number, rx: number, ry: number, thick: number, seed = 3): void {
  const next = dice(seed);
  ctx.save();
  ctx.strokeStyle = "#E5392B";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let pass = 0; pass < 5; pass++) {
    ctx.globalAlpha = pass === 0 ? 0.9 : 0.4;
    ctx.lineWidth = pass === 0 ? thick : thick * (0.25 + next() * 0.3);
    const off = pass === 0 ? 0 : (next() - 0.5) * thick * 0.9;
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      const a = -2.2 + t * Math.PI * 2.32;
      // The hand drifts outwards, and isn't quite round.
      const grow = 0.965 + t * 0.085 + Math.sin(a * 2.3 + 0.6) * 0.014;
      const px = x + Math.cos(a) * (rx * grow + off);
      const py = y + Math.sin(a) * (ry * grow + off);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Light falling across paper, so it isn't a flat colour. */
export function falloff(ctx: Ctx, x: number, y: number, w: number, h: number, strength: number): void {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, `rgba(255,255,255,${strength})`);
  g.addColorStop(0.5, "rgba(255,255,255,0)");
  g.addColorStop(1, `rgba(0,0,0,${strength * 0.8})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}
