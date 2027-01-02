import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAlbumBySlug, getAllAlbumSlugs, getAlbumPhotos } from '@/src/lib/albums';
import { defaultLocale, isLocale, type Locale } from '@/src/lib/i18n/config';
import { ogImages } from '@/src/lib/og-card';
import { SITE_URL, albumDescription, alternatesFor, ogLocale } from '@/src/lib/seo';
import AlbumView from './AlbumView';

export async function generateStaticParams() {
  return (await getAllAlbumSlugs()).map((slug) => ({ slug }));
}

// Per-album metadata, so a shared link shows that album's photos and title
// rather than the generic site card.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale: Locale = isLocale(raw) ? raw : defaultLocale;
  const album = await getAlbumBySlug(slug);
  if (!album) return { title: 'Album not found' };

  // Written in the Studio, in whichever language it was written; else one line
  // in the reader's own. (It was English everywhere, and with no place set it
  // read "photographed in , 2026".)
  const description = album.description || albumDescription(locale, album.photos.length, album.location, album.year);

  // The cover and two more, drawn by /og: never the original, which for these
  // albums is a PNG of up to 71 MB that no app waits for.
  const images = await ogImages(`album/${album.slug}`, album.title);

  return {
    title: album.title,
    description,
    alternates: alternatesFor(locale, `/albums/${album.slug}`),
    openGraph: {
      title: `${album.title} · saycheeeeeze`,
      description,
      type: 'article',
      url: `${SITE_URL}/${locale}/albums/${album.slug}`,
      siteName: 'saycheeeeeze',
      locale: ogLocale(locale),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: `${album.title} · saycheeeeeze`,
      description,
      ...(images ? { images: images.map((i) => i.url) } : {}),
    },
  };
}

export default async function AlbumPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const album = await getAlbumBySlug(slug);
  if (!album) notFound();

  // Live list from the album's Bunny folder if it has one, else the hardcoded
  // `photos` array.
  const photos = await getAlbumPhotos(album);

  // Comments (2026-12-28): loaded by the page in the browser, so this page
  // stays built once and cached.
  return <AlbumView album={{ ...album, photos }} comments />;
}