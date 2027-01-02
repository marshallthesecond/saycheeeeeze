// One photo's own link, /ru/albums/sara/3f9a1c2e: what Share sends for a photo
// (2027-01-02). Telegram reads the photo and the album's name from it, and a
// person is taken straight to the photo, open in its album.
//
// The last part is the first eight characters of the photo's id, so the link
// keeps working when photos are added, hidden or moved around it. Not in the
// sitemap and not indexed: the album is the page, this is a way in.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { groupBySet, setParam } from "@/src/lib/gallery-sets";
import { defaultLocale, isLocale, type Locale } from "@/src/lib/i18n/config";
import { ogImages, photoInAlbum } from "@/src/lib/og-card";
import { SITE_URL, albumDescription, ogLocale } from "@/src/lib/seo";
import OpenPhoto from "./OpenPhoto";

/** None made ahead: each is made the first time its link is opened, then kept. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ locale: string; slug: string; photo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, slug, photo } = await params;
  const locale: Locale = isLocale(raw) ? raw : defaultLocale;
  const found = await photoInAlbum(slug, photo);
  if (!found) return { robots: { index: false, follow: true } };

  const { album } = found;
  const title = `${album.title} · saycheeeeeze`;
  const description = found.photo.alt || album.description || albumDescription(locale, album.photos.length, album.location, album.year);
  const images = await ogImages(`photo/${album.slug}/${photo}`, album.title);
  return {
    title: album.title,
    description,
    alternates: { canonical: `${SITE_URL}/${locale}/albums/${album.slug}` },
    robots: { index: false, follow: true },
    openGraph: {
      title,
      description,
      type: "article",
      url: `${SITE_URL}/${locale}/albums/${album.slug}/${photo}`,
      siteName: "saycheeeeeze",
      locale: ogLocale(locale),
      ...(images ? { images } : {}),
    },
    twitter: { card: "summary_large_image", title, description, ...(images ? { images: images.map((i) => i.url) } : {}) },
  };
}

export default async function SharedPhotoPage({ params }: Props) {
  const { locale, slug, photo } = await params;
  const found = await photoInAlbum(slug, photo);
  // Taken off the site since: its album is the next best thing.
  if (!found) redirect(`/${locale}/albums/${encodeURIComponent(slug)}`);

  const { album } = found;
  const { sets, photosOf } = groupBySet(album.sets, album.photos);
  const at = sets.length ? sets.findIndex((s) => photosOf(s.id).some((p) => p.id === found.photo.id)) : -1;
  const list = at >= 0 ? photosOf(sets[at].id) : album.photos;
  const query = new URLSearchParams();
  if (at >= 0) query.set("set", setParam(at));
  query.set("p", String(list.findIndex((p) => p.id === found.photo.id) + 1));

  return (
    <OpenPhoto
      to={`/${locale}/albums/${album.slug}?${query}`}
      title={album.title}
      photo={{ ladder: found.photo.ladder, src: found.photo.src, thumbhash: found.photo.thumbhash }}
    />
  );
}
