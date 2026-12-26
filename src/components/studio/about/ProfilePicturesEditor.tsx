"use client";

// The About me page of the Studio: the profile pictures that take turns at
// the top of the About page, and the album new ones are uploaded into.
//
// Redesigned 2026-12-26 (Marshall: the same photo was on screen four times,
// as a tile, a tap-to-focus copy and two crop previews). Now each photo is on
// screen once:
//   - the stage: the chosen picture in the About page's frame, the rest of
//     the photo dimmed around it. Drag the photo to frame it. One frame for
//     phones and computers (2:3, between the page's two shapes).
//   - the row: the others, in order. The chosen one's place is an empty slot
//     with its number; picking another makes the two trade places, gliding
//     between the row and the stage where the browser can (view transitions).
//   - Preview plays them in turn in the frame, as visitors see them.
// 2026-12-26, later: no standing hints that warn about nothing (a photo that
// already fits the frame just doesn't move); the four buttons on one line,
// level with the stage's bottom, Re-centre and Remove as icons; the upload
// section's explanation behind a "?".
// The list is saved as a whole with Save (live at once). Pictures come from
// any album, published or not ("+"), or from the upload album below.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, ArrowRight, Check, CircleAlert, ImagePlus, LocateFixed, Play, Plus, Square, Trash2, X } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { bunnyUrl } from "@/src/lib/bunny-url";
import type { ProfilePhoto } from "@/src/lib/studio/profile";
import { createAboutAlbum, listProfileChoices, saveProfilePictures } from "@/src/app/studio/about-actions";
import { BUTTON_PRIMARY, BUTTON_QUIET, Section } from "../fields";
import HelpTip from "../HelpTip";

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

/**
 * The frame's shape, width over height. The About page's portrait measures
 * about 0.53 on a phone and 0.69 to 0.84 on a computer; 2:3 sits between, and
 * the point framed here stays in view in both (object-position keeps the same
 * point of the photo at the same point of the frame).
 */
const FRAME = 2 / 3;
/** Preview: a little quicker than the page's 4 seconds. */
const PLAY_MS = 2500;

/** The stage's small buttons: one line of four in a 17rem column. */
const TOOL =
  "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-foreground/6 px-2.5 text-[13px] font-semibold text-foreground transition " +
  "hover:bg-foreground/12 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** Icon only: square. */
const TOOL_ICON = `${TOOL} w-9 px-0`;

/** What Save would send, to tell whether anything changed. */
const keyOf = (items: Item[]) => JSON.stringify(items.map((i) => [i.photo.id, i.x, i.y]));

const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));

/** One name per photo, on whichever element shows it: the row or the stage. */
const glideName = (id: string) => `pp-${id}`;

/**
 * Runs a change as a view transition where the browser has them, so a photo
 * glides between the row and the stage instead of jumping. Not with Reduce
 * Motion on.
 */
function glide(change: () => void) {
  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof document === "undefined" || typeof document.startViewTransition !== "function" || reduce) {
    change();
    return;
  }
  document.startViewTransition(() => flushSync(change));
}

/**
 * The photo's size against the frame, in percent of the frame: it covers the
 * frame, and overflows it along one side (ox, oy) by how much it can move.
 */
function geometry(photo: ProfilePhoto) {
  const ratio = photo.width && photo.height ? photo.width / photo.height : 3 / 4;
  const wide = ratio > FRAME;
  const w = wide ? (ratio / FRAME) * 100 : 100;
  const h = wide ? 100 : (FRAME / ratio) * 100;
  return { w, h, ox: w - 100, oy: h - 100 };
}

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
  const picker = useRef<PickerHandle>(null);
  const [items, setItems] = useState<Item[]>(initial);
  const [saved, setSaved] = useState<Item[]>(initial);
  const [selected, setSelected] = useState<string | null>(initial[0]?.photo.id ?? null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const dirty = keyOf(items) !== keyOf(saved);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Preview: the next picture every PLAY_MS, round and round.
  useEffect(() => {
    if (!playing || items.length < 2) return;
    const timer = window.setInterval(() => {
      glide(() =>
        setSelected((cur) => {
          const at = items.findIndex((i) => i.photo.id === cur);
          return items[(at + 1) % items.length].photo.id;
        }),
      );
    }, PLAY_MS);
    return () => window.clearInterval(timer);
  }, [playing, items]);

  const change = (next: Item[]) => {
    setItems(next);
    setMessage(null);
  };

  const inList = new Set(items.map((i) => i.photo.id));
  const room = max - items.length;

  const select = (id: string) => {
    setPlaying(false);
    if (id !== selected) glide(() => setSelected(id));
  };

  const add = (photos: ProfilePhoto[]) => {
    const fresh = photos.filter((p) => !inList.has(p.id)).slice(0, Math.max(0, room));
    if (fresh.length === 0) return;
    setPlaying(false);
    glide(() => {
      change([...items, ...fresh.map((photo) => ({ photo, x: 50, y: 50 }))]);
      setSelected(fresh[0].id);
    });
  };

  const move = (id: string, to: number) => {
    const from = items.findIndex((i) => i.photo.id === id);
    if (from < 0 || to < 0 || to >= items.length || to === from) return;
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    glide(() => change(next));
  };

  const remove = (id: string) => {
    setPlaying(false);
    const at = items.findIndex((i) => i.photo.id === id);
    const next = items.filter((i) => i.photo.id !== id);
    glide(() => {
      change(next);
      setSelected(next[Math.min(at, next.length - 1)]?.photo.id ?? null);
    });
  };

  const setFrame = (id: string, x: number, y: number) =>
    change(items.map((i) => (i.photo.id === id ? { ...i, x: clamp(x), y: clamp(y) } : i)));

  const save = async () => {
    setPlaying(false);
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
    setPlaying(false);
    glide(() => {
      setItems(saved);
      setMessage(null);
      if (!saved.some((i) => i.photo.id === selected)) setSelected(saved[0]?.photo.id ?? null);
    });
  };

  const current = items.find((i) => i.photo.id === selected) ?? null;
  const currentAt = current ? items.indexOf(current) : -1;
  const shape = current ? geometry(current.photo) : null;
  // A photo the frame's own shape has nothing to move.
  const fits = shape !== null && shape.ox < 0.5 && shape.oy < 0.5;

  // The row: every picture in order; the one on the stage leaves its number behind.
  const row = (
    <div className="sm:col-span-2 sm:row-start-2">
      <ol className="flex flex-wrap gap-2" aria-label={t("about.pictures.title")}>
        {items.map((item, i) => {
          const id = item.photo.id;
          const dragProps = {
            draggable: true,
            onDragStart: (e: React.DragEvent) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/x-profile-picture", id);
              setDragging(id);
            },
            onDragEnd: () => setDragging(null),
            onDragOver: (e: React.DragEvent) => {
              if (!dragging) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            },
            onDrop: (e: React.DragEvent) => {
              if (!dragging) return;
              e.preventDefault();
              move(dragging, i);
              setDragging(null);
            },
          };
          if (id === selected) {
            return (
              <li
                key={id}
                {...dragProps}
                data-photo={id}
                aria-current="true"
                className={`flex aspect-[2/3] w-14 items-center justify-center rounded-sm border border-dashed border-accent-warm/80 bg-accent-warm/8 sm:w-16 ${
                  dragging === id ? "opacity-40" : ""
                }`}
              >
                <span className="sr-only">{t("about.pictures.onStage", { n: i + 1 })}</span>
                <span aria-hidden className="text-sm font-semibold tabular-nums text-accent-warm">
                  {i + 1}
                </span>
              </li>
            );
          }
          return (
            <li key={id} {...dragProps} data-photo={id} className={dragging === id ? "opacity-40" : undefined}>
              <button
                type="button"
                aria-label={t("about.pictures.number", { n: i + 1 })}
                onClick={() => select(id)}
                className="relative block w-14 overflow-hidden rounded-sm outline-none ring-1 ring-border transition hover:ring-foreground/50 focus-visible:ring-2 focus-visible:ring-ring sm:w-16"
              >
                <span className="block" style={{ viewTransitionName: glideName(id) }}>
                  <Thumb photo={item.photo} position={`${item.x}% ${item.y}%`} sizes="64px" className="aspect-[2/3] w-full" />
                </span>
                <span className="absolute bottom-1 left-1 rounded-sm bg-black/65 px-1 text-[11px] font-semibold leading-4 text-white tabular-nums">
                  {i + 1}
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            aria-label={t("about.pictures.add")}
            title={t("about.pictures.add")}
            onClick={() => picker.current?.open()}
            disabled={room <= 0}
            className="flex aspect-[2/3] w-14 items-center justify-center rounded-sm border border-dashed border-border text-muted-foreground transition hover:border-foreground/50 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:w-16"
          >
            <Plus aria-hidden className="size-5" />
          </button>
        </li>
      </ol>
      <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
        {room > 0 ? t("about.pictures.count", { n: items.length, max }) : t("about.pictures.full", { max })}
      </p>
    </div>
  );

  return (
    <div className="mt-6 grid gap-5">
      <Section title={t("about.pictures.title")} blurb={t("about.pictures.blurb")}>
        {/* Phone: stage, row, then the details. Wider: stage and details side by side, the row under both. */}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_17rem] sm:gap-x-5">
          <div className="sm:col-start-1 sm:row-start-1">
            <Stage
              item={current}
              index={currentAt}
              playing={playing}
              onFrame={(x, y) => current && setFrame(current.photo.id, x, y)}
              onStop={() => setPlaying(false)}
              onAdd={() => picker.current?.open()}
              canAdd={room > 0}
            />
          </div>

          {items.length > 0 && row}

          {/* Its buttons sit level with the stage's bottom edge on a computer. */}
          <div className="flex min-w-0 flex-col gap-3 sm:col-start-2 sm:row-start-1 sm:pt-1">
            {current ? (
              <>
                <div className="min-w-0">
                  <p className="text-sm font-semibold tabular-nums">
                    {t("about.pictures.of", { n: currentAt + 1, total: items.length })}
                  </p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {[current.photo.fileName, current.photo.album].filter(Boolean).join(", ")}
                  </p>
                </div>
                <p className="text-[13px] leading-5 text-muted-foreground">
                  {playing ? t("about.pictures.playing") : t("about.pictures.stageHint")}
                </p>
                {items.length > 1 && (
                  <button
                    type="button"
                    aria-pressed={playing}
                    className={`${TOOL} self-start`}
                    onClick={() => setPlaying((p) => !p)}
                  >
                    {playing ? <Square aria-hidden className="size-3.5" /> : <Play aria-hidden className="size-4" />}
                    {playing ? t("about.pictures.stop") : t("about.pictures.preview")}
                  </button>
                )}
                <div className="mt-auto flex items-center gap-1.5 pt-1">
                  <button type="button" className={TOOL} onClick={() => move(current.photo.id, currentAt - 1)} disabled={currentAt <= 0}>
                    <ArrowLeft aria-hidden className="size-4" />
                    {t("about.pictures.earlier")}
                  </button>
                  <button
                    type="button"
                    className={TOOL}
                    onClick={() => move(current.photo.id, currentAt + 1)}
                    disabled={currentAt >= items.length - 1}
                  >
                    {t("about.pictures.later")}
                    <ArrowRight aria-hidden className="size-4" />
                  </button>
                  <button
                    type="button"
                    className={TOOL_ICON}
                    aria-label={t("about.pictures.recentre")}
                    title={t("about.pictures.recentre")}
                    onClick={() => setFrame(current.photo.id, 50, 50)}
                    disabled={fits || (current.x === 50 && current.y === 50)}
                  >
                    <LocateFixed aria-hidden className="size-4" />
                  </button>
                  <button
                    type="button"
                    className={TOOL_ICON}
                    aria-label={t("about.pictures.remove")}
                    title={t("about.pictures.remove")}
                    onClick={() => remove(current.photo.id)}
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-[13px] leading-5 text-muted-foreground">{t("about.pictures.builtIn", { n: builtIn.length })}</p>
                <ul className="flex gap-1.5" aria-label={t("about.pictures.builtInLabel")}>
                  {builtIn.map((src) => (
                    <li key={src} className="relative h-16 w-11 overflow-hidden rounded-sm bg-foreground/6">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>

        <Picker ref={picker} max={max} room={room} inList={inList} firstAlbumId={album?.id} onAdd={add} />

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
        photos={albumPhotos.filter((p) => !inList.has(p.id))}
        upload={upload}
        blocked={albumBlocked}
        room={room}
        onAdd={(p) => add([p])}
      />
    </div>
  );
}

/**
 * The chosen picture in the About page's frame. The whole photo hangs behind
 * the frame, dimmed where the page would cut it off; drag it (or use the
 * arrow keys) to choose what the frame shows. Lines in thirds while dragging.
 * Double-click puts it back in the middle.
 */
function Stage({
  item,
  index,
  playing,
  onFrame,
  onStop,
  onAdd,
  canAdd,
}: {
  item: Item | null;
  index: number;
  playing: boolean;
  onFrame: (x: number, y: number) => void;
  onStop: () => void;
  onAdd: () => void;
  canAdd: boolean;
}) {
  const { t } = useT();
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x0: number; y0: number; px: number; py: number; ox: number; oy: number } | null>(null);
  const [moving, setMoving] = useState(false);

  // The frame: centred, 2:3, the stage's height less a margin for the dimmed edges.
  const frameBox = "absolute left-1/2 top-1/2 h-[calc(100%-56px)] -translate-x-1/2 -translate-y-1/2 aspect-[2/3]";

  if (!item) {
    return (
      <div className="relative h-[300px] overflow-hidden rounded-md bg-black/60 sm:h-[360px]">
        <div aria-hidden className={`${frameBox} rounded-sm border border-dashed border-foreground/25`} />
        <div className="absolute inset-0 flex items-center justify-center">
          <button type="button" className={BUTTON_QUIET} onClick={onAdd} disabled={!canAdd}>
            <ImagePlus aria-hidden className="size-4" />
            {t("about.pictures.add")}
          </button>
        </div>
      </div>
    );
  }

  const g = geometry(item.photo);
  const left = -(item.x / 100) * g.ox;
  const top = -(item.y / 100) * g.oy;

  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    onStop();
    const box = frame.current?.getBoundingClientRect();
    if (!box) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x0: e.clientX, y0: e.clientY, px: item.x, py: item.y, ox: (g.ox / 100) * box.width, oy: (g.oy / 100) * box.height };
    setMoving(true);
  };
  const follow = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Dragging the photo right shows more of its left: the framed point moves left.
    const x = d.ox >= 1 ? d.px - ((e.clientX - d.x0) / d.ox) * 100 : d.px;
    const y = d.oy >= 1 ? d.py - ((e.clientY - d.y0) / d.oy) * 100 : d.py;
    onFrame(x, y);
  };
  const end = () => {
    drag.current = null;
    setMoving(false);
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    // Arrows move the photo, as dragging does.
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    onStop();
    // Only along the side the photo can move, as with dragging.
    onFrame(g.ox >= 0.5 ? item.x + m[0] : item.x, g.oy >= 0.5 ? item.y + m[1] : item.y);
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t("about.pictures.frame", { n: index + 1 })}
      aria-valuetext={`${item.x}%, ${item.y}%`}
      aria-valuenow={item.x}
      aria-valuemin={0}
      aria-valuemax={100}
      onPointerDown={start}
      onPointerMove={follow}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onFrame(50, 50)}
      onKeyDown={onKey}
      className={`relative h-[300px] touch-none select-none overflow-hidden rounded-md bg-black outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-[360px] ${
        moving ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      <div ref={frame} className={frameBox}>
        {/* Keyed: a new photo is a new frame (PhotoFrame's blur style differs per photo). */}
        <span
          key={item.photo.id}
          className="absolute block"
          style={{
            width: `${g.w}%`,
            height: `${g.h}%`,
            left: `${left}%`,
            top: `${top}%`,
            viewTransitionName: playing ? "pp-playing" : glideName(item.photo.id),
          }}
        >
          <Thumb photo={item.photo} sizes="(min-width: 640px) 480px, 100vw" className="h-full w-full" />
        </span>
      </div>
      {/* Dims everything outside the frame; black while previewing, as on the page. */}
      <div
        aria-hidden
        className={`pointer-events-none ${frameBox} transition-shadow duration-300 motion-reduce:transition-none ${playing ? "" : "outline outline-1 outline-white/70"}`}
        style={{ boxShadow: `0 0 0 100vmax rgba(0, 0, 0, ${playing ? 1 : 0.62})` }}
      >
        {moving && (
          <>
            <span className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
            <span className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
            <span className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
            <span className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
          </>
        )}
      </div>
    </div>
  );
}

interface PickerHandle {
  open: () => void;
}

/** "Add pictures": every finished photo in the albums, choose one or more. */
function Picker({
  ref,
  max,
  room,
  inList,
  firstAlbumId,
  onAdd,
}: {
  ref: React.Ref<PickerHandle>;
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

  useImperativeHandle(ref, () => ({
    open: async () => {
      setPicked([]);
      dialog.current?.showModal();
      // Fresh each time: photos uploaded since show up.
      if (!Array.isArray(choices)) setChoices("loading");
      const res = await listProfileChoices(firstAlbumId);
      setChoices(Array.isArray(res) ? res : "failed");
    },
  }));

  const close = () => dialog.current?.close();

  const albums = Array.isArray(choices)
    ? choices.reduce<Map<string, ProfilePhoto[]>>((acc, p) => acc.set(p.albumId, [...(acc.get(p.albumId) ?? []), p]), new Map())
    : null;

  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < room ? [...cur, id] : cur));

  const confirm = () => {
    if (!Array.isArray(choices)) return;
    const byId = new Map(choices.map((p) => [p.id, p]));
    close();
    onAdd(picked.map((id) => byId.get(id)).filter((p): p is ProfilePhoto => Boolean(p)));
  };

  return (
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
  );
}

/**
 * New pictures: uploaded into the upload album, then added from it. Only the
 * ones not in the list yet are shown here, so no photo is on the page twice.
 */
function UploadSection({
  album,
  photos,
  upload,
  blocked,
  room,
  onAdd,
}: {
  album: UploadAlbum | null;
  /** The album's photos not in the list yet. */
  photos: ProfilePhoto[];
  upload: React.ReactNode;
  blocked: boolean;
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
    <Section title={t("about.upload.title")} action={<HelpTip label={t("about.upload.help")} text={t("about.upload.blurb")} />}>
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
              <ul className="flex flex-wrap gap-2">
                {photos.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onAdd(p)}
                      disabled={room <= 0}
                      aria-label={`${t("about.upload.add")}: ${p.fileName}`}
                      title={`${t("about.upload.add")}: ${p.fileName}`}
                      className="group relative block w-14 overflow-hidden rounded-sm ring-1 ring-border transition hover:ring-foreground/50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-16"
                    >
                      <Thumb photo={p} sizes="64px" className="aspect-[2/3] w-full" />
                      <span className="absolute bottom-1 right-1 inline-flex size-5 items-center justify-center rounded-sm bg-black/70 text-white transition group-hover:bg-accent-warm">
                        <Plus aria-hidden className="size-3.5" strokeWidth={2.5} />
                      </span>
                    </button>
                  </li>
                ))}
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
