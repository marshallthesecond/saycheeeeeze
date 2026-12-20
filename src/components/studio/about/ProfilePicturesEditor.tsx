"use client";

// The About me page of the Studio: the profile pictures that take turns at
// the top of the About page, and the album new ones are uploaded into.
//
// The list is edited here and saved as a whole with Save (live at once).
// Choose a picture to set the point the page crops around, move it or remove
// it; tiles can also be dragged into a new order on a computer. Pictures come
// from any album, published or not ("Add pictures"), or straight from the
// upload album below.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, ImagePlus, Plus, Trash2, X } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { blurStyle } from "@/src/lib/ladder";
import { bunnyUrl } from "@/src/lib/bunny-url";
import type { ProfilePhoto } from "@/src/lib/studio/profile";
import { createAboutAlbum, listProfileChoices, saveProfilePictures } from "@/src/app/studio/about-actions";
import { BUTTON_PRIMARY, BUTTON_QUIET, Section } from "../fields";

interface Item {
  photo: ProfilePhoto;
  x: number;
  y: number;
}

export interface UploadAlbum {
  id: string;
  /** Its page in the Studio. */
  href: string;
  published: boolean;
}

/** What Save would send, to tell whether anything changed. */
const keyOf = (items: Item[]) => JSON.stringify(items.map((i) => [i.photo.id, i.x, i.y]));

const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));

function Thumb({ photo, position, sizes, className = "" }: { photo: ProfilePhoto; position?: string; sizes: string; className?: string }) {
  return (
    <PhotoFrame
      ladder={photo.ladder}
      src={photo.ladder ? undefined : bunnyUrl(photo.path)}
      thumbhash={photo.thumbhash}
      alt=""
      sizes={sizes}
      position={position}
      className={className}
      imgClassName="absolute inset-0 h-full w-full select-none object-cover [-webkit-user-drag:none]"
    />
  );
}

export default function ProfilePicturesEditor({
  initial,
  builtIn,
  max,
  album,
  albumPhotos,
  upload,
  albumBlocked,
}: {
  /** The list as saved. */
  initial: Item[];
  /** The pictures in the code, shown while none are saved. */
  builtIn: string[];
  max: number;
  /** The upload album, once it exists. */
  album: UploadAlbum | null;
  /** Its finished photos, in its order. */
  albumPhotos: ProfilePhoto[];
  /** The upload panel for it, rendered by the page. */
  upload: React.ReactNode;
  /** Another gallery already has the upload album's address. */
  albumBlocked: boolean;
}) {
  const { t } = useT();
  const [items, setItems] = useState<Item[]>(initial);
  const [saved, setSaved] = useState<Item[]>(initial);
  const [selected, setSelected] = useState<string | null>(initial[0]?.photo.id ?? null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const dirty = keyOf(items) !== keyOf(saved);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const change = (next: Item[]) => {
    setItems(next);
    setMessage(null);
  };

  const inList = new Set(items.map((i) => i.photo.id));
  const room = max - items.length;

  const add = (photos: ProfilePhoto[]) => {
    const fresh = photos.filter((p) => !inList.has(p.id)).slice(0, Math.max(0, room));
    if (fresh.length === 0) return;
    change([...items, ...fresh.map((photo) => ({ photo, x: 50, y: 50 }))]);
    setSelected(fresh[0].id);
  };

  const move = (id: string, to: number) => {
    const from = items.findIndex((i) => i.photo.id === id);
    if (from < 0 || to < 0 || to >= items.length || to === from) return;
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    change(next);
  };

  const remove = (id: string) => {
    const at = items.findIndex((i) => i.photo.id === id);
    const next = items.filter((i) => i.photo.id !== id);
    change(next);
    setSelected(next[Math.min(at, next.length - 1)]?.photo.id ?? null);
  };

  const setFocus = (id: string, x: number, y: number) =>
    change(items.map((i) => (i.photo.id === id ? { ...i, x: clamp(x), y: clamp(y) } : i)));

  const save = async () => {
    setSaving(true);
    setMessage(null);
    const res = await saveProfilePictures(items.map((i) => ({ photo: i.photo.id, x: i.x, y: i.y })));
    setSaving(false);
    if (res.ok) {
      setSaved(items);
      setMessage({ ok: true, text: t(items.length ? "about.pictures.saved" : "about.pictures.savedEmpty") });
    } else {
      setMessage({ ok: false, text: t(`about.errors.${res.error}`, { max }) });
    }
  };

  const discard = () => {
    setItems(saved);
    setMessage(null);
    if (!saved.some((i) => i.photo.id === selected)) setSelected(saved[0]?.photo.id ?? null);
  };

  const current = items.find((i) => i.photo.id === selected) ?? null;
  const currentAt = current ? items.indexOf(current) : -1;

  return (
    <div className="mt-6 grid gap-5">
      <Section title={t("about.pictures.title")} blurb={t("about.pictures.blurb")}>
        {items.length === 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-foreground/4 p-3">
            <ul className="flex gap-1.5" aria-label={t("about.pictures.builtInLabel")}>
              {builtIn.map((src) => (
                <li key={src} className="relative h-14 w-11 overflow-hidden rounded-sm bg-foreground/6">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                </li>
              ))}
            </ul>
            <p className="min-w-0 flex-1 basis-56 text-[13px] text-muted-foreground">
              {t("about.pictures.builtIn", { n: builtIn.length })}
            </p>
          </div>
        )}

        {items.length > 0 && (
          <ol className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-label={t("about.pictures.title")}>
            {items.map((item, i) => {
              const on = item.photo.id === selected;
              return (
                <li
                  key={item.photo.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/x-profile-picture", item.photo.id);
                    setDragging(item.photo.id);
                  }}
                  onDragEnd={() => setDragging(null)}
                  onDragOver={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                  }}
                  onDrop={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    move(dragging, i);
                    setDragging(null);
                  }}
                  className={dragging === item.photo.id ? "opacity-40" : undefined}
                >
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={t("about.pictures.number", { n: i + 1 })}
                    onClick={() => setSelected(item.photo.id)}
                    className={`relative block w-full overflow-hidden rounded-md outline-none transition focus-visible:ring-2 focus-visible:ring-ring ${
                      on ? "ring-2 ring-accent-warm" : "ring-1 ring-border hover:ring-foreground/40"
                    }`}
                  >
                    <Thumb photo={item.photo} position={`${item.x}% ${item.y}%`} sizes="(min-width: 640px) 120px, 22vw" className="aspect-[3/4] w-full" />
                    <span className="absolute left-1 top-1 rounded-sm bg-black/65 px-1 text-[11px] font-semibold leading-4 text-white tabular-nums">
                      {i + 1}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Picker max={max} room={room} inList={inList} firstAlbumId={album?.id} onAdd={add} />
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {room > 0 ? t("about.pictures.count", { n: items.length, max }) : t("about.pictures.full", { max })}
          </span>
        </div>

        {current && (
          <FocusPanel
            key={current.photo.id}
            item={current}
            index={currentAt}
            total={items.length}
            onFocus={(x, y) => setFocus(current.photo.id, x, y)}
            onMove={(to) => move(current.photo.id, to)}
            onRemove={() => remove(current.photo.id)}
          />
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-border pt-4">
          <p role={message && !message.ok ? "alert" : "status"} className="mr-auto min-h-5 text-sm">
            {message?.ok === false && (
              <span className="flex items-start gap-2 text-destructive">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>{message.text}</span>
              </span>
            )}
            {message?.ok && (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Check aria-hidden className="size-4 shrink-0" />
                {message.text}
              </span>
            )}
            {!message && dirty && <span className="text-muted-foreground">{t("about.pictures.unsaved")}</span>}
          </p>
          {dirty && (
            <button type="button" className={BUTTON_QUIET} onClick={discard} disabled={saving}>
              {t("about.pictures.discard")}
            </button>
          )}
          <button type="button" className={BUTTON_PRIMARY} onClick={save} disabled={!dirty || saving}>
            {saving ? t("about.pictures.saving") : t("about.pictures.save")}
          </button>
        </div>
      </Section>

      <UploadSection
        album={album}
        photos={albumPhotos}
        upload={upload}
        blocked={albumBlocked}
        inList={inList}
        room={room}
        onAdd={(p) => add([p])}
      />
    </div>
  );
}

/**
 * The chosen picture: the whole photo to tap where the face is, the two crops
 * the page makes of it, and moving or removing it.
 */
function FocusPanel({
  item,
  index,
  total,
  onFocus,
  onMove,
  onRemove,
}: {
  item: Item;
  index: number;
  total: number;
  onFocus: (x: number, y: number) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const { photo } = item;
  const position = `${item.x}% ${item.y}%`;

  const onPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onFocus(((e.clientX - box.left) / box.width) * 100, ((e.clientY - box.top) / box.height) * 100);
  };

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    onFocus(item.x + m[0], item.y + m[1]);
  };

  return (
    <div className="mt-4 flex flex-col gap-4 rounded-lg bg-foreground/4 p-3 sm:flex-row sm:items-start sm:p-4">
      <div className="w-full max-w-60 shrink-0 self-center sm:self-start">
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("about.pictures.focus", { n: index + 1 })}
          aria-valuetext={`${item.x}%, ${item.y}%`}
          aria-valuenow={item.x}
          aria-valuemin={0}
          aria-valuemax={100}
          onPointerDown={onPoint}
          onPointerMove={(e) => {
            if (e.buttons === 1) onPoint(e);
          }}
          onKeyDown={onKey}
          className="relative cursor-crosshair touch-none overflow-hidden rounded-md ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
          // The photo's own shape, so a point is a point on the photo.
          style={{
            aspectRatio: photo.width && photo.height ? `${photo.width} / ${photo.height}` : "3 / 4",
            ...blurStyle(photo.thumbhash),
          }}
        >
          <Thumb photo={photo} sizes="240px" className="h-full w-full" />
          <span
            aria-hidden
            className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.5)]"
            style={{ left: `${item.x}%`, top: `${item.y}%` }}
          />
        </div>
        <p className="mt-1.5 text-[13px] text-muted-foreground">{t("about.pictures.focusHint")}</p>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {/* The shapes the About page gives it, measured there: about 126 by 238
            on a phone, 256 by 371 to 304 by 360 on a computer. */}
        <div className="flex items-end gap-3">
          <figure className="w-16 shrink-0">
            <Thumb photo={photo} position={position} sizes="64px" className="aspect-[8/15] w-full rounded-sm ring-1 ring-border" />
            <figcaption className="mt-1 text-xs text-muted-foreground">{t("about.pictures.phone")}</figcaption>
          </figure>
          <figure className="w-28 shrink-0">
            <Thumb photo={photo} position={position} sizes="112px" className="aspect-[3/4] w-full rounded-sm ring-1 ring-border" />
            <figcaption className="mt-1 text-xs text-muted-foreground">{t("about.pictures.computer")}</figcaption>
          </figure>
        </div>
        <p className="truncate text-[13px] text-muted-foreground">
          {[photo.fileName, photo.album].filter(Boolean).join(", ")}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON_QUIET} onClick={() => onMove(index - 1)} disabled={index <= 0}>
            <ArrowLeft aria-hidden className="size-4" />
            {t("about.pictures.earlier")}
          </button>
          <button type="button" className={BUTTON_QUIET} onClick={() => onMove(index + 1)} disabled={index >= total - 1}>
            {t("about.pictures.later")}
            <ArrowRight aria-hidden className="size-4" />
          </button>
          <button type="button" className={BUTTON_QUIET} onClick={onRemove}>
            <Trash2 aria-hidden className="size-4" />
            {t("about.pictures.remove")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Add pictures": every finished photo in the albums, choose one or more. */
function Picker({
  max,
  room,
  inList,
  firstAlbumId,
  onAdd,
}: {
  max: number;
  room: number;
  inList: Set<string>;
  firstAlbumId?: string;
  onAdd: (photos: ProfilePhoto[]) => void;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<ProfilePhoto[] | "loading" | "failed">("loading");
  const [picked, setPicked] = useState<string[]>([]);

  const open = async () => {
    setPicked([]);
    dialog.current?.showModal();
    // Fresh each time: photos uploaded since show up.
    if (!Array.isArray(choices)) setChoices("loading");
    const res = await listProfileChoices(firstAlbumId);
    setChoices(Array.isArray(res) ? res : "failed");
  };

  const close = () => dialog.current?.close();

  const albums = Array.isArray(choices)
    ? choices.reduce<Map<string, ProfilePhoto[]>>((acc, p) => acc.set(p.albumId, [...(acc.get(p.albumId) ?? []), p]), new Map())
    : null;

  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < room ? [...cur, id] : cur));

  const confirm = () => {
    if (!Array.isArray(choices)) return;
    const byId = new Map(choices.map((p) => [p.id, p]));
    onAdd(picked.map((id) => byId.get(id)).filter((p): p is ProfilePhoto => Boolean(p)));
    close();
  };

  return (
    <>
      <button type="button" className={BUTTON_QUIET} onClick={open} disabled={room <= 0}>
        <Plus aria-hidden className="size-4" />
        {t("about.pictures.add")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="profile-picker-title"
        className="m-auto max-h-[85dvh] w-[min(56rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-foreground backdrop:bg-black/60"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0">
              <h2 id="profile-picker-title" className="text-base font-semibold">
                {t("about.pick.title")}
              </h2>
              <p className="text-[13px] text-muted-foreground">{t("about.pick.hint")}</p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t("about.pick.close")}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {choices === "loading" && <p className="text-sm text-muted-foreground">{t("about.pick.loading")}</p>}
            {choices === "failed" && <p className="text-sm text-destructive">{t("about.errors.failed")}</p>}
            {albums && albums.size === 0 && <p className="text-sm text-muted-foreground">{t("about.pick.none")}</p>}
            {albums &&
              [...albums.values()].map((photos) => (
                <section key={photos[0].albumId} className="mb-5 last:mb-0">
                  <h3 className="mb-2 flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <span className="truncate">{photos[0].album}</span>
                    {!photos[0].albumPublished && (
                      <span className="shrink-0 whitespace-nowrap rounded-sm bg-foreground/8 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {t("about.pick.notOnSite")}
                      </span>
                    )}
                  </h3>
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                    {photos.map((p) => {
                      const added = inList.has(p.id);
                      const on = picked.includes(p.id);
                      const full = !on && picked.length >= room;
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            aria-pressed={added || on}
                            aria-label={added ? `${p.fileName}, ${t("about.pick.added")}` : p.fileName}
                            disabled={added || full}
                            onClick={() => toggle(p.id)}
                            className={`relative block w-full overflow-hidden rounded-md transition disabled:cursor-not-allowed ${
                              on ? "ring-2 ring-accent-warm" : "ring-1 ring-border hover:opacity-90"
                            } ${added ? "opacity-45" : full ? "opacity-70" : ""}`}
                          >
                            <Thumb photo={p} sizes="(min-width: 1024px) 140px, 30vw" className="aspect-square w-full" />
                            {(on || added) && (
                              <span className="absolute right-1 top-1 inline-flex size-5 items-center justify-center rounded-full bg-accent-warm text-white">
                                <Check aria-hidden className="size-3" strokeWidth={3} />
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-border px-4 py-3">
            <span className="mr-auto text-[13px] text-muted-foreground tabular-nums">
              {t("about.pick.room", { n: Math.max(0, room - picked.length), max })}
            </span>
            <button type="button" className={BUTTON_QUIET} onClick={close}>
              {t("about.pick.cancel")}
            </button>
            <button type="button" className={BUTTON_PRIMARY} onClick={confirm} disabled={picked.length === 0}>
              {picked.length ? t("about.pick.addN", { n: picked.length }) : t("about.upload.add")}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

/** New pictures: uploaded into the upload album, then added from its strip. */
function UploadSection({
  album,
  photos,
  upload,
  blocked,
  inList,
  room,
  onAdd,
}: {
  album: UploadAlbum | null;
  photos: ProfilePhoto[];
  upload: React.ReactNode;
  blocked: boolean;
  inList: Set<string>;
  room: number;
  onAdd: (photo: ProfilePhoto) => void;
}) {
  const { t } = useT();
  const router = useRouter();
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const make = async () => {
    setMaking(true);
    setError(null);
    const res = await createAboutAlbum();
    if (res.ok) {
      router.refresh();
    } else {
      setMaking(false);
      setError(t(`about.errors.${res.error}`));
    }
  };

  return (
    <Section title={t("about.upload.title")} blurb={t("about.upload.blurb")}>
      {!album ? (
        <div className="flex flex-col items-start gap-2">
          <button type="button" className={BUTTON_PRIMARY} onClick={make} disabled={making || blocked}>
            <ImagePlus aria-hidden className="size-4" />
            {t("about.upload.setUp")}
          </button>
          <p role={error || blocked ? "alert" : undefined} className="text-[13px] text-muted-foreground">
            {error || blocked ? (
              <span className="text-destructive">{error ?? t("about.errors.slugTaken")}</span>
            ) : (
              t("about.upload.setUpHint")
            )}
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {album.published && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-500/12 px-3 py-2 text-[13px] text-amber-200">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t("about.upload.published")}
            </p>
          )}
          {upload}
          {photos.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">{t("about.upload.inAlbum")}</h3>
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {photos.map((p) => {
                  const used = inList.has(p.id);
                  return (
                    <li key={p.id} className="flex min-w-0 flex-col gap-1.5">
                      <Thumb photo={p} sizes="(min-width: 640px) 120px, 30vw" className={`aspect-[3/4] w-full rounded-md ring-1 ring-border ${used ? "opacity-60" : ""}`} />
                      <button
                        type="button"
                        onClick={() => onAdd(p)}
                        disabled={used || room <= 0}
                        aria-label={used ? `${p.fileName}, ${t("about.upload.inUse")}` : `${t("about.upload.add")}: ${p.fileName}`}
                        className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-md bg-foreground/6 px-2 text-[13px] font-medium transition hover:bg-foreground/12 disabled:cursor-default disabled:bg-transparent disabled:text-muted-foreground"
                      >
                        {used ? <Check aria-hidden className="size-3.5" /> : <Plus aria-hidden className="size-3.5" />}
                        {used ? t("about.upload.inUse") : t("about.upload.add")}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <Link href={album.href} className="justify-self-start text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">
            {t("about.upload.openAlbum")}
          </Link>
        </div>
      )}
    </Section>
  );
}
