// One client gallery: locked (the passkey screen), expired (a note and
// contact details), or open — and open is AlbumView, unchanged. A client
// gallery is an album with a door in front of it, so reusing AlbumView rather
// than copying it means the two can't drift.
//
// force-dynamic because the signed URLs carry a deadline. Caching this route
// would hand the next visitor expired tokens — and hand them to someone who
// never entered the code.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { getAlbumMadeFromClientGallery, getClientGallery, getGalleryContent } from "@/src/lib/client-galleries";
import { galleryAccess } from "@/src/lib/gallery-access";
import { getClientReview } from "@/src/lib/feedback";
import ClientGalleryView from "./ClientGalleryView";
import GalleryGate from "./GalleryGate";

export const dynamic = "force-dynamic";

/** Module scope: reading the clock during render trips the React Compiler
 *  lint rule, harmless as it is on a force-dynamic route. */
function hasExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

/** Never indexed, not even for a public client gallery — "public" means "no
 *  code required", not "put the client's photos in Google Images". */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const gallery = await getClientGallery(slug);

  return {
    title: gallery?.title ?? "Gallery",
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false, noimageindex: true },
    },
  };
}

export default async function ClientGalleryPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;

  const gallery = await getClientGallery(slug);
  if (!gallery) {
    // Made public in the Studio: the link the client has opens the album.
    const album = await getAlbumMadeFromClientGallery(slug);
    if (album) redirect(`/${locale}/albums/${encodeURIComponent(album)}`);
    notFound();
  }

  if (hasExpired(gallery.expiresAt)) {
    return <GalleryGate slug={gallery.slug} title={gallery.title} state="expired" />;
  }

  // Its code, or an account it is saved to (2026-12-29).
  const access = gallery.visibility === "private" ? await galleryAccess(gallery) : null;
  if (gallery.visibility === "private") {
    if (!access) {
      // Note what is not passed down: no photo list, no cover, no description.
      // The locked page must not contain the thing it is locking.
      return (
        <GalleryGate
          slug={gallery.slug}
          title={gallery.title}
          state="locked"
          photoCount={gallery.photoCount}
          dateLabel={gallery.dateLabel}
        />
      );
    }
  }

  // A private gallery's client can leave a review under the photos
  // (2026-12-28). A public one has no passkey, so no way to know who writes.
  const reviewable = gallery.visibility === "private";
  const [{ photos, cover, coverLadder, coverThumbhash, signedUntil, sets }, review] = await Promise.all([
    getGalleryContent(gallery),
    reviewable ? getClientReview(gallery.id) : Promise.resolve(null),
  ]);

  return (
    <ClientGalleryView
      slug={gallery.slug}
      signedUntil={signedUntil}
      clientNote={gallery.clientNote}
      downloadTiers={gallery.downloadTiers}
      downloadEnabled={gallery.downloadEnabled}
      reviewable={reviewable}
      review={review}
      // Open by its code alone: the page offers to save it to an account.
      saveable={access === "code"}
      album={{
        slug: gallery.slug,
        title: gallery.title,
        date: gallery.dateLabel,
        location: gallery.location,
        year: gallery.year,
        description: gallery.description,
        cover: cover ?? "",
        coverLadder,
        coverThumbhash,
        color: gallery.accentColor,
        photographerHandle: gallery.photographerHandle,
        photos,
        photoCount: photos.length,
        sets,
      }}
    />
  );
}