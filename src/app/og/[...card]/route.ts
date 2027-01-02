// Draws the picture a shared link shows: /og/home.jpg, /og/album/sara.jpg.
// Which photos it is made of is decided in lib/og-card.ts.
//
// Kept by the CDN for a month: the address changes when the photos do (?v=).
// An address with an old code goes to the new one, so nobody can make the
// server draw the same card again and again by changing the end of it.
//
// Under 300 KB, a JPEG: WhatsApp shows nothing for a heavier one.

import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { OG_HEIGHT as H, OG_WIDTH as W, cardCode, ogCard, type OgCard } from "@/src/lib/og-card";

export const runtime = "nodejs";

const GAP = 6;

async function load(src: string): Promise<Buffer> {
  const res = await fetch(src, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} for a photo`);
  return Buffer.from(await res.arrayBuffer());
}

/** Cropped to fill w × h around the photo's subject, or its most telling part. */
async function fill(file: Buffer, w: number, h: number, focus?: { x: number; y: number }): Promise<Buffer> {
  const image = sharp(file).rotate();
  if (!focus) return image.resize(w, h, { fit: "cover", position: sharp.strategy.attention }).toBuffer();
  const meta = await sharp(file).metadata();
  const k = Math.max(w / (meta.width || w), h / (meta.height || h));
  const rw = Math.max(w, Math.round((meta.width || w) * k));
  const rh = Math.max(h, Math.round((meta.height || h) * k));
  return image
    .resize(rw, rh, { fit: "fill" })
    .extract({ left: Math.round((rw - w) * (focus.x / 100)), top: Math.round((rh - h) * (focus.y / 100)), width: w, height: h })
    .toBuffer();
}

async function draw(card: OgCard): Promise<Buffer> {
  const files = await Promise.all(card.photos.map((p) => load(p.src)));
  const canvas = sharp({ create: { width: W, height: H, channels: 3, background: "#000" } });

  if (card.whole) {
    const [ground, photo] = await Promise.all([
      sharp(files[0]).rotate().resize(W, H, { fit: "cover" }).blur(36).modulate({ brightness: 0.45 }).toBuffer(),
      sharp(files[0]).rotate().resize(W, H, { fit: "inside" }).toBuffer(),
    ]);
    return canvas.composite([{ input: ground }, { input: photo, gravity: "centre" }]).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  }

  const n = files.length;
  const w = Math.floor((W - GAP * (n - 1)) / n);
  const parts = await Promise.all(files.map((f, i) => fill(f, i === n - 1 ? W - (w + GAP) * (n - 1) : w, H, card.photos[i].focus)));
  return canvas
    .composite(parts.map((input, i) => ({ input, left: i * (w + GAP), top: 0 })))
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ card: string[] }> }) {
  const path = (await params).card.join("/");
  if (!path.endsWith(".jpg")) return new Response(null, { status: 404 });
  const found = await ogCard(path.slice(0, -4)).catch(() => null);
  if (!found) return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=300" } });

  const code = cardCode(found);
  const asked = request.nextUrl.searchParams.get("v");
  if (asked !== code) {
    const to = new URL(request.nextUrl);
    to.search = `?v=${code}`;
    return NextResponse.redirect(to, { status: 307, headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } });
  }

  try {
    const body = await draw(found);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(body.length),
        "Cache-Control": "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400",
      },
    });
  } catch (e) {
    // One photo is a better answer than none.
    console.error(`[og] ${path}: ${e instanceof Error ? e.message : String(e)}`);
    return NextResponse.redirect(found.plain, { status: 302, headers: { "Cache-Control": "no-store" } });
  }
}
