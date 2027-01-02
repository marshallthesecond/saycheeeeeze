// Supabase is the source of truth for album and photo METADATA. Bunny still
// stores and serves the bytes — every column holds a storage path, and
// bunnyUrl() turns it into a CDN URL at read time. Changing pull zone or CDN
// hostname is an env change, not a data migration.
//
// This module is now server-only. It used to be imported directly by
// AboutContent and PortfolioContent; those receive albums as props instead.
// Note the import below is `./bunny-url`, not `./bunny` — that finally settles
// the client-bundle problem described at the top of bunny.ts.

import "server-only";
import { unstable_cache } from "next/cache";

import type { PhotoMark } from "./photo-marks";
import { isSetsMissing, type GallerySet } from "./gallery-sets";
import {
  getExcludeManifest,
  isAlbumHidden,
  isPhotoExcluded,
  type ExcludeManifest,
} from "./bunny";
import { supabaseRead, withRetry } from "./supabase";
import { type DownloadSizes, type LadderSources } from "./ladder";
import { isPrivatePath, originalUrl, photoLadder, publicPageExpiry } from "./photo-files";
import type { Database } from "./database.types";

// Public shapes — unchanged from the hardcoded version.

export interface AlbumPhoto {
  src: string;
  /**
   * The `photos` row id. THE stable handle for one photograph.
   *
   * Everything else here changes: `src` on a client gallery is a signed URL
   * that is re-issued every six hours, which is exactly why selection — keyed
   * on src — quietly loses its selection across a refresh. Anything that has to
   * survive that, like a client's mark, is keyed on this.
   *
   * Optional: an album page has it (comments are keyed on it, 2026-12-28),
   * the card grids and the portfolio do not need it.
   */
  id?: string;
  alt?: string;
  thumbSrc?: string;
  /**
   * Intrinsic pixel dimensions, so PhotoGrid packs columns from real aspect
   * ratios on the first render instead of assuming 3:2 and re-flowing.
   * Optional — an unprobed photo falls back to that assumption.
   */
  width?: number;
  height?: number;
  /** Bytes per download tier, so the chooser can price each option. */
  sizes?: DownloadSizes;
  /**
   * The real filename ("3M0A1432.png"), needed because it cannot be recovered
   * from the URL. gallery.ts currently parses it out of the src, which works
   * today and stops working the moment derivative URLs end in "/2048.avif".
   */
  fileName?: string;
  /** Pre-generated derivatives. Absent = fall back to src/thumbSrc. */
  ladder?: LadderSources;
  /** ThumbHash, base64 — the inline placeholder. */
  thumbhash?: string;
  /**
   * What the client asked be done with this photograph — client galleries only.
   *
   * Advisory. Nothing in the app acts on it; see src/lib/photo-marks.ts.
   * `undefined` means this photograph came from a surface that has no marks
   * (a portfolio album); `null` means it has one and it is unset.
   */
  mark?: PhotoMark | null;
  /** The set it is in, on a gallery divided into sets. See gallery-sets.ts. */
  setId?: string | null;
}

export interface AlbumData {
  slug: string;
  title: string;
  date: string;
  location: string;
  year: string;
  description: string;
  cover: string;
  color: string;
  photographerHandle: string;
  photos: AlbumPhoto[];
  /**
   * The hero's derivatives, when the cover corresponds to a photo we have a
   * ladder for.
   *
   * `cover` is only ever a URL string, with no link back to the row it came
   * from — so without this the hero was the one image on the page still going
   * through the Optimizer, and it is the page's Largest Contentful Paint.
   */
  coverLadder?: LadderSources;
  coverThumbhash?: string;
  folder?: string;
  /** Total photos in the gallery. Populated even when `photos` is empty, so
   *  card grids can show "12 photos" without loading 12 rows. */
  photoCount: number;
  /** The gallery's sets, in order, when it is divided into sets: tabs on its
   *  page. Absent or empty: one list, as before. */
  sets?: GallerySet[];
}

type GalleryRow = Database["public"]["Tables"]["galleries"]["Row"];

/**
 * Exactly the photo columns the album query asks for.
 *
 * Not the full Row type any more: the select below is an explicit column list
 * so the worker's operational columns stop reaching the browser, and the
 * inferred result would no longer satisfy Row. Keeping this in step with that
 * select is the point — drop a column there and this stops compiling.
 */
type PhotoRow = Pick<
  Database["public"]["Tables"]["photos"]["Row"],
  | "id"
  | "gallery_id"
  | "storage_path"
  | "file_name"
  | "alt"
  | "width"
  | "height"
  | "aspect_ratio"
  | "bytes"
  | "taken_at"
  | "sort_order"
  | "created_at"
  | "checksum8"
  | "thumbhash"
  | "variants"
  | "ladder_rev"
  | "share_bytes"
  | "delivery_bytes"
  | "source_bytes"
  | "files_at"
> & {
  /**
   * From 20261121120000_photo_details.sql: the description written in the
   * Studio (the site shows it instead of the automatic alt text) and the
   * Portfolio categories the photo is also filed under. Absent before it.
   */
  description?: string | null;
  tags?: string[] | null;
};

/** A column the database does not have: 20261121120000_photo_details.sql is not run yet. */
function isMissingColumn(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && (error.code === "42703" || /column .* does not exist/.test(error.message ?? "")));
}

/**
 * The query asking for the photo details, or, on a database without them,
 * the same query without. Two literals because supabase-js parses the select
 * at the type level and only understands literals.
 */
async function detailsOr<A extends { error: { code?: string; message?: string } | null }, B>(
  withDetails: () => PromiseLike<A>,
  without: () => PromiseLike<B>,
): Promise<A | B> {
  const first = await withDetails();
  return isMissingColumn(first.error) ? without() : first;
}

/**
 * One album cover, as the card-grid query fetches it.
 *
 * Everything `toAlbum` needs to give a tile its derivatives, and nothing more:
 * no dimensions, no alt, no byte counts. Ten rows per page load of the About
 * and Portfolio grids, against the full photo rows that would otherwise have
 * to be selected for every photograph in every album to find ten covers.
 */
type CoverRow = Pick<
  PhotoRow,
  "id" | "gallery_id" | "storage_path" | "checksum8" | "thumbhash" | "variants" | "ladder_rev" | "files_at"
>;

/** Time-based backstop. On-demand revalidateTag is the real refresh path. */
const REVALIDATE_SECONDS = 3600;

// Row → app shape

/**
 * Album derivatives, when the worker has built them.
 *
 * Plain public URLs for files in public folders, which is the entire point of
 * the ladder: immutable static files. A photo published from a client gallery
 * keeps its files under clients/ and gets a link signed for its own folder
 * instead (src/lib/photo-files.ts), valid 30 to 60 days so a cached page and
 * a browser's image cache keep working.
 *
 * Built from the row's files_at, not from the album: a photo moved here from
 * another album still has its files in the first one's folder.
 */
type LadderRow = Pick<PhotoRow, "id" | "gallery_id" | "checksum8" | "variants" | "ladder_rev" | "files_at">;

function ladderFor(p: LadderRow): LadderSources | undefined {
  return photoLadder(p, "album", publicPageExpiry());
}

function toPhoto(p: PhotoRow): AlbumPhoto {
  return {
    src: originalUrl(p.storage_path, publicPageExpiry()),
    alt: p.description || p.alt || undefined,
    width: p.width ?? undefined,
    height: p.height ?? undefined,
    fileName: p.file_name ?? undefined,
    ladder: ladderFor(p),
    thumbhash: p.thumbhash ?? undefined,
    // A number or nothing, never a coerced 0 — see sizesOf() in
    // client-galleries.ts. "0 B" beside a 30 MB file reads as a fact.
    sizes: {
      share: p.share_bytes ?? undefined,
      full: p.delivery_bytes ?? undefined,
      original: p.source_bytes ?? undefined,
    },
  };
}

/**
 * A photo row handed over as JSON by a database function (site_reviews), as
 * the site shows it, with its id.
 */
export function photoFromRow(row: unknown): AlbumPhoto & { id: string } {
  const r = row as PhotoRow;
  return { ...toPhoto(r), id: r.id };
}

/**
 * `coverRow` is for the CARD GRIDS, which pass `photos: []`.
 *
 * Without it there was nothing to search for the cover, so `coverLadder` came
 * out undefined on every tile and the About and Portfolio grids fell through
 * to `cover` — the untouched original. Ten of those, at 136×136 on About and
 * 168×168 on Portfolio, and the three newest albums were a 71 MB, a 64 MB and
 * a 27 MB PNG. See loadAllAlbums, which now resolves them.
 */
function toAlbum(
  g: GalleryRow,
  photos: PhotoRow[],
  count?: number,
  coverRow?: CoverRow,
  sets?: { sets: GallerySet[]; setOf: Map<string, string | null> },
): AlbumData {
  const ordered = [...photos].sort(
    (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
  );

  // Match the cover back to its row so the hero can use the ladder too. When
  // cover_path is null the first photo is what the hero falls back to anyway,
  // so it is the right row to take derivatives from.
  const heroRow =
    coverRow ??
    (g.cover_path
      ? ordered.find((p) => p.storage_path === g.cover_path)
      : ordered[0]);

  return {
    slug: g.slug,
    title: g.title,
    date: g.date_label,
    location: g.location,
    year: g.year,
    description: g.description,
    cover: g.cover_path ? originalUrl(g.cover_path, publicPageExpiry()) : "",
    color: g.accent_color,
    photographerHandle: g.photographer_handle,
    folder: g.bunny_folder ?? undefined,
    coverLadder: heroRow ? ladderFor(heroRow) : undefined,
    coverThumbhash: heroRow?.thumbhash ?? undefined,
    // Sorted above rather than in the query so this doesn't depend on which
    // spelling of the nested-order option your supabase-js minor uses.
    // With their ids since 2026-12-28: a comment on an album page is about
    // one photo, by id.
    photos: sets
      ? ordered.map((p) => ({ ...toPhoto(p), id: p.id, setId: sets.setOf.get(p.id) ?? null }))
      : ordered.map((p) => ({ ...toPhoto(p), id: p.id })),
    photoCount: count ?? photos.length,
    ...(sets ? { sets: sets.sets } : {}),
  };
}

/**
 * A gallery's sets and the set of each photo a visitor can see, or undefined
 * when it is not divided into sets (or the database has no sets yet).
 */
async function readSets(galleryId: string): Promise<{ sets: GallerySet[]; setOf: Map<string, string | null> } | undefined> {
  const { data, error } = await supabaseRead()
    .from("gallery_sets")
    .select("id, label")
    .eq("gallery_id", galleryId)
    .order("position", { ascending: true });
  if (isSetsMissing(error)) return undefined;
  if (error) throw new Error(`Supabase: failed to load sets: ${error.message}`);
  if (!data || data.length === 0) return undefined;
  const { data: rows, error: rowsError } = await supabaseRead()
    .from("photos")
    .select("id, set_id")
    .eq("gallery_id", galleryId);
  if (rowsError) throw new Error(`Supabase: failed to load sets: ${rowsError.message}`);
  return {
    sets: data.map((s) => ({ id: s.id, label: s.label })),
    setOf: new Map((rows ?? []).map((r) => [r.id, r.set_id])),
  };
}

// Curation
//
// portfolio-exclude.json is the one place that says what the public sees, and
// it has to be applied on EVERY surface or it means nothing: hiding a tile
// while /albums/that-slug still serves the photographs is not hiding it, and
// dropping a photograph from the grid while its album page still shows it is
// not dropping it. So every read below consults the manifest.
//
// See src/lib/bunny.ts — the manifest lives in the Bunny storage zone, not in
// this repo, and scripts/portfolio-exclude.mjs is how it gets edited.

type HasPath = { storage_path: string };

/**
 * The manifest as it applies to ROWS of an album.
 *
 * bunny.ts always excludes clients/ and d/, which is right for anything that
 * lists storage: a listing cannot tell a delivered photo from a published one.
 * A row in an album can: it is there because the photographer published it
 * (step 7), so its file being under clients/ hides nothing. Every rule the
 * photographer wrote into the manifest still applies.
 */
function forRows(m: ExcludeManifest): ExcludeManifest {
  return { ...m, excludedFolders: m.excludedFolders.filter((f) => f !== "clients" && f !== "d") };
}

/** Drop every photograph the manifest hides. */
function curate<T extends HasPath>(rows: T[], manifest: ExcludeManifest): T[] {
  const m = forRows(manifest);
  return rows.filter((row) => !isPhotoExcluded(row.storage_path, m));
}

/**
 * An album whose cover you just hid must not keep showing it on its tile.
 * Falls back to the first surviving photograph, and to nothing when there is
 * none — which only happens on an album that is about to be dropped anyway.
 */
function coverAfterCuration(
  coverPath: string | null,
  visible: HasPath[],
  manifest: ExcludeManifest,
): string | null {
  if (!coverPath) return null;
  if (!isPhotoExcluded(coverPath, forRows(manifest))) return coverPath;
  return visible[0]?.storage_path ?? null;
}

// Reads
//
// Errors throw rather than returning empty. A build that silently produces a
// photography site with zero galleries is worse than a build that fails.
// "Not found" is different from "query broke" and still returns undefined.

async function fetchAlbumBySlug(slug: string): Promise<AlbumData | undefined> {
  // Case-insensitive so /albums/wiut resolves the same gallery as /albums/WIUT.
  // ILIKE treats % and _ as wildcards and slugs may contain _, so escape first.
  const pattern = slug.replace(/([%_\\])/g, "\\$1");

  const [manifest, { data, error }] = await Promise.all([
    getExcludeManifest(),
    detailsOr(
      () =>
        supabaseRead()
          .from("galleries")
          // Explicit column list rather than photos(*), because photos is readable
          // by the anon role and photos(*) shipped the worker's operational columns —
          // status, attempts, claimed_at and the error text — to every browser that
          // opened an album page. One string literal: supabase-js parses this at the
          // type level and its parser only understands literals.
          .select("*, photos(id, gallery_id, storage_path, file_name, alt, description, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at)")
          .eq("kind", "album")
          .ilike("slug", pattern)
          .limit(1)
          .maybeSingle(),
      () =>
        supabaseRead()
          .from("galleries")
          .select("*, photos(id, gallery_id, storage_path, file_name, alt, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at)")
          .eq("kind", "album")
          .ilike("slug", pattern)
          .limit(1)
          .maybeSingle(),
    ),
  ]);

  if (error) throw new Error(`Supabase: failed to load album "${slug}": ${error.message}`);
  if (!data) return undefined;

  const { photos, ...gallery } = data;

  // A hidden album returns undefined, which the page turns into a 404. Anything
  // less and the tile is off the Portfolio while the URL still works — and that
  // URL is in the sitemap, in Google, and in whatever link you sent someone.
  if (gallery.is_published === false) return undefined;
  if (isAlbumHidden({ slug: gallery.slug, folder: gallery.bunny_folder }, manifest)) {
    return undefined;
  }

  // Annotated, not inferred: `photos ?? []` widens enough that curate()'s type
  // parameter falls back to its HasPath constraint and the result stops being
  // assignable to toAlbum(). Saying PhotoRow here keeps every photo column.
  const all: PhotoRow[] = photos ?? [];
  const visible = curate(all, manifest);

  // Every photograph excluded = there is no album left to look at. 404 rather
  // than an empty page. Guarded on `all.length` so a genuinely photo-less
  // hand-curated gallery behaves exactly as it did before.
  if (all.length > 0 && visible.length === 0) return undefined;

  gallery.cover_path = coverAfterCuration(gallery.cover_path, visible, manifest);
  return toAlbum(gallery, visible, undefined, undefined, await readSets(gallery.id));
}

/**
 * One album, or undefined when there is no such album.
 *
 * Retries, but still THROWS when the database stays unreachable — unlike the
 * list queries, which fall back to empty. Returning undefined here means
 * notFound(), and a 404 cached for an album that exists is worse than a loud
 * failure: the build stopping is noticed in a minute, a client getting "not
 * found" on the link you sent them might not be for days.
 *
 * The retry is what makes that stance affordable. generateMetadata calls this
 * once per album per locale, so on a cold database any one of ~54 calls could
 * take the whole deploy down; scripts/warm-supabase.mjs waits for the database
 * before the build starts, and this covers whatever slips past it.
 */
export async function getAlbumBySlug(slug: string): Promise<AlbumData | undefined> {
  const key = slug.toLowerCase();
  const load = unstable_cache(() => fetchAlbumBySlug(slug), ["album", key], {
    revalidate: REVALIDATE_SECONDS,
    tags: ["albums", `album:${key}`],
  });
  return withRetry("albums", load);
}

/**
 * NOW ASYNC. Call sites that changed: albums/[slug]/page.tsx line 9
 * (generateStaticParams) and sitemap.ts line 47.
 */
export const getAllAlbumSlugs = unstable_cache(
  async (): Promise<string[]> => {
    // This one does NOT throw, unlike every other read in this file.
    //
    // Its only callers are generateStaticParams() and sitemap(), and a throw
    // there fails the whole build — a Supabase blip or a rotated key turns a
    // deploy into a red deploy. Returning [] instead means the album routes are
    // simply rendered on demand rather than prerendered, which is a slower
    // first hit and nothing worse. The page-level reads below still throw,
    // because a page that renders with no photographs IS worth failing on.
    try {
      const [manifest, { data, error }] = await Promise.all([
        getExcludeManifest(),
        supabaseRead()
          .from("galleries")
          .select("slug, bunny_folder, is_published")
          .eq("kind", "album")
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false }),
      ]);

      if (error) throw new Error(error.message);
      // Hidden albums leave the sitemap and stop being prerendered. The route
      // still exists and still 404s — this just stops us advertising it to
      // Google and building a page we intend to refuse.
      return (data ?? [])
        .filter((r) => r.is_published !== false)
        .filter((r) => !isAlbumHidden({ slug: r.slug, folder: r.bunny_folder }, manifest))
        .map((r) => r.slug);
    } catch (e) {
      console.warn(
        `[albums] Could not prerender album slugs, falling back to on-demand rendering: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
      return [];
    }
  },
  ["album-slugs"],
  { revalidate: REVALIDATE_SECONDS, tags: ["albums"] },
);

/**
 * Replaces the exported `albumsData` array for card grids.
 *
 * Returns metadata only — `photos` is always [], but `photoCount` is real.
 * The card grids read cover/title/color/slug plus a photo count.
 *
 * This used to ask for `photos(count)` and ship one integer per album. It now
 * asks for `photos(storage_path)` instead, because a count Postgres computes
 * cannot have the manifest applied to it: an album with nine hidden photographs
 * advertised "24 photos" and showed 15. Paths are the cheapest thing that can
 * be filtered — no dimensions, no ThumbHash, no ladder columns — and they also
 * tell us when an album has nothing visible left, which is what makes
 * `"Portraits/*"` remove the tile on its own.
 *
 * Caveat worth knowing: if an album ever exceeds PostgREST's row limit the
 * embedded array truncates and the count goes low. At a few hundred photographs
 * per album that is not close.
 */
/**
 * Gallery + path, which is how a cover row is identified.
 *
 * KEYED ON BOTH, not on the path alone. A storage path is unique in practice,
 * but "in practice" is how the wrong photograph ends up on a tile after
 * someone re-uploads a folder under a second gallery. The NUL separator cannot
 * occur in either half, so no pair of values can collide by concatenation.
 */
function coverKey(galleryId: string, path: string): string {
  return `${galleryId}\u0000${path}`;
}

/**
 * The photo rows behind a set of album covers, keyed by gallery + path.
 *
 * NEVER THROWS. A failure here costs the grids their derivatives and they
 * degrade to exactly what they did before this function existed — which is to
 * say, badly, but not blankly. Taking the whole album list down because the
 * thumbnails would be heavy is the wrong trade.
 */
async function loadCoverRows(paths: string[]): Promise<Map<string, CoverRow>> {
  const out = new Map<string, CoverRow>();
  if (paths.length === 0) return out;

  try {
    // The column list is written inline rather than held in a constant so
    // supabase-js can infer the row type from the literal: the assignment
    // below is then a real check against CoverRow, and dropping a column here
    // stops this compiling rather than failing at runtime.
    const { data, error } = await supabaseRead()
      .from("photos")
      .select("id, gallery_id, storage_path, checksum8, thumbhash, variants, ladder_rev, files_at")
      .in("storage_path", [...new Set(paths)]);

    if (error) {
      console.warn(`[albums] cover ladders unavailable: ${error.message}`);
      return out;
    }
    const rows: CoverRow[] = data ?? [];
    for (const row of rows) {
      out.set(coverKey(row.gallery_id, row.storage_path), row);
    }
  } catch (e) {
    console.warn(
      `[albums] cover ladders unavailable: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  return out;
}

const loadAllAlbums = unstable_cache(
  async (): Promise<AlbumData[]> => {
    const [manifest, { data, error }] = await Promise.all([
      getExcludeManifest(),
      supabaseRead()
        .from("galleries")
        .select("*, photos(storage_path)")
        .eq("kind", "album")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false }),
    ]);

    if (error) throw new Error(`Supabase: failed to load albums: ${error.message}`);

    // PASS ONE — decide which albums survive, and what each one's cover is.
    //
    // Split from the build below because `cover_path` is not known until
    // curation has run: an album whose chosen cover was hidden falls back to
    // its first visible photograph, so asking the database for cover rows any
    // earlier would ask for the wrong ones.
    const rows = data ?? [];
    type Kept = { gallery: Omit<(typeof rows)[number], "photos">; count: number };
    const kept: Kept[] = [];
    for (const row of rows) {
      const { photos, ...gallery } = row;

      if (gallery.is_published === false) continue;
      if (isAlbumHidden({ slug: gallery.slug, folder: gallery.bunny_folder }, manifest)) continue;

      const all = Array.isArray(photos) ? photos : [];
      const visible = curate(all, manifest);
      // Nothing left to show → no tile. An album emptied by curation and an
      // album whose folder you hid should look the same from out here.
      if (all.length > 0 && visible.length === 0) continue;

      gallery.cover_path = coverAfterCuration(gallery.cover_path, visible, manifest);
      kept.push({ gallery, count: visible.length });
    }

    // THE COVER ROWS — one query, one row per tile.
    //
    // This is the whole fix. The select above asks for `photos(storage_path)`
    // and `toAlbum` was then called with an empty photo array, so there was
    // nothing to match `cover_path` against and `coverLadder` came out
    // undefined on every tile. Both grids already branch on `hasLadder` and
    // fall back to `<Image src={cover}>` — the untouched original — so ten
    // thumbnails were fetching full-size PNGs. The three newest albums were
    // 71 MB, 64 MB and 27 MB, which is exactly why they were the slow ones.
    //
    // A targeted query rather than widening the select above: ten rows of
    // seven columns, against the ladder columns for every photograph in every
    // album. The embedded select stays as cheap as its comment claims.
    const coverByKey = await loadCoverRows(
      kept.map((k) => k.gallery.cover_path).filter((p): p is string => Boolean(p)),
    );

    // PASS TWO — build.
    const out: AlbumData[] = [];
    for (const { gallery, count } of kept) {
      const cover = gallery.cover_path
        ? coverByKey.get(coverKey(gallery.id, gallery.cover_path))
        : undefined;
      out.push(toAlbum(gallery, [], count, cover));
    }
    return out;
  },
  ["albums-all"],
  { revalidate: REVALIDATE_SECONDS, tags: ["albums"] },
);

/**
 * Every album, or an empty list if the database cannot be reached.
 *
 * Empty rather than a throw because this feeds prerendered pages, and a
 * prerendered page whose data fetch throws does not degrade — it fails the
 * whole deploy. An About page with no album shelf is a missing section; a
 * build that will not run is a site that cannot ship. Nothing is cached on the
 * failure path, so the next request retries rather than serving an empty shelf
 * for the rest of the revalidate window.
 */
export async function getAllAlbums(): Promise<AlbumData[]> {
  try {
    return await withRetry("albums", loadAllAlbums);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.warn(`[albums] Could not load albums, rendering without them: ${why}`);
    return [];
  }
}

/*
 * getAllPhotoSrcs() lived here and returned a flat list of bunnyUrl() strings.
 * Deleted 2026-09-02 along with its last caller.
 *
 * It is worth saying why rather than just removing it: a function that hands
 * back URLs instead of rows is a one-way door. Everything downstream loses the
 * dimensions, the ThumbHash and the derivative ladder, and the only way to
 * render the result is to ask the Optimizer to resize a full-size original.
 * getPortfolioPhotos() returns the rows instead.
 */

/**
 * The portfolio category a photo is under, before portfolio-exclude.json gives
 * it a label.
 *
 * The album's folder decides: "Portraits/sara" → "Portraits". A photo
 * published from a client gallery, or moved here from another album, keeps a
 * path elsewhere and belongs where its album is. A hand-made album has no
 * folder, so its photos go by their own path; a file at the root has no
 * folder to be grouped under, which is what "Other" is for.
 */
function categoryOf(path: string, folder: string | null | undefined): string {
  const by = folder || (isPrivatePath(path) ? "" : path);
  const slash = by.indexOf("/");
  return slash === -1 ? (folder ? by : "Other") : by.slice(0, slash);
}

/** A portfolio tile: everything AlbumPhoto has, plus how it is filtered. */
export interface PortfolioPhoto extends AlbumPhoto {
  /** Top-level folder — "WIUT", "Portraits" — or "Other" for root files. */
  category: string;
  /** Categories given in the Studio as tags: it is filed under these too. */
  tags?: string[];
  /** In a category hidden by portfolio-exclude.json. */
  hidden: boolean;
}

/**
 * The portfolio grid, read from the database rather than by listing storage —
 * a URL carries nothing with it, so a listing left the portfolio with no
 * dimensions, no ThumbHash and no ladder.
 *
 * Curation is unchanged: portfolio-exclude.json decides what is hidden and what
 * the categories are called, and the category is the top-level storage folder.
 */
const loadPortfolioPhotos = unstable_cache(
  async (): Promise<PortfolioPhoto[]> => {
    const [manifest, { data, error }] = await Promise.all([
      getExcludeManifest(),
      detailsOr(
        () =>
          supabaseRead()
            .from("photos")
            .select("id, gallery_id, storage_path, file_name, alt, description, tags, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at, galleries!inner(kind, bunny_folder)")
            .eq("galleries.kind", "album")
            .order("sort_order", { ascending: true }),
        () =>
          supabaseRead()
            .from("photos")
            .select("id, gallery_id, storage_path, file_name, alt, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at, galleries!inner(kind, bunny_folder)")
            .eq("galleries.kind", "album")
            .order("sort_order", { ascending: true }),
      ),
    ]);

    if (error) {
      throw new Error(`Supabase: failed to load portfolio photos: ${error.message}`);
    }

    const rows = forRows(manifest);
    const out: PortfolioPhoto[] = [];
    for (const row of data ?? []) {
      const path = row.storage_path;

      // Same rules the storage walk applied, now against a path we already
      // have — and the same single call every other surface makes, so a folder,
      // a `Folder/*` and a single file behave identically everywhere.
      if (isPhotoExcluded(path, rows)) continue;

      const gallery = Array.isArray(row.galleries) ? row.galleries[0] : row.galleries;
      const rawCategory = categoryOf(path, gallery?.bunny_folder);

      const { galleries: _g, ...photo } = row;
      void _g;
      const category = manifest.categoryLabels[rawCategory] ?? rawCategory;
      const tags = ("tags" in photo && Array.isArray(photo.tags) ? photo.tags : []).filter((t) => t !== category);
      out.push({
        ...toPhoto(photo),
        category,
        ...(tags.length ? { tags } : {}),
        hidden: manifest.hiddenCategories.includes(rawCategory),
      });
    }
    return out;
  },
  ["portfolio-photos"],
  { revalidate: REVALIDATE_SECONDS, tags: ["albums"] },
);

/** Every portfolio photo, or an empty list if the database cannot be reached.
 *  See getAllAlbums() for why this is not a throw. */
export async function getPortfolioPhotos(): Promise<PortfolioPhoto[]> {
  try {
    return await withRetry("albums", loadPortfolioPhotos);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.warn(`[albums] Could not load portfolio photos: ${why}`);
    return [];
  }
}

/**
 * Storage paths → full photo records, keyed by path. For pages that pick
 * photographs by hand: the About strip, works grid and service cards.
 *
 * Hold paths, never URLs. A URL cannot be looked up, so anything holding one
 * loses dimensions, ThumbHash and ladder.
 *
 * A path with no row is absent from the result rather than an error, and the
 * caller falls back to a plain CDN URL. Five About-page paths currently point
 * at files that do not exist — see about/photos.ts.
 */
const loadPhotosByPaths = unstable_cache(
  async (paths: string[]): Promise<Record<string, AlbumPhoto>> => {
    if (paths.length === 0) return {};

    const { data, error } = await supabaseRead()
      .from("photos")
      // Same explicit column list as the album query, and for the same reason.
      .select("id, gallery_id, storage_path, file_name, alt, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at")
      .in("storage_path", paths);

    if (error) {
      throw new Error(`Supabase: failed to resolve photo paths: ${error.message}`);
    }

    const byPath: Record<string, AlbumPhoto> = {};
    for (const row of data ?? []) byPath[row.storage_path] = toPhoto(row);
    return byPath;
  },
  ["photos-by-path"],
  { revalidate: REVALIDATE_SECONDS, tags: ["albums"] },
);

/**
 * Storage paths to photo records, or an empty map if the database cannot be
 * reached. The callers already treat an absent path as "fall back to a plain
 * CDN URL", so an empty map costs the ladder and the ThumbHash — the
 * photographs still render.
 */
export async function getPhotosByPaths(
  paths: string[],
): Promise<Record<string, AlbumPhoto>> {
  try {
    return await withRetry("albums", () => loadPhotosByPaths(paths));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.warn(`[albums] Could not resolve photo paths: ${why}`);
    return {};
  }
}

// Placements: Best picks and the service rails, chosen in the Studio

/** A photograph chosen for a place in the Studio, with what its caption needs. */
export interface PlacedPhoto {
  photo: AlbumPhoto;
  /** Its storage path. The captions written in the code are keyed by it. */
  path: string;
  /** Its portfolio category, named as on the Portfolio page ("Portraits"). */
  category: string;
  /** The album it is in. */
  albumTitle: string;
  /** The album's date as written in the Studio, or else its year. */
  albumDate: string;
}

/** place ("best-picks", "service:portraits") → its photographs, in order. */
export type Placements = Record<string, PlacedPhoto[]>;

/** The table is not in the database yet: 20261119120000 has not been run. */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return error.code === "PGRST205" || error.code === "42P01" || /photo_placements/.test(error.message ?? "");
}

/**
 * Every placement a visitor may see: photos in published, public albums only
 * (the table's policy, and the photos and galleries policies under it).
 *
 * `null` when the table does not exist yet, so the pages keep the lists in
 * the code. Tagged "albums" like everything here: a change in the Studio
 * expires that tag, on this deployment and on the live site.
 */
const loadPlacements = unstable_cache(
  async (): Promise<Placements | null> => {
    const [manifest, { data, error }] = await Promise.all([
      getExcludeManifest(),
      detailsOr(
        () =>
          supabaseRead()
            .from("photo_placements")
            .select(
              "place, position, photos!inner(id, gallery_id, storage_path, file_name, alt, description, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at, galleries!inner(title, date_label, year, bunny_folder))",
            )
            .order("position", { ascending: true })
            .order("created_at", { ascending: true }),
        () =>
          supabaseRead()
            .from("photo_placements")
            .select(
              "place, position, photos!inner(id, gallery_id, storage_path, file_name, alt, width, height, aspect_ratio, bytes, taken_at, sort_order, created_at, checksum8, thumbhash, variants, ladder_rev, share_bytes, delivery_bytes, source_bytes, files_at, galleries!inner(title, date_label, year, bunny_folder))",
            )
            .order("position", { ascending: true })
            .order("created_at", { ascending: true }),
      ),
    ]);

    if (error) {
      if (isMissingTable(error)) return null;
      throw new Error(`Supabase: failed to load placements: ${error.message}`);
    }

    const out: Placements = {};
    for (const row of data ?? []) {
      const photoRow = Array.isArray(row.photos) ? row.photos[0] : row.photos;
      if (!photoRow) continue;
      const { galleries, ...photo } = photoRow;
      const gallery = Array.isArray(galleries) ? galleries[0] : galleries;
      const rawCategory = categoryOf(photo.storage_path, gallery?.bunny_folder);
      (out[row.place] ??= []).push({
        photo: { ...toPhoto(photo), id: photo.id },
        path: photo.storage_path,
        category: manifest.categoryLabels[rawCategory] ?? rawCategory,
        albumTitle: gallery?.title ?? "",
        albumDate: gallery?.date_label || gallery?.year || "",
      });
    }
    return out;
  },
  ["photo-placements"],
  { revalidate: REVALIDATE_SECONDS, tags: ["albums"] },
);

/**
 * The places' photographs, or `null` when the site should use the lists in
 * the code: before the migration, and if the database cannot be reached (the
 * code lists are a better fallback than empty sections).
 */
export async function getPlacements(): Promise<Placements | null> {
  try {
    return await withRetry("albums", loadPlacements);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.warn(`[albums] Could not load placements: ${why}`);
    return null;
  }
}

// Profile pictures: the About page's portrait, chosen in the Studio

/** A profile picture chosen in the Studio, with the point its frame crops around. */
export interface ProfilePicture {
  photo: AlbumPhoto;
  /** CSS object-position, e.g. "30% 25%". */
  position: string;
}

/** The function is not in the database yet: 20261221120000 has not been run. */
function isMissingFunction(error: { code?: string; message?: string }): boolean {
  return error.code === "PGRST202" || error.code === "42883" || /profile_pictures/.test(error.message ?? "");
}

/**
 * Read through profile_pictures(), not the photos table: the portraits
 * usually sit in an album that is not published (the Studio's "About me"),
 * whose photos visitors cannot read directly. The function returns the
 * chosen ones and nothing else. One account today, so the first account's
 * list is the list.
 *
 * Tagged "albums": saving in the Studio expires that tag, here and on the
 * live site.
 */
const loadProfilePictures = unstable_cache(
  async (): Promise<ProfilePicture[]> => {
    const { data, error } = await supabaseRead().rpc("profile_pictures");
    if (error) {
      if (isMissingFunction(error)) return [];
      throw new Error(`Supabase: failed to load the profile pictures: ${error.message}`);
    }
    const rows = data ?? [];
    const account = rows[0]?.account_id;
    return rows
      .filter((r) => r.account_id === account && r.photo && typeof r.photo === "object")
      .map((r) => {
        const row = r.photo as unknown as PhotoRow;
        return {
          photo: { ...toPhoto(row), id: row.id },
          position: `${r.focus_x}% ${r.focus_y}%`,
        };
      });
  },
  ["profile-pictures"],
  { revalidate: REVALIDATE_SECONDS, tags: ["albums"] },
);

/**
 * The profile pictures chosen in the Studio, in order. Empty when none are
 * chosen, before the migration, or when the database cannot be reached: the
 * page then shows the pictures in the code (src/lib/pfps.ts).
 */
export async function getProfilePictures(): Promise<ProfilePicture[]> {
  try {
    return await withRetry("albums", loadProfilePictures);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.warn(`[albums] Could not load the profile pictures: ${why}`);
    return [];
  }
}

/**
 * SIGNATURE UNCHANGED — `await getAlbumPhotos(album)` still works as-is,
 * so albums/[slug]/page.tsx line 56 needs no edit.
 *
 * The Bunny listing that used to happen here on every render is gone. Photos
 * now arrive already joined by getAlbumBySlug, and the sync job is what keeps
 * them in step with the storage folder. The fallback below only fires if you
 * hand this an album from getAllAlbums(), which carries no photos.
 */
/**
 * Photos of several albums mixed together, for a service page's Samples: one
 * from each in turn, in the order the albums are given, so a page of them
 * shows every album and not the first one's forty. An album that is gone, or
 * not published, is skipped. At most `max`.
 */
export async function getMixedAlbumPhotos(slugs: readonly string[], max: number): Promise<AlbumPhoto[]> {
  const albums = await Promise.all(slugs.map((slug) => getAlbumBySlug(slug).catch(() => undefined)));
  const lists = albums.map((a) => a?.photos ?? []);
  const out: AlbumPhoto[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const list of lists) {
      const photo = list[i];
      if (!photo || seen.has(photo.src) || out.length >= max) continue;
      seen.add(photo.src);
      out.push(photo);
    }
  }
  return out;
}

export async function getAlbumPhotos(album: AlbumData): Promise<AlbumPhoto[]> {
  if (album.photos.length > 0) return album.photos;
  const full = await getAlbumBySlug(album.slug);
  return full?.photos ?? [];
}