"use client";

// The stories of the share pop-up: every design drawn with the photo or the
// album being shared, side by side, to swipe through. Marshall, 2027-01-03:
// several beautiful ones to choose from, not the device's sheet straight away.
//
// What is on screen is the finished picture itself (lib/stories), so it is
// ready the moment someone sends it: a phone refuses to share a file that was
// made after the tap. A page cannot put a picture into Instagram by itself.
// Sending is the device's own list, where Instagram is one of the names, and
// it only opens once a design is chosen.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check, ChevronLeft, ChevronRight, Download, Send, Shuffle } from "lucide-react";
import { countVisit } from "@/src/components/common/VisitCounter";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { blurStyle } from "@/src/lib/ladder";
import { canShareFiles, deviceShare, saveFile, type ShareTarget } from "@/src/lib/share";
import { choose, designsFor, makeStory } from "@/src/lib/stories";

interface Made {
  url: string;
  file: File;
}

const nothing = () => () => {};
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const hasFinger = () => window.matchMedia("(pointer: coarse)").matches;

export default function StoryPicker({
  target,
  onArrow,
}: {
  target: ShareTarget;
  /** Takes the pop-up's left and right keys while this is open. */
  onArrow: React.RefObject<((by: -1 | 1) => void) | null>;
}) {
  const { t } = useT();
  const root = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const { kind, photos, title, place, note, url } = target;

  const pool = kind === "album" ? (target.pool ?? photos) : photos;
  const designs = useMemo(() => designsFor(kind !== "photo", pool.length), [kind, pool.length]);
  const [at, setAt] = useState(0);
  /** How many times "Other photos" was pressed, for each design. */
  const [turns, setTurns] = useState<Record<string, number>>({});
  const [made, setMade] = useState<Record<string, Made | "failed">>({});
  const [done, setDone] = useState<"saved" | null>(null);

  const canSend = useSyncExternalStore(nothing, canShareFiles, () => false);
  const apple = useSyncExternalStore(nothing, isApple, () => false);
  const finger = useSyncExternalStore(nothing, hasFinger, () => false);

  const keyOf = useCallback((id: string) => `${id}:${turns[id] ?? 0}`, [turns]);

  // Draws the one in the middle, then its neighbours, then the rest.
  const jobs = useRef(new Map<string, Promise<Made | "failed">>());
  useEffect(() => {
    let wanted = true;
    const box = root.current;
    if (!box) return;
    const style = getComputedStyle(box);
    const font = (name: string) => style.getPropertyValue(name).trim() || "sans-serif";
    const fonts = { sans: font("--font-sans"), accent: font("--font-accent"), tall: font("--font-tall") };
    // A code on a cover that opens a locked gallery is no use to a stranger.
    const words = { title, place, link: note ? window.location.origin : url };
    const order = designs.map((_, i) => i).sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || b - a);

    void (async () => {
      for (const i of order) {
        if (!wanted) return;
        const design = designs[i];
        const key = keyOf(design.id);
        let job = jobs.current.get(key);
        if (!job) {
          const chosen = choose(design, pool, kind === "album" ? photos[0] : undefined, turns[design.id] ?? 0);
          job = makeStory(design, chosen, words, fonts).then(
            (file): Made => ({ file, url: URL.createObjectURL(file) }),
            () => "failed" as const,
          );
          jobs.current.set(key, job);
        }
        const result = await job;
        // A lost connection isn't forever: the next swipe tries it again.
        if (result === "failed") jobs.current.delete(key);
        setMade((all) => (all[key] === result ? all : { ...all, [key]: result }));
        // Lets a swipe in between two of them.
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
    })();
    return () => {
      wanted = false;
    };
  }, [at, designs, keyOf, turns, pool, kind, photos, title, place, note, url]);

  useEffect(() => {
    const all = jobs.current;
    return () => {
      for (const job of all.values()) void job.then((m) => m !== "failed" && URL.revokeObjectURL(m.url));
      all.clear();
    };
  }, []);

  const go = useCallback(
    (to: number) => {
      const el = rail.current;
      const card = el?.children[Math.min(designs.length - 1, Math.max(0, to))];
      if (!el || !(card instanceof HTMLElement)) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: still ? "auto" : "smooth" });
    },
    [designs.length],
  );
  useEffect(() => {
    onArrow.current = (by) => go(at + by);
    return () => {
      onArrow.current = null;
    };
  }, [onArrow, go, at]);

  const onScroll = () => {
    const el = rail.current;
    if (!el) return;
    const middle = el.scrollLeft + el.clientWidth / 2;
    let nearest = 0;
    let least = Infinity;
    [...el.children].forEach((card, i) => {
      if (!(card instanceof HTMLElement)) return;
      const off = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
      if (off < least) [nearest, least] = [i, off];
    });
    if (nearest !== at) {
      setAt(nearest);
      setDone(null);
    }
  };

  const design = designs[at];
  const current = made[keyOf(design.id)];
  const ready = current && current !== "failed" ? current : null;
  const name = t(`share.designs.${design.id}`);

  /** With the tap itself, before the device's list takes over the screen. */
  const copyLink = () => {
    if (!note) void navigator.clipboard?.writeText(url).catch(() => {});
  };
  const send = async () => {
    if (!ready) return;
    copyLink();
    const result = await deviceShare({ files: [ready.file] });
    if (result === "shared") countVisit("share", "story");
    else if (result === "unavailable") save();
  };
  const save = () => {
    if (!ready) return;
    copyLink();
    saveFile(ready.file);
    countVisit("share", "story");
    setDone("saved");
  };

  // An iPhone saves pictures from its own list; a page's download goes to Files.
  const canSave = !apple;
  const hint = [
    canSend && (finger || apple) ? t("share.sendHint") : "",
    apple ? t(canSend ? "share.keepHint" : "share.holdHint") : "",
    note ? "" : t("share.linkHintStory"),
  ]
    .filter(Boolean)
    .join(" ");

  const sendButton = canSend && (
    <button
      key="send"
      type="button"
      onClick={send}
      disabled={!ready}
      className={`${finger || apple ? "btn-glass-primary" : "btn-glass"} flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold disabled:opacity-50`}
    >
      <Send aria-hidden className="size-4" />
      {t("share.send")}
    </button>
  );
  const saveButton = canSave && (
    <button
      key="save"
      type="button"
      onClick={save}
      disabled={!ready}
      className={`${canSend && finger ? "btn-glass" : "btn-glass-primary"} flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold disabled:opacity-50`}
    >
      {done ? <Check aria-hidden className="size-4" /> : <Download aria-hidden className="size-4" />}
      {t(done ? "share.storySaved" : "share.save")}
    </button>
  );

  return (
    <div ref={root} data-story-picker className="sc-story-in [--story-h:min(54dvh,430px)] [--story-w:calc(var(--story-h)*9/16)]">
      <div className="relative -mx-4">
        <div
          ref={rail}
          onScroll={onScroll}
          className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain py-4"
          style={{ paddingInline: "calc(50% - var(--story-w) / 2)" }}
        >
          {designs.map((d, i) => {
            const m = made[keyOf(d.id)];
            return (
              <button
                key={d.id}
                type="button"
                // One stop for the keyboard: the arrows go through them.
                tabIndex={-1}
                onClick={() => go(i)}
                aria-label={t(`share.designs.${d.id}`)}
                aria-current={i === at || undefined}
                data-story={d.id}
                className={`relative h-(--story-h) w-(--story-w) shrink-0 snap-center overflow-hidden rounded-lg bg-muted ring-1 ring-border transition-[scale,opacity] duration-300 ${
                  i === at ? "" : "scale-[0.92] opacity-45"
                }`}
              >
                {m && m !== "failed" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- made in this browser a moment ago
                  <img src={m.url} alt="" draggable={false} className="sc-story-made size-full object-cover" />
                ) : m === "failed" ? (
                  <span className="grid size-full place-items-center px-5 text-center text-[13px] leading-snug text-muted-foreground">
                    {t("share.storyFailed")}
                  </span>
                ) : (
                  <span aria-hidden className="block size-full animate-pulse opacity-60" style={blurStyle(photos[0]?.thumbhash)} />
                )}
              </button>
            );
          })}
        </div>
        {kind !== "photo" && pool.length > design.photos[0] && (
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setTurns((all) => ({ ...all, [design.id]: (all[design.id] ?? 0) + 1 }));
            }}
            aria-label={t("share.shuffle")}
            title={t("share.shuffle")}
            className="btn-glass absolute bottom-1 grid size-9 place-items-center"
            style={{ left: "calc(50% + var(--story-w) / 2 - 24px)", backgroundColor: "var(--card)" }}
          >
            <Shuffle aria-hidden className="size-4" />
          </button>
        )}
      </div>

      <div className="mb-3 flex items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => go(at - 1)}
          disabled={at === 0}
          aria-label={t("share.previous")}
          className="grid size-8 place-items-center text-foreground/80 disabled:opacity-25"
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        <p aria-live="polite" className="min-w-36 whitespace-nowrap text-center text-sm font-medium leading-none">
          {name}
        </p>
        <button
          type="button"
          onClick={() => go(at + 1)}
          disabled={at === designs.length - 1}
          aria-label={t("share.next")}
          className="grid size-8 place-items-center text-foreground/80 disabled:opacity-25"
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>

      <div className="flex gap-2">{finger || apple ? [sendButton, saveButton] : [saveButton, sendButton]}</div>
      <p className="mt-3 text-center text-[13px] leading-snug text-muted-foreground">{hint}</p>
    </div>
  );
}
