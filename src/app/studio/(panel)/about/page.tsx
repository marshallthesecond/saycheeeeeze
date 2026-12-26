// About me: what the About page shows. For now, the profile pictures
// (Marshall, 2026-12-20): which photos take turns in the portrait, in what
// order, and where each is cropped; and an album to upload new ones into.

import type { Metadata } from "next";
import ProfilePicturesEditor from "@/src/components/studio/about/ProfilePicturesEditor";
import UploadPanel from "@/src/components/studio/UploadPanel";
import { pfps } from "@/src/lib/pfps";
import { ABOUT_ALBUM_SLUG, PROFILE_PICTURES_MAX, studioGalleryPath } from "@/src/lib/studio/config";
import { getStudioGallery } from "@/src/lib/studio/gallery";
import { getStudioDictionary, translator } from "@/src/lib/studio/i18n";
import { getStudioLocale } from "@/src/lib/studio/locale";
import { ProfileNotSetUp, albumPhotos, listProfileItems, type ProfileItem } from "@/src/lib/studio/profile";
import { requireStudio } from "@/src/lib/studio/session";
import { getWorkerStatus, unfinishedUploads } from "@/src/lib/studio/uploads";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getStudioDictionary(await getStudioLocale()));
  return { title: t("about.title") };
}

export default async function StudioAboutPage() {
  const session = await requireStudio();
  const t = translator(await getStudioDictionary(await getStudioLocale()));

  let items: ProfileItem[];
  try {
    items = await listProfileItems(session);
  } catch (e) {
    if (!(e instanceof ProfileNotSetUp)) throw e;
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold leading-tight">{t("about.title")}</h1>
        <p className="mt-4 max-w-prose rounded-lg border border-border bg-card px-4 py-3 text-sm">{t("about.notSetUp")}</p>
      </div>
    );
  }

  // The upload album, found by its address. Something else at that address
  // (a client gallery) blocks making it.
  const found = await getStudioGallery(ABOUT_ALBUM_SLUG);
  const album = found?.kind === "album" ? found : null;
  const [photos, pending, worker] = album
    ? await Promise.all([
        albumPhotos(session, album.id),
        unfinishedUploads(session, album.id).catch(() => []),
        getWorkerStatus().catch(() => null),
      ])
    : [[], [], null];

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold leading-tight">{t("about.title")}</h1>
      <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{t("about.blurb")}</p>
      <ProfilePicturesEditor
        initial={items}
        builtIn={pfps}
        max={PROFILE_PICTURES_MAX}
        album={album ? { id: album.id, href: studioGalleryPath(album.slug), published: album.isPublished } : null}
        albumPhotos={photos}
        albumBlocked={Boolean(found && !album)}
        upload={
          album ? (
            <UploadPanel
              key={album.id}
              galleryId={album.id}
              canUpload={Boolean(album.folder)}
              hasPhotos={album.photoCount > 0}
              pending={pending}
              worker={worker ? { online: worker.online, name: worker.name } : null}
              workerHelp={false}
            />
          ) : null
        }
      />
    </div>
  );
}
