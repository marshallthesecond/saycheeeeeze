"use client";

// Home's "Back up your photos" (test, 2026-12-15): a box in the manner of
// Google Drive above "Plan your shoot", so Marshall can judge the design
// before deciding how it should work.
//
// NOTHING IS UPLOADED. The New menu makes folders and "uploads" photos and
// whole folders, from the file picker or a drop, but no file leaves the
// browser: a photo the browser can show gets a local preview URL, the
// progress is pretend, and all of it is gone on reload. The upload window
// says so.
//
//   New            New folder, Upload photos, Upload a folder
//   the path       My photos, then the folders opened (each one opens it)
//   the contents   folders first, then photos; nothing yet: a drop area
//   the pop-ups    a folder's name; the upload window (choose or drop, then a
//                  row per photo filling up, three at a time)
// Files or folders dropped anywhere on the box go to the folder that is open.

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Check, ChevronRight, CloudUpload, Folder, FolderPlus, FolderUp, Image as PhotoIcon, ImageUp, Plus, X } from "lucide-react";
import { CARD } from "@/src/components/profile/RailCards";
import { useT } from "@/src/lib/i18n/LanguageProvider";

interface FolderNode {
  id: string;
  kind: "folder";
  name: string;
  parent: string | null;
}
interface PhotoNode {
  id: string;
  kind: "photo";
  name: string;
  parent: string | null;
  size: number;
  /** A local object URL when the browser can show the file, null for HEIC, RAW and the like. */
  url: string | null;
}
type DriveNode = FolderNode | PhotoNode;

interface Job {
  id: string;
  name: string;
  size: number;
  url: string | null;
  parent: string | null;
  /** 0 to 1. */
  progress: number;
  /** How long this one pretends to take. */
  seconds: number;
}

/** A file and where it sits in what was chosen or dropped ("Wedding/day 1/IMG_1.jpg"). */
interface Picked {
  file: File;
  path: string;
}

/** Photos the pretend upload takes at once. */
const AT_ONCE = 3;
/** How many photos a folder shows before "All n photos". */
const SHOWN = 18;
const TICK = 0.1;

const PHOTO_NAME = /\.(jpe?g|png|webp|avif|gif|bmp|heic|heif|tiff?|dng|cr2|cr3|nef|arw|raf|orf|rw2|pef|srw)$/i;
const PREVIEWABLE = /^image\/(jpeg|png|webp|avif|gif|bmp)$/;
const isPhoto = (f: File) => f.type.startsWith("image/") || PHOTO_NAME.test(f.name);

interface State {
  nodes: DriveNode[];
  jobs: Job[];
}
type Action =
  | { type: "folder"; folder: FolderNode }
  | { type: "enqueue"; folders: FolderNode[]; jobs: Job[] }
  | { type: "tick" }
  | { type: "clearDone" };

// Pure, so React may run it twice: the randomness is decided when a job is
// made, in the event handler.
function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "folder":
      return { ...state, nodes: [...state.nodes, action.folder] };
    case "enqueue":
      return { nodes: [...state.nodes, ...action.folders], jobs: [...state.jobs, ...action.jobs] };
    case "tick": {
      let running = 0;
      const landed: PhotoNode[] = [];
      const jobs = state.jobs.map((j) => {
        if (j.progress >= 1 || running >= AT_ONCE) return j;
        running += 1;
        const progress = Math.min(1, j.progress + TICK / j.seconds);
        if (progress >= 1) landed.push({ id: j.id, kind: "photo", name: j.name, parent: j.parent, size: j.size, url: j.url });
        return { ...j, progress };
      });
      return { nodes: landed.length ? [...state.nodes, ...landed] : state.nodes, jobs };
    }
    case "clearDone":
      return { ...state, jobs: state.jobs.filter((j) => j.progress < 1) };
  }
}

function formatSize(bytes: number, locale: string): string {
  const [unit, value] =
    bytes >= 1e9 ? ["gigabyte", bytes / 1e9] : bytes >= 1e6 ? ["megabyte", bytes / 1e6] : ["kilobyte", Math.max(bytes / 1e3, 0.1)];
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "short",
    maximumFractionDigits: value < 10 ? 1 : 0,
  }).format(value);
}

/**
 * Everything dropped, folders walked. webkitGetAsEntry has to be called
 * before the first await: the drop's items are emptied once the event ends.
 */
async function droppedFiles(dt: DataTransfer): Promise<Picked[]> {
  const entries = [...dt.items]
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry?.() ?? null)
    .filter((e): e is FileSystemEntry => e !== null);
  const plain = [...dt.files];
  if (entries.length === 0) return plain.map((file) => ({ file, path: file.name }));

  const out: Picked[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push({ file, path: prefix + file.name });
      return;
    }
    if (!entry.isDirectory) return;
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A directory reads in batches (100 in Chrome) until an empty one.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
    }
  };
  try {
    for (const e of entries) await walk(e, "");
    return out;
  } catch {
    return plain.map((file) => ({ file, path: file.name }));
  }
}

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");

type Dialog = { kind: "folder" } | { kind: "upload"; folder: boolean } | null;

export default function PhotoDrive({ className = "" }: { className?: string }) {
  const { t, locale } = useT();
  const [{ nodes, jobs }, dispatch] = useReducer(reducer, { nodes: [], jobs: [] });
  const [cwd, setCwd] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [skipped, setSkipped] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const seq = useRef(0);
  const urls = useRef(new Set<string>());
  const newButton = useRef<HTMLButtonElement>(null);

  // The previews belong to this page only.
  useEffect(() => {
    const made = urls.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const pending = jobs.some((j) => j.progress < 1);
  useEffect(() => {
    if (!pending) return;
    const id = window.setInterval(() => dispatch({ type: "tick" }), TICK * 1000);
    return () => window.clearInterval(id);
  }, [pending]);

  const nextId = useCallback(() => `n${++seq.current}`, []);

  const trail = useMemo(() => {
    const out: FolderNode[] = [];
    let at = cwd;
    while (at) {
      const f = nodes.find((n): n is FolderNode => n.kind === "folder" && n.id === at);
      if (!f) break;
      out.unshift(f);
      at = f.parent;
    }
    return out;
  }, [nodes, cwd]);
  const root = t("home.drive.root");
  const where = [root, ...trail.map((f) => f.name)].join(" / ");

  // By name, as Drive lists them (IMG_2 before IMG_10), not in the order the
  // pretend upload finished them.
  const byName = useMemo(() => new Intl.Collator(locale, { numeric: true, sensitivity: "base" }).compare, [locale]);
  const here = nodes.filter((n) => n.parent === cwd).sort((a, b) => byName(a.name, b.name));
  const folders = here.filter((n): n is FolderNode => n.kind === "folder");
  const photos = here.filter((n): n is PhotoNode => n.kind === "photo");
  const used = nodes.reduce((sum, n) => sum + (n.kind === "photo" ? n.size : 0), 0);

  /** Photos in each folder, the folders inside it included. */
  const photoCounts = useMemo(() => {
    const kids = new Map<string | null, DriveNode[]>();
    for (const n of nodes) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
    const counts = new Map<string, number>();
    const count = (id: string): number => {
      const known = counts.get(id);
      if (known !== undefined) return known;
      let c = 0;
      for (const x of kids.get(id) ?? []) c += x.kind === "photo" ? 1 : count(x.id);
      counts.set(id, c);
      return c;
    };
    for (const n of nodes) if (n.kind === "folder") count(n.id);
    return counts;
  }, [nodes]);

  const enqueue = useCallback(
    (picked: Picked[]) => {
      const keep = picked.filter((p) => isPhoto(p.file));
      if (picked.length > keep.length) setSkipped((n) => n + picked.length - keep.length);
      const made = new Map<string, string>();
      const newFolders: FolderNode[] = [];
      const newJobs: Job[] = keep.map(({ file, path }) => {
        const parts = path.split("/").filter(Boolean);
        const name = parts.pop() ?? file.name;
        // A folder upload makes its folders as it goes, a new set each time
        // (as Drive does, even when one of the same name is there).
        let parent = cwd;
        for (const seg of parts) {
          const key = `${parent ?? ""}/${seg}`;
          let id = made.get(key);
          if (!id) {
            id = nextId();
            made.set(key, id);
            newFolders.push({ id, kind: "folder", name: seg, parent });
          }
          parent = id;
        }
        const url = PREVIEWABLE.test(file.type) ? URL.createObjectURL(file) : null;
        if (url) urls.current.add(url);
        const seconds = Math.min(3.2, Math.max(0.7, file.size / 9e6)) * (0.8 + Math.random() * 0.4);
        return { id: nextId(), name, size: file.size, url, parent, progress: 0, seconds };
      });
      if (newFolders.length || newJobs.length) dispatch({ type: "enqueue", folders: newFolders, jobs: newJobs });
    },
    [cwd, nextId],
  );

  const openUpload = (folder: boolean) => {
    dispatch({ type: "clearDone" });
    setSkipped(0);
    setDialog({ kind: "upload", folder });
  };
  const closeDialog = useCallback(() => {
    setDialog(null);
    dispatch({ type: "clearDone" });
  }, []);

  const onDragEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  };
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    const got = droppedFiles(e.dataTransfer);
    openUpload(false);
    void got.then(enqueue);
  };

  const done = jobs.filter((j) => j.progress >= 1).length;
  const shownPhotos = showAll ? photos : photos.slice(0, SHOWN);

  return (
    <>
      <section
        aria-labelledby="drive-h"
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={`${CARD} relative flex flex-col gap-4 ${over ? "ring-2 ring-primary" : "ring-1 ring-border"} ${className}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="drive-h" className="text-xl font-bold tracking-tight">
              {t("home.drive.title")}
            </h2>
            <p className="max-w-xl text-pretty text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
              {t("home.drive.subtitle")}
            </p>
          </div>
          <NewMenu
            buttonRef={newButton}
            onFolder={() => setDialog({ kind: "folder" })}
            onPhotos={() => openUpload(false)}
            onUploadFolder={() => openUpload(true)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <nav aria-label={t("home.drive.path")}>
            <ol className="flex flex-wrap items-center gap-1 text-[13px]">
              {[{ id: null as string | null, name: root }, ...trail].map((f, i, all) => (
                <li key={f.id ?? "root"} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
                  {i === all.length - 1 ? (
                    <span aria-current="location" className="font-semibold [overflow-wrap:anywhere]">
                      {f.name}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setCwd(f.id);
                        setShowAll(false);
                      }}
                      className="-mx-1 rounded-sm px-1 text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground"
                    >
                      {f.name}
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          {used > 0 && (
            <p className="whitespace-nowrap text-[12px] tabular-nums text-muted-foreground">
              {t("home.drive.used", { size: formatSize(used, locale) })}
            </p>
          )}
        </div>

        {pending && dialog === null && (
          <button
            type="button"
            onClick={() => setDialog({ kind: "upload", folder: false })}
            className="flex items-center gap-3 rounded-md bg-foreground/[0.04] px-3 py-2.5 text-left ring-1 ring-border hover:bg-foreground/[0.07]"
          >
            <CloudUpload aria-hidden className="size-4 shrink-0 text-accent-warm" />
            <span className="whitespace-nowrap text-[13px] font-medium tabular-nums">
              {t("home.drive.uploading", { done, total: jobs.length })}
            </span>
            <span aria-hidden className="h-1 min-w-12 flex-1 overflow-hidden rounded-full bg-foreground/10">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${(jobs.reduce((s, j) => s + j.progress, 0) / jobs.length) * 100}%` }} />
            </span>
          </button>
        )}

        {here.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-input px-4 py-8 text-center">
            <CloudUpload aria-hidden className="size-8 text-muted-foreground" strokeWidth={1.5} />
            <p className="max-w-xs text-pretty text-[13px] text-muted-foreground">{t("home.drive.empty")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {folders.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-[13px] font-semibold text-muted-foreground">{t("home.drive.folders")}</h3>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {folders.map((f) => {
                    const n = photoCounts.get(f.id) ?? 0;
                    return (
                      <li key={f.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setCwd(f.id);
                            setShowAll(false);
                          }}
                          className="flex h-full w-full items-center gap-2.5 rounded-md bg-foreground/[0.04] px-3 py-2.5 text-left ring-1 ring-border transition hover:bg-foreground/[0.08]"
                        >
                          <Folder aria-hidden className="size-5 shrink-0 fill-current text-muted-foreground" strokeWidth={1.5} />
                          <span className="flex min-w-0 flex-col">
                            <span className="text-[13px] font-medium leading-snug [overflow-wrap:anywhere]">{f.name}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {t(n === 1 ? "home.drive.photosOne" : "home.drive.photos", { n })}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {photos.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-[13px] font-semibold text-muted-foreground">{t("home.drive.photosTitle")}</h3>
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
                  {shownPhotos.map((p) => (
                    <li key={p.id} className="flex min-w-0 flex-col gap-1">
                      <Thumb url={p.url} className="aspect-square w-full" />
                      <span className="text-[11px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{p.name}</span>
                    </li>
                  ))}
                </ul>
                {photos.length > SHOWN && !showAll && (
                  <button
                    type="button"
                    onClick={() => setShowAll(true)}
                    className="btn-glass self-start whitespace-nowrap px-3 py-2 text-[13px] font-semibold"
                  >
                    {t("home.shelfAll", { n: photos.length })}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {over && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 grid place-items-center rounded-[inherit] bg-black/75 px-6 text-center text-sm font-semibold"
          >
            <span className="flex flex-col items-center gap-2">
              <CloudUpload className="size-8 text-accent-warm" strokeWidth={1.5} />
              {t("home.drive.dropHere", { folder: trail.at(-1)?.name ?? root })}
            </span>
          </div>
        )}
      </section>

      {dialog?.kind === "folder" && (
        <FolderDialog
          onClose={() => setDialog(null)}
          onCreate={(name) => {
            dispatch({ type: "folder", folder: { id: nextId(), kind: "folder", name, parent: cwd } });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "upload" && (
        <UploadWindow
          folderMode={dialog.folder}
          where={where}
          jobs={jobs}
          skipped={skipped}
          onPick={enqueue}
          onClose={closeDialog}
          locale={locale}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// New
// ---------------------------------------------------------------------------

function NewMenu({
  buttonRef,
  onFolder,
  onPhotos,
  onUploadFolder,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  onFolder: () => void;
  onPhotos: () => void;
  onUploadFolder: () => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // The button keeps the focus once a choice opens its pop-up, so the pop-up
  // can hand it back there when it closes.
  const pick = (run: () => void) => () => {
    setOpen(false);
    buttonRef.current?.focus();
    run();
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === "Tab") setOpen(false);
  };

  const item = "flex w-full items-center gap-3 whitespace-nowrap rounded-md px-3 py-2.5 text-left text-sm hover:bg-foreground/[0.07] focus-visible:bg-foreground/[0.07]";

  return (
    <div ref={wrap} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="btn-glass-primary inline-flex h-10 items-center gap-1.5 whitespace-nowrap pl-3 pr-4 text-[13px] font-semibold"
      >
        <Plus aria-hidden className="size-4" strokeWidth={2.5} />
        {t("home.drive.new")}
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={t("home.drive.new")}
          onKeyDown={onKeyDown}
          className="absolute right-0 top-full z-30 mt-2 flex w-max min-w-52 flex-col rounded-lg bg-popover p-1 ring-1 ring-border shadow-[0_16px_38px_-12px_oklch(0_0_0/0.8)]"
        >
          <button type="button" role="menuitem" tabIndex={-1} onClick={pick(onFolder)} className={item}>
            <FolderPlus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            {t("home.drive.newFolder")}
          </button>
          <div role="separator" className="mx-2 my-1 h-px bg-border" />
          <button type="button" role="menuitem" tabIndex={-1} onClick={pick(onPhotos)} className={item}>
            <ImageUp aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            {t("home.drive.uploadPhotos")}
          </button>
          <button type="button" role="menuitem" tabIndex={-1} onClick={pick(onUploadFolder)} className={item}>
            <FolderUp aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            {t("home.drive.uploadFolder")}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pop-ups
// ---------------------------------------------------------------------------

/**
 * The site's sheet (GalleryPickerSheet's look): from the bottom on a phone, in
 * the middle from 640px. Escape and the dark around it close it; the focus
 * starts on [data-autofocus], stays inside, and goes back where it was.
 */
function Popup({
  labelledBy,
  onClose,
  onDropFiles,
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  /** Files dropped anywhere on it (or the page around it would open them). */
  onDropFiles?: (dt: DataTransfer) => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current;
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([type="file"]):not([disabled])')];
      if (all.length === 0) return;
      const [a, z] = [all[0], all[all.length - 1]];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === box.current)) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      if (back?.isConnected) back.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-70 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onDragOver={(e) => {
        if (!onDropFiles || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!onDropFiles || !hasFiles(e)) return;
        e.preventDefault();
        onDropFiles(e.dataTransfer);
      }}
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="flex max-h-[85dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl bg-card p-5 outline-none ring-1 ring-border sm:rounded-3xl"
        style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
      >
        {children}
      </div>
    </div>
  );
}

function PopupHead({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const { t } = useT();
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-bold tracking-tight">
        {title}
      </h2>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("common.close")}
        className="btn-glass grid size-9 shrink-0 place-items-center text-foreground"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

function FolderDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => void }) {
  const { t } = useT();
  const id = useId();
  const untitled = t("home.drive.untitled");
  return (
    <Popup labelledBy={id} onClose={onClose}>
      <PopupHead id={id} title={t("home.drive.newFolder")} onClose={onClose} />
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const value = new FormData(e.currentTarget).get("name");
          onCreate((typeof value === "string" ? value.trim() : "") || untitled);
        }}
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          {t("home.drive.folderName")}
          <input
            data-autofocus
            name="name"
            defaultValue={untitled}
            maxLength={80}
            autoComplete="off"
            className="h-11 rounded-md bg-background px-3 font-normal ring-1 ring-input"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-glass h-10 whitespace-nowrap px-4 text-[13px] font-semibold">
            {t("home.drive.cancel")}
          </button>
          <button type="submit" className="btn-glass-primary h-10 whitespace-nowrap px-4 text-[13px] font-semibold">
            {t("home.drive.create")}
          </button>
        </div>
      </form>
    </Popup>
  );
}

function UploadWindow({
  folderMode,
  where,
  jobs,
  skipped,
  onPick,
  onClose,
  locale,
}: {
  folderMode: boolean;
  where: string;
  jobs: Job[];
  skipped: number;
  onPick: (picked: Picked[]) => void;
  onClose: () => void;
  locale: string;
}) {
  const { t } = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const [zoneOver, setZoneOver] = useState(false);
  const zoneDepth = useRef(0);
  const busy = jobs.length > 0;
  const done = jobs.filter((j) => j.progress >= 1).length;

  // The Choose button goes when the list comes: hand the focus on.
  useEffect(() => {
    if (busy) doneButton.current?.focus();
  }, [busy]);

  const fromDrop = (dt: DataTransfer) => {
    zoneDepth.current = 0;
    setZoneOver(false);
    void droppedFiles(dt).then(onPick);
  };
  const choose = () => input.current?.click();

  return (
    <Popup labelledBy={id} onClose={onClose} onDropFiles={fromDrop}>
      <PopupHead id={id} title={t(folderMode ? "home.drive.uploadFolder" : "home.drive.uploadPhotos")} onClose={onClose} />
      <p className="-mt-2 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{t("home.drive.to", { path: where })}</p>

      <input
        ref={(el) => {
          input.current = el;
          // Not in React's types; a folder picker where the browser has one.
          if (el && folderMode) el.setAttribute("webkitdirectory", "");
        }}
        type="file"
        accept={folderMode ? undefined : "image/*,.heic,.heif,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2"}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          if (files.length) onPick(files.map((file) => ({ file, path: file.webkitRelativePath || file.name })));
        }}
      />

      {!busy ? (
        <div
          onDragEnter={(e) => {
            if (!hasFiles(e)) return;
            zoneDepth.current += 1;
            setZoneOver(true);
          }}
          onDragLeave={(e) => {
            if (!hasFiles(e)) return;
            zoneDepth.current = Math.max(0, zoneDepth.current - 1);
            if (zoneDepth.current === 0) setZoneOver(false);
          }}
          className={`flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-9 text-center transition ${
            zoneOver ? "border-primary bg-primary/10" : "border-input"
          }`}
        >
          <CloudUpload aria-hidden className="size-9 text-muted-foreground" strokeWidth={1.5} />
          <p className="text-[13px] text-muted-foreground">{t(folderMode ? "home.drive.dropFolder" : "home.drive.dropPhotos")}</p>
          <button
            type="button"
            data-autofocus
            onClick={choose}
            className="btn-glass-primary inline-flex h-10 items-center gap-2 whitespace-nowrap px-4 text-[13px] font-semibold"
          >
            {folderMode ? <FolderUp aria-hidden className="size-4" /> : <ImageUp aria-hidden className="size-4" />}
            {t(folderMode ? "home.drive.chooseFolder" : "home.drive.choosePhotos")}
          </button>
        </div>
      ) : (
        <>
          <p aria-live="polite" className="text-sm font-semibold tabular-nums">
            {done === jobs.length ? t("home.drive.allDone") : t("home.drive.progress", { done, total: jobs.length })}
          </p>
          <ul className="-mx-1 flex max-h-[40dvh] flex-col gap-3 overflow-y-auto px-1 py-0.5">
            {jobs.map((j) => {
              const pct = Math.round(j.progress * 100);
              return (
                <li key={j.id} className="flex items-center gap-3">
                  <Thumb url={j.url} className="size-10 shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 text-[13px] font-medium leading-snug [overflow-wrap:anywhere]">{j.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatSize(j.size, locale)}</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={j.name}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      className="h-1 overflow-hidden rounded-full bg-foreground/10"
                    >
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <span aria-hidden className="grid size-5 shrink-0 place-items-center">
                    {j.progress >= 1 && <Check className="size-4 text-accent-warm" strokeWidth={3} />}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {skipped > 0 && <p className="text-[12px] text-muted-foreground">{t("home.drive.skipped", { n: skipped })}</p>}

      {busy && (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={choose} className="btn-glass h-10 whitespace-nowrap px-4 text-[13px] font-semibold">
            {t("home.drive.addMore")}
          </button>
          <button
            ref={doneButton}
            type="button"
            onClick={onClose}
            className="btn-glass-primary h-10 whitespace-nowrap px-4 text-[13px] font-semibold"
          >
            {t("home.drive.done")}
          </button>
        </div>
      )}

      <p className="text-[12px] leading-relaxed text-muted-foreground">{t("home.drive.note")}</p>
    </Popup>
  );
}

function Thumb({ url, className }: { url: string | null; className: string }) {
  return (
    <span className={`grid place-items-center overflow-hidden rounded-md bg-foreground/[0.06] ${className}`}>
      {url ? (
        // A local preview of the visitor's own file: next/image has nothing to fetch.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <PhotoIcon aria-hidden className="size-5 text-muted-foreground" strokeWidth={1.5} />
      )}
    </span>
  );
}
