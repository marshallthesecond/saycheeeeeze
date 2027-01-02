"use client";

// The Photos tab's grid: the photographs, which one is the cover, and
// choosing some to hide, delete, publish or move.
//
// Each tile has a round selector in its top-left corner, always there
// (Marshall, 2026-11-21: it replaced the Select button). Picking one starts
// choosing: from then on a click anywhere on a tile picks it, Shift-click
// picks everything between it and the last one picked. The bar above the
// grid stays in view while anything is picked, with the count, Select all,
// Hide or Show, Publish (client galleries) or Move (albums), Delete (which
// asks once more) and Clear. Esc clears.
//
// With nothing picked, a click on a photo opens it in the photo panel
// (PhotoPanel): 2/5 of the screen on the right, a sheet on a phone. Each
// tile's "..." menu (PhotoActions) has the same actions in a list.
//
// Client galleries also show what the client chose for each photo, with
// chips to see only one kind: pick Publish, Select all, Publish to album.
//
// A gallery divided into sets shows one set at a time, with the sets as tabs
// above (SetBar). A photo, or the photos chosen with it, dragged onto another
// set's tab moves there; so does "Move to set" in the bar, the menu and the
// panel. Uploads land in the open set.

import Link from "next/link";
import { useActionState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, EyeOff, Layers, Star } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import {
  createSets,
  deletePhotos,
  deleteSet,
  movePhotosToSet,
  moveSet,
  originalLink,
  placePhoto,
  removeSets,
  renameSet,
  sendPhotos,
  setCover,
  setPhotosHidden,
  updatePhoto,
  type DeletePhotosState,
  type SendPhotosState,
  type SetsResult,
} from "@/src/app/studio/gallery-actions";
import type { GallerySet } from "@/src/lib/gallery-sets";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import type { GalleryKind } from "@/src/lib/ladder";
import type { AlbumTarget, ClientMark, PlacementState, StudioPhoto } from "@/src/lib/studio/gallery";
import { PendingButton } from "./FormFeedback";
import PhotoActions, { type PlaceOption } from "./PhotoActions";
import PhotoPanel from "./PhotoPanel";
import SetBar, { type SetOps } from "./SetBar";
import { useActiveSet } from "./active-set";
import { detailRows, detailsText, photoLink, sitePositions } from "./photo-info";
import type { PhotoOps } from "./photo-ops";

type Filter = "all" | ClientMark | "none";
const FILTERS: Filter[] = ["all", "publish", "keep", "delete", "none"];

const MARK_DOT: Record<ClientMark, string> = {
  publish: "bg-emerald-400",
  keep: "bg-sky-300",
  delete: "bg-red-400",
};

function matches(photo: StudioPhoto, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "none") return !photo.mark;
  return photo.mark === filter;
}

const SMALL =
  "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-semibold transition " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50";
const SMALL_QUIET = `${SMALL} bg-foreground/6 text-foreground hover:bg-foreground/12`;
const SMALL_DANGER = `${SMALL} border border-destructive text-destructive hover:ring-1 hover:ring-destructive`;
const SMALL_MAIN = `${SMALL} bg-primary text-primary-foreground hover:bg-primary-hover`;
const LINK = "whitespace-nowrap text-[13px] font-medium text-foreground underline-offset-4 hover:underline";
const FIELD =
  "h-9 min-w-0 rounded-md border border-input bg-card px-2 text-foreground placeholder:text-muted-foreground " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

interface Props {
  galleryId: string;
  galleryTitle: string;
  kind: GalleryKind;
  photos: StudioPhoto[];
  /** Where chosen photos can go. */
  albums: AlbumTarget[];
  categories: string[];
  /** Places a photo can be added to ("Add to..."), in menu order. */
  places: PlaceOption[];
  /** Where the photos are shown now. Albums only; null for a client gallery. */
  placements: PlacementState | "missing" | "failed" | null;
  /** The photo details are in the database (20261121120000_photo_details.sql). */
  detailsReady: boolean;
  /** The gallery's page on the site, without the language: "/albums/sara". */
  siteHref: string;
  /** The gallery's sets in order; empty when it is not divided into sets. */
  sets: GallerySet[];
  /** The database has sets (20261122120000_gallery_sets.sql). */
  setsReady: boolean;
}

/** The panel's width on a computer, as a share of the window. */
const PANEL_SHARE = 0.4;

export default function StudioPhotoGrid({
  galleryId,
  galleryTitle,
  kind,
  photos: fromServer,
  albums,
  categories,
  places,
  placements,
  detailsReady,
  siteHref,
  sets: setsFromServer,
  setsReady,
}: Props) {
  const { t, locale } = useT();

  // The sets as changed here, until the page has been read again.
  const [setsHere, setSetsHere] = useState<{ from: GallerySet[]; sets: GallerySet[] } | null>(null);
  const sets = setsHere && setsHere.from === setsFromServer ? setsHere.sets : setsFromServer;
  const [activeSetId, openSet] = useActiveSet(sets);

  // Changes made here show at once, before the page has been read again:
  // details per photo, photos gone (deleted, moved), and the cover.
  const [patches, setPatches] = useState<Record<string, Partial<StudioPhoto>>>({});
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const [coverId, setCoverId] = useState<string | null>(null);
  const all = useMemo(
    () =>
      fromServer
        .filter((p) => !gone.has(p.id))
        .map((p) => {
          const patched = patches[p.id] ? { ...p, ...patches[p.id] } : p;
          return coverId ? { ...patched, isCover: p.id === coverId } : patched;
        }),
    [fromServer, gone, patches, coverId],
  );
  const patch = useCallback(
    (id: string, change: Partial<StudioPhoto>) => setPatches((m) => ({ ...m, [id]: { ...m[id], ...change } })),
    [],
  );

  // Which set each photo is in: its own, or the first when it names none
  // the page knows (where the database puts it).
  const setOf = useCallback(
    (p: StudioPhoto): string | null =>
      sets.length === 0 ? null : p.setId && sets.some((s) => s.id === p.setId) ? p.setId : sets[0].id,
    [sets],
  );
  const setCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of all) {
      const id = setOf(p);
      if (id) c[id] = (c[id] ?? 0) + 1;
    }
    return c;
  }, [all, setOf]);
  const inSet = useMemo(() => (activeSetId ? all.filter((p) => setOf(p) === activeSetId) : all), [all, activeSetId, setOf]);

  // Where each photo is shown, kept here so a change shows at once without
  // reloading the page; the server's answer is what is kept.
  const known = placements && typeof placements === "object" ? placements : null;
  const [placedBy, setPlacedBy] = useState<Record<string, string[]>>(() => known?.byPhoto ?? {});
  // The same, for the answer of a change to be compared with what was before.
  const placedRef = useRef(placedBy);
  const [placeCounts, setPlaceCounts] = useState<Record<string, number>>(() => known?.counts ?? {});
  const placeName = useCallback(
    (id: string) => {
      const p = places.find((x) => x.id === id);
      return p?.title ?? t("gallery.photos.actions.bestPicks");
    },
    [places, t],
  );
  const toggle = useCallback(
    async (photoId: string, place: string, on: boolean): Promise<string | undefined> => {
      let result: Awaited<ReturnType<typeof placePhoto>>;
      try {
        result = await placePhoto(galleryId, photoId, place, on);
      } catch {
        return "failed";
      }
      if (result.error || !result.places) return result.error ?? "failed";
      const now = result.places;
      const was = (placedRef.current[photoId] ?? []).includes(place);
      const is = now.includes(place);
      placedRef.current = { ...placedRef.current, [photoId]: now };
      setPlacedBy(placedRef.current);
      if (was !== is) setPlaceCounts((c) => ({ ...c, [place]: Math.max(0, (c[place] ?? 0) + (is ? 1 : -1)) }));
      return undefined;
    },
    [galleryId],
  );
  const placedOf = (id: string) =>
    kind === "client" ? [] : placements === "missing" || placements === "failed" ? placements : (placedBy[id] ?? []);

  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [armed, setArmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [hideError, setHideError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const lastPicked = useRef<number | null>(null);
  // Moving to a set: the bar's list of sets is open; a line about the last move.
  const [settingSet, setSettingSet] = useState(false);
  const [setNote, setSetNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Photos being dragged onto a set's tab.
  const dragIds = useRef<string[]>([]);
  const [dragging, setDragging] = useState(false);

  const isClient = kind === "client";
  const counts = Object.fromEntries(FILTERS.map((f) => [f, inSet.filter((p) => matches(p, f)).length])) as Record<
    Filter,
    number
  >;
  const anyMarks = isClient && counts.none < inSet.length;
  // A filter whose photos all went (deleted, published) falls back to All.
  const shown = anyMarks && counts[filter] > 0 ? filter : "all";
  const photos = inSet.filter((p) => matches(p, shown));

  // Photos that went away (deleted, or the page refreshed) or are filtered
  // out are not counted.
  const picked = photos.filter((p) => chosen.has(p.id));
  const n = picked.length;
  const selecting = n > 0;

  const stop = useCallback(() => {
    setChosen(new Set());
    setArmed(false);
    setSending(false);
    setSettingSet(false);
    lastPicked.current = null;
  }, []);

  /** Another set: what was chosen and the open photo stay with the old one. */
  const chooseSet = useCallback(
    (id: string) => {
      if (id === activeSetId) return;
      stop();
      setOpenId(null);
      setSetNote(null);
      openSet(id);
    },
    [activeSetId, openSet, stop],
  );

  // One message under the bar: whichever of the two was sent last.
  const [last, setLast] = useState<"delete" | "send" | null>(null);

  const [state, action, pending] = useActionState<DeletePhotosState, FormData>(async (prev, form) => {
    const ids = form.getAll("photo").map(String);
    const result = await deletePhotos(prev, form);
    if (result.ok) {
      setGone((g) => new Set([...g, ...ids]));
      stop();
    }
    setArmed(false);
    setLast("delete");
    return result;
  }, {});

  const [sent, send, sendPending] = useActionState<SendPhotosState, FormData>(async (prev, form) => {
    const ids = form.getAll("photo").map(String);
    const result = await sendPhotos(prev, form);
    if (result.ok) {
      if (!isClient) setGone((g) => new Set([...g, ...ids]));
      stop();
    }
    setLast("send");
    return result;
  }, {});

  useEffect(() => {
    if (!selecting || openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, openId, stop]);

  const busy = pending || sendPending || hiding;

  function pick(index: number, range: boolean) {
    const id = photos[index].id;
    // Read now: the updater below can run after lastPicked has moved on.
    const from = lastPicked.current;
    setArmed(false);
    setChosen((prev) => {
      const next = new Set(prev);
      if (range && from !== null && from !== index) {
        const [a, b] = [from, index].sort((x, y) => x - y);
        for (let i = a; i <= b; i++) next.add(photos[i].id);
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    lastPicked.current = index;
  }

  // Hide or Show for the chosen ones: Hide while any of them is shown.
  const anyShown = picked.some((p) => !p.hidden);
  async function hideChosen() {
    setHiding(true);
    setHideError(null);
    const ids = picked.map((p) => p.id);
    const result = await setPhotosHidden(galleryId, ids, anyShown).catch(() => ({ error: "failed" }) as const);
    setHiding(false);
    if ("error" in result) {
      setHideError(result.error ?? "failed");
      return;
    }
    for (const id of ids) patch(id, { hidden: anyShown });
  }

  // ---------------------------------------------------------------- one photo
  const form = (photoId: string, extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.set("galleryId", galleryId);
    f.append("photo", photoId);
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };
  const openIndex = openId ? photos.findIndex((p) => p.id === openId) : -1;

  /** Photos into another set: shown there at once, put back if the save fails. */
  async function moveToSet(photoIds: string[], setId: string): Promise<string | undefined> {
    const moving = all.filter((p) => photoIds.includes(p.id) && setOf(p) !== setId);
    if (moving.length === 0) return undefined;
    const before = new Map(moving.map((p) => [p.id, p.setId ?? null]));
    // The panel goes on to the next photo of this set.
    if (openId && before.has(openId)) {
      const rest = photos.filter((p) => !before.has(p.id));
      const after = photos.slice(openIndex + 1).find((p) => !before.has(p.id));
      setOpenId(after?.id ?? rest[rest.length - 1]?.id ?? null);
    }
    for (const p of moving) patch(p.id, { setId });
    setSetNote(null);
    let result: SetsResult;
    try {
      result = await movePhotosToSet(galleryId, moving.map((p) => p.id), setId);
    } catch {
      result = { error: "failed" };
    }
    if (!result.ok) {
      for (const [id, was] of before) patch(id, { setId: was });
      setSetNote({ ok: false, text: t(`errors.${result.error}`) });
      return result.error;
    }
    const label = sets.find((x) => x.id === setId)?.label ?? "";
    setSetNote({
      ok: true,
      text: t(moving.length === 1 ? "gallery.sets.movedOne" : "gallery.sets.movedMany", { n: moving.length, name: label }),
    });
    return undefined;
  }

  /** The sets as the server answered, kept until the page is read again. */
  const keepSets = (result: SetsResult): string | undefined => {
    if (!result.ok) return result.error;
    setSetsHere({ from: setsFromServer, sets: result.sets });
    return undefined;
  };
  const setOps: SetOps = {
    create: async (labels) => {
      const first = sets.length === 0;
      const result = await createSets(galleryId, labels).catch((): SetsResult => ({ error: "failed" }));
      const error = keepSets(result);
      // The first sets take every photo; open the first.
      if (!error && result.ok && first && result.sets[0]) {
        for (const p of all) patch(p.id, { setId: result.sets[0].id });
        openSet(result.sets[0].id);
      }
      return error;
    },
    rename: async (setId, label) => keepSets(await renameSet(galleryId, setId, label).catch((): SetsResult => ({ error: "failed" }))),
    move: async (setId, position) => keepSets(await moveSet(galleryId, setId, position).catch((): SetsResult => ({ error: "failed" }))),
    remove: async (setId, moveTo) => {
      const result = await deleteSet(galleryId, setId, moveTo).catch((): SetsResult => ({ error: "failed" }));
      const error = keepSets(result);
      if (!error && result.ok) {
        // Its photos are where the database put them: moveTo, or the first set left.
        const to = moveTo ?? result.sets[0]?.id ?? null;
        for (const p of all) if (setOf(p) === setId) patch(p.id, { setId: to });
        stop();
        setOpenId(null);
        if (to) openSet(to);
      }
      return error;
    },
    removeAll: async () => {
      const result = await removeSets(galleryId).catch((): SetsResult => ({ error: "failed" }));
      const error = keepSets(result);
      if (!error) {
        for (const p of all) patch(p.id, { setId: null });
        stop();
        setOpenId(null);
      }
      return error;
    },
  };

  /** Dragging a tile: it, or everything chosen when it is one of them. */
  const startDrag = (e: React.DragEvent, photo: StudioPhoto) => {
    if (sets.length < 2) return;
    const ids = chosen.has(photo.id) ? picked.map((p) => p.id) : [photo.id];
    dragIds.current = ids;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ids.join(","));
    if (ids.length > 1) {
      // A small label in place of the tile's picture: "3 photos".
      const label = document.createElement("div");
      label.textContent = t("gallery.sets.dragging", { n: ids.length });
      label.style.cssText =
        "position:fixed;top:-100px;left:0;padding:6px 10px;border-radius:8px;font:600 13px system-ui;background:#111;color:#fff";
      document.body.appendChild(label);
      e.dataTransfer.setDragImage(label, 12, 12);
      setTimeout(() => label.remove(), 0);
    }
    setDragging(true);
  };
  const endDrag = () => {
    dragIds.current = [];
    setDragging(false);
  };
  const dropOn = (setId: string) => {
    const ids = dragIds.current;
    endDrag();
    if (ids.length > 0) {
      void moveToSet(ids, setId);
      if (ids.length > 1) stop();
    }
  };

  const ops: PhotoOps = {
    update: async (photoId, changes) => {
      const result = await updatePhoto(galleryId, photoId, changes);
      if (!result.ok) return result.error;
      const d = result.photo;
      const fileName = all.find((p) => p.id === photoId)?.fileName ?? d.fileName;
      patch(photoId, { name: d.name ?? fileName, description: d.description ?? "", tags: d.tags, hidden: d.hidden });
      return undefined;
    },
    setCover: async (photoId) => {
      await setCover(form(photoId));
      setCoverId(photoId);
      return undefined;
    },
    move: async (photoId, target) => {
      const extra: Record<string, string> = { to: target.to };
      if (target.title) extra.title = target.title;
      if (target.category) extra.category = target.category;
      const result = await sendPhotos({}, form(photoId, extra));
      if (!result.ok) return { error: result.error ?? "failed" };
      if (!isClient) {
        // It left this gallery: the panel goes on to the next photo.
        if (openId === photoId) setOpenId(photos[openIndex + 1]?.id ?? photos[openIndex - 1]?.id ?? null);
        setGone((g) => new Set([...g, photoId]));
      }
      return { album: result.to?.title };
    },
    remove: async (photoId) => {
      const result = await deletePhotos({}, form(photoId));
      if (!result.ok) return result.error ?? "failed";
      if (openId === photoId) setOpenId(photos[openIndex + 1]?.id ?? photos[openIndex - 1]?.id ?? null);
      setGone((g) => new Set([...g, photoId]));
      return undefined;
    },
    original: async (photoId) => {
      const r = await originalLink(galleryId, photoId);
      return "url" in r ? { url: r.url } : { error: r.error };
    },
    toSet: (photoIds, setId) => moveToSet(photoIds, setId),
  };

  const positions = useMemo(() => sitePositions(all, sets), [all, sets]);
  const linkOf = (photo: StudioPhoto) => photoLink(siteHref, photo, positions.get(photo.id) ?? null);

  // Tags to offer: the Portfolio's categories and every tag used in this gallery.
  const tagOptions = useMemo(
    () => [...new Set([...categories, ...all.flatMap((p) => p.tags)])].sort((a, b) => a.localeCompare(b)),
    [categories, all],
  );

  // On a computer the panel takes the right 2/5 of the window; the grid
  // makes room for it rather than hiding under it.
  const gridBox = useRef<HTMLDivElement>(null);
  const panelOpen = openIndex !== -1;
  useLayoutEffect(() => {
    const el = gridBox.current;
    if (!el) return;
    const fit = () => {
      if (!panelOpen || !window.matchMedia("(min-width: 1024px)").matches) {
        el.style.paddingRight = "";
        return;
      }
      const room = window.innerWidth - el.getBoundingClientRect().right;
      el.style.paddingRight = `${Math.max(0, window.innerWidth * PANEL_SHARE - room + 16)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      el.style.paddingRight = "";
    };
  }, [panelOpen]);

  const done = last === "delete" && !pending && state.ok && state.deleted ? state.deleted : 0;
  const error =
    hideError ?? (last === "send" ? (!sendPending ? sent.error : undefined) : !pending ? state.error : undefined);
  const moved = last === "send" && !sendPending && sent.ok ? sent : null;
  const open = panelOpen ? photos[openIndex] : null;

  return (
    <div ref={gridBox}>
      {(
        <SetBar
          sets={sets}
          counts={setCounts}
          activeId={activeSetId}
          onChoose={chooseSet}
          ready={setsReady}
          dragging={dragging}
          onDropPhotos={dropOn}
          ops={setOps}
        />
      )}
      {anyMarks && (
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t("gallery.photos.marksLabel")}>
          {FILTERS.filter((f) => f === "all" || counts[f] > 0).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={shown === f}
              onClick={() => {
                setFilter(f);
                lastPicked.current = null;
              }}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                shown === f
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-foreground hover:border-foreground/40"
              }`}
            >
              {f !== "all" && f !== "none" && <span aria-hidden className={`size-2 rounded-full ${MARK_DOT[f]}`} />}
              {t(`gallery.photos.mark.${f}`)}
              <span className="tabular-nums opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
      )}

      <div
        className={
          selecting
            ? "sticky top-12 z-20 -mx-4 border-b border-border bg-background/95 px-4 py-2 backdrop-blur sm:-mx-8 sm:px-8 lg:top-0 lg:-mx-10 lg:px-10"
            : ""
        }
      >
        <form
          action={action}
          className={
            selecting
              ? "flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2"
              : "flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
          }
        >
          <input type="hidden" name="galleryId" value={galleryId} />
          {picked.map((p) => (
            <input key={p.id} type="hidden" name="photo" value={p.id} />
          ))}

          {selecting ? (
            <>
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-sm font-semibold tabular-nums" aria-live="polite">
                  {t("gallery.photos.selected", { n })}
                </span>
                {n < photos.length && (
                  <button type="button" className={LINK} onClick={() => setChosen(new Set(photos.map((p) => p.id)))}>
                    {t("gallery.photos.selectAll")}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {/* Keyed: without it React would turn the Delete button into the
                    submit button during its own click, and the click would send
                    the form before the question was asked. */}
                {armed && n > 0 ? (
                  <>
                    <button key="yes" type="submit" disabled={busy} className={SMALL_DANGER}>
                      {t(n === 1 ? "gallery.photos.deleteConfirmOne" : "gallery.photos.deleteConfirmMany", { n })}
                    </button>
                    <button key="no" type="button" disabled={busy} className={SMALL_QUIET} onClick={() => setArmed(false)}>
                      {t("common.cancel")}
                    </button>
                  </>
                ) : (
                  <>
                    {detailsReady && (
                      <button key="hide" type="button" disabled={busy} className={SMALL_QUIET} onClick={hideChosen}>
                        {t(anyShown ? "gallery.photos.hideN" : "gallery.photos.showN", { n })}
                      </button>
                    )}
                    <button
                      key="send"
                      type="button"
                      disabled={busy}
                      aria-expanded={sending}
                      className={sending ? SMALL_QUIET : SMALL_MAIN}
                      onClick={() => {
                        setSettingSet(false);
                        setSending((v) => !v);
                      }}
                    >
                      {t(isClient ? "gallery.photos.publish" : "gallery.photos.move")}
                    </button>
                    {sets.length > 1 && (
                      <button
                        key="toset"
                        type="button"
                        disabled={busy}
                        aria-expanded={settingSet}
                        className={SMALL_QUIET}
                        onClick={() => {
                          setSending(false);
                          setSettingSet((v) => !v);
                        }}
                      >
                        <Layers aria-hidden className="size-3.5" />
                        {t("gallery.sets.moveTo")}
                      </button>
                    )}
                    <button
                      key="delete"
                      type="button"
                      disabled={busy}
                      className={SMALL_DANGER}
                      onClick={() => {
                        setSending(false);
                        setArmed(true);
                      }}
                    >
                      {t("gallery.photos.delete")}
                    </button>
                    <button key="done" type="button" className={SMALL_QUIET} onClick={stop}>
                      {t("gallery.photos.selectNone")}
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <p className="min-w-0 text-sm text-muted-foreground">{t("gallery.photos.gridHint")}</p>
          )}
        </form>

        {selecting && settingSet && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("gallery.sets.moveNTo", { n })}>
            <span className="mr-1 text-sm text-muted-foreground">{t("gallery.sets.moveNTo", { n })}</span>
            {sets
              .filter((x) => x.id !== activeSetId)
              .map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={`${SMALL} border border-border text-foreground hover:border-foreground/40`}
                  onClick={async () => {
                    const error = await moveToSet(
                      picked.map((p) => p.id),
                      x.id,
                    );
                    if (!error) stop();
                  }}
                >
                  {x.label}
                </button>
              ))}
          </div>
        )}

        {selecting && sending && (
          <SendForm
            key={kind}
            action={send}
            pending={sendPending}
            galleryId={galleryId}
            galleryTitle={galleryTitle}
            isClient={isClient}
            picked={picked.map((p) => p.id)}
            albums={albums}
            categories={categories}
            onCancel={() => setSending(false)}
          />
        )}
      </div>

      <p role={error || (setNote && !setNote.ok) ? "alert" : "status"} className="mt-2 min-h-5 text-sm">
        {setNote && !error && (
          <span className={`flex items-start gap-1.5 ${setNote.ok ? "text-muted-foreground" : "text-destructive"}`}>
            {setNote.ok ? (
              <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{setNote.text}</span>
          </span>
        )}
        {error && (
          <span className="flex items-start gap-2 text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{t(`errors.${error}`)}</span>
          </span>
        )}
        {moved && !selecting && (
          <span className="flex flex-wrap items-start gap-x-1.5 text-muted-foreground">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {[
                t(
                  isClient
                    ? moved.done === 1
                      ? "gallery.photos.publishedOne"
                      : "gallery.photos.publishedMany"
                    : moved.done === 1
                      ? "gallery.photos.movedOne"
                      : "gallery.photos.movedMany",
                  { n: moved.done ?? 0, album: moved.to?.title ?? "" },
                ),
                moved.skipped ? t("gallery.photos.alreadyThere", { n: moved.skipped }) : "",
              ]
                .filter(Boolean)
                .join(", ")}
            </span>
            {moved.to && (
              <Link href={moved.to.href} className="font-medium text-foreground underline underline-offset-4">
                {t("gallery.photos.openAlbum")}
              </Link>
            )}
          </span>
        )}
        {done > 0 && !selecting && (
          <span className="flex items-start gap-1.5 text-muted-foreground">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{t(done === 1 ? "gallery.photos.deletedOne" : "gallery.photos.deletedMany", { n: done })}</span>
          </span>
        )}
        {selecting && !error && !setNote && <span className="text-muted-foreground">{t("gallery.photos.selectHint")}</span>}
      </p>

      <ul className="mt-2 grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 sm:gap-x-3 lg:grid-cols-5 2xl:grid-cols-6">
        {photos.map((photo, index) => {
          const on = chosen.has(photo.id);
          const isOpen = photo.id === openId;
          const rows = detailRows(photo, galleryTitle, t, locale);
          return (
            <li key={photo.id} className="min-w-0">
              <div
                draggable={sets.length > 1}
                onDragStart={(e) => startDrag(e, photo)}
                onDragEnd={endDrag}
                className={`relative overflow-hidden rounded-lg ring-1 ${
                  on ? "ring-2 ring-accent-warm" : isOpen ? "ring-2 ring-foreground" : "ring-border"
                }`}
              >
                <button
                  type="button"
                  aria-label={selecting ? photo.name : t("gallery.photos.panel.open", { name: photo.name })}
                  aria-pressed={selecting ? on : undefined}
                  onClick={(e) => {
                    if (selecting) pick(index, e.shiftKey);
                    else if (e.shiftKey) pick(index, false);
                    else setOpenId(photo.id);
                  }}
                  className="block w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <PhotoFrame
                    ladder={photo.ladder}
                    thumbhash={photo.thumbhash}
                    alt={photo.name}
                    sizes="(min-width: 1536px) 14vw, (min-width: 1024px) 17vw, (min-width: 640px) 23vw, 31vw"
                    className={`aspect-square w-full transition ${on ? "scale-[0.94] rounded-md" : ""} ${photo.hidden ? "opacity-40" : ""}`}
                  />
                </button>

                {/* The selector: always there, in the top-left corner. */}
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={t("gallery.photos.choose", { name: photo.name })}
                  onClick={(e) => {
                    e.stopPropagation();
                    pick(index, e.shiftKey);
                  }}
                  className="absolute left-1 top-1 z-10 grid size-8 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring"
                >
                  <span
                    aria-hidden
                    className={`grid size-5 place-items-center rounded-full border-2 shadow-[0_0_0_1px_rgba(0,0,0,.35)] transition ${
                      on ? "border-accent-warm bg-accent-warm text-white" : "border-white bg-black/25 hover:bg-black/45"
                    }`}
                  >
                    {on && <Check className="size-3" strokeWidth={3} />}
                  </span>
                </button>

                {!selecting && (
                  <PhotoActions
                    photo={photo}
                    isClient={isClient}
                    detailsReady={detailsReady}
                    link={linkOf(photo)}
                    galleryTitle={galleryTitle}
                    details={detailsText(rows)}
                    albums={albums}
                    categories={categories}
                    places={places}
                    placed={placedOf(photo.id)}
                    counts={placeCounts}
                    onToggle={(place, isOn) => toggle(photo.id, place, isOn)}
                    onOpenDetails={() => setOpenId(photo.id)}
                    ops={ops}
                    sets={sets}
                    setId={setOf(photo)}
                  />
                )}

                {photo.mark && (
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-black/70 px-1.5 py-1 text-[11px] font-medium leading-none text-white">
                    <span aria-hidden className={`size-1.5 rounded-full ${MARK_DOT[photo.mark]}`} />
                    {t(`gallery.photos.mark.${photo.mark}`)}
                  </span>
                )}
                {(photo.isCover || photo.hidden) && (
                  <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex gap-1">
                    {photo.hidden && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-1 text-[11px] font-medium leading-none text-white">
                        <EyeOff aria-hidden className="size-3" />
                        {t("gallery.photos.hidden")}
                      </span>
                    )}
                    {photo.isCover && (
                      <span className="rounded-md bg-black/70 px-1.5 py-1 text-[11px] font-medium leading-none text-white">
                        {t("gallery.photos.cover")}
                      </span>
                    )}
                  </span>
                )}
              </div>
              <p className="mt-1.5 truncate text-xs text-muted-foreground" title={photo.name}>
                {photo.name}
              </p>
              {photo.publishedIn && (
                <p className="truncate text-xs text-foreground" title={photo.publishedIn}>
                  {t("gallery.photos.inAlbum", { album: photo.publishedIn })}
                </p>
              )}
              {(placedBy[photo.id]?.length ?? 0) > 0 && (
                <p
                  className="flex min-w-0 items-center gap-1 text-xs text-foreground"
                  title={(placedBy[photo.id] ?? []).map(placeName).join(", ")}
                >
                  <Star aria-hidden className="size-3 shrink-0 fill-accent-warm text-accent-warm" />
                  <span className="truncate">
                    <span className="sr-only">{t("gallery.photos.actions.shownOn")} </span>
                    {(placedBy[photo.id] ?? [])
                      .slice()
                      .sort((a, b) => places.findIndex((p) => p.id === a) - places.findIndex((p) => p.id === b))
                      .map(placeName)
                      .join(", ")}
                  </span>
                </p>
              )}
              {!selecting && !photo.isCover && (
                <form
                  action={async (f) => {
                    await setCover(f);
                    setCoverId(photo.id);
                  }}
                >
                  <input type="hidden" name="galleryId" value={galleryId} />
                  <input type="hidden" name="photo" value={photo.id} />
                  <PendingButton className="text-left text-[13px] text-accent-warm underline-offset-4 hover:underline disabled:opacity-60">
                    {t("gallery.photos.setCover")}
                  </PendingButton>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      {activeSetId && photos.length === 0 && (
        <p className="py-12 text-center text-sm text-muted-foreground">{t("gallery.sets.empty")}</p>
      )}

      {open && (
        <PhotoPanel
          photo={open}
          index={openIndex}
          total={photos.length}
          galleryTitle={galleryTitle}
          isClient={isClient}
          detailsReady={detailsReady}
          link={linkOf(open)}
          rows={detailRows(open, galleryTitle, t, locale)}
          tagOptions={tagOptions}
          albums={albums}
          categories={categories}
          places={places}
          placed={placedOf(open.id)}
          counts={placeCounts}
          onToggle={(place, isOn) => toggle(open.id, place, isOn)}
          ops={ops}
          sets={sets}
          setId={setOf(open)}
          onPrev={() => openIndex > 0 && setOpenId(photos[openIndex - 1].id)}
          onNext={() => openIndex < photos.length - 1 && setOpenId(photos[openIndex + 1].id)}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

/**
 * Where the chosen photos go: a new album (title and category) or one that
 * exists. One line on a wide screen, like a "Move to" in a file manager.
 */
function SendForm({
  action,
  pending,
  galleryId,
  galleryTitle,
  isClient,
  picked,
  albums,
  categories,
  onCancel,
}: {
  action: (form: FormData) => void;
  pending: boolean;
  galleryId: string;
  galleryTitle: string;
  isClient: boolean;
  picked: string[];
  albums: AlbumTarget[];
  categories: string[];
  onCancel: () => void;
}) {
  const { t } = useT();
  const [to, setTo] = useState<string>(isClient || albums.length === 0 ? "new" : albums[0].id);
  const n = picked.length;

  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
      <input type="hidden" name="galleryId" value={galleryId} />
      {picked.map((id) => (
        <input key={id} type="hidden" name="photo" value={id} />
      ))}
      <label className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
        <span className="whitespace-nowrap">{t("gallery.photos.to")}</span>
        <select name="to" value={to} onChange={(e) => setTo(e.target.value)} className={`${FIELD} max-w-64`}>
          <option value="new">{t("gallery.photos.newAlbum")}</option>
          {albums.length > 0 && (
            <optgroup label={t("gallery.photos.albums")}>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.category ? `${a.title} (${a.category})` : a.title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {to === "new" && (
        <>
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={isClient ? galleryTitle : ""}
            placeholder={t("gallery.photos.albumTitle")}
            aria-label={t("gallery.photos.albumTitle")}
            className={`${FIELD} w-48`}
          />
          <input
            name="category"
            required
            maxLength={40}
            list="studio-categories"
            defaultValue={categories[0] ?? ""}
            placeholder={t("gallery.photos.category")}
            aria-label={t("gallery.photos.category")}
            className={`${FIELD} w-36`}
          />
          <datalist id="studio-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </>
      )}
      <button type="submit" disabled={pending} className={SMALL_MAIN}>
        {t(isClient ? "gallery.photos.publishN" : "gallery.photos.moveN", { n })}
      </button>
      <button type="button" disabled={pending} className={SMALL_QUIET} onClick={onCancel}>
        {t("common.cancel")}
      </button>
      {isClient && <p className="basis-full text-xs text-muted-foreground">{t("gallery.photos.publishHint")}</p>}
    </form>
  );
}
