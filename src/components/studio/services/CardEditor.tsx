"use client";

// A service's card in Home's "Plan your shoot" (2026-12-26): the cover alone,
// a collage, or a colour card with the session's name and the photos as
// circles. A live preview drawn by the same component as Home (SessionCardArt),
// the style, the other photos (the cover is always first: it is changed in
// the Cover section), and the colour card's colour. Part of the draft, like
// the rest of the service, and live on Publish.

import { useRef, useState } from "react";
import { Check, Image as ImageIcon, LayoutGrid, Plus, Shapes, X } from "lucide-react";
import PhotoFrame from "@/src/components/common/PhotoFrame";
import SessionCardArt, { drawnStyle, type CardPhoto } from "@/src/components/home/SessionCardArt";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { bunnyUrl } from "@/src/lib/bunny-url";
import { CARD_COLORS, CARD_COLOR_NAMES, CARD_EXTRA, CARD_STYLES, type CardStyle, type HomeCard } from "@/src/lib/home-card";
import type { ServicePhoto } from "@/src/lib/studio/services";
import { listCoverChoices } from "@/src/app/studio/service-actions";
import { fieldId } from "./parts";

const STYLE_ICON: Record<CardStyle, typeof ImageIcon> = { photo: ImageIcon, collage: LayoutGrid, poster: Shapes };

function cardPhoto(photo: ServicePhoto | undefined, path: string, position?: string): CardPhoto {
  return {
    ladder: photo?.ladder,
    src: photo?.ladder ? undefined : bunnyUrl(path),
    thumbhash: photo?.thumbhash,
    position,
  };
}

export default function CardEditor({
  card,
  cover,
  coverPhoto,
  photos,
  name,
  onChange,
}: {
  card: HomeCard;
  cover: { path: string; x: number; y: number };
  coverPhoto: ServicePhoto | undefined;
  /** The card's other photos, as the page was loaded. */
  photos: ServicePhoto[];
  /** The session's name in the Studio's language, for the colour card. */
  name: string;
  onChange: (card: HomeCard) => void;
}) {
  const { t } = useT();
  const [known, setKnown] = useState<Record<string, ServicePhoto>>(() =>
    Object.fromEntries([...photos, ...(coverPhoto ? [coverPhoto] : [])].map((p) => [p.path, p])),
  );
  const room = CARD_EXTRA[card.style];
  const extras = card.photos.slice(0, room);
  const preview = [
    cardPhoto(known[cover.path] ?? coverPhoto, cover.path, `${cover.x}% ${cover.y}%`),
    ...extras.map((p) => cardPhoto(known[p], p)),
  ];
  const drawn = drawnStyle(card.style, preview.length);

  const add = (p: ServicePhoto) => {
    setKnown((k) => ({ ...k, [p.path]: p }));
    // Into the shown slots: anything kept past them for another style stays behind.
    onChange({ ...card, photos: [...extras, p.path, ...card.photos.slice(room)].filter((x, i, a) => a.indexOf(x) === i) });
  };
  const remove = (path: string) => onChange({ ...card, photos: card.photos.filter((p) => p !== path) });

  return (
    <div id={fieldId("card")} tabIndex={-1} className="flex flex-col gap-5 outline-none sm:flex-row sm:items-start">
      {/* As on Home: the card, its name and nothing else. */}
      <figure className="w-40 shrink-0 self-center sm:self-start">
        <div className="rounded-lg bg-background p-1.5 ring-1 ring-border" data-card-preview={drawn}>
          <SessionCardArt
            style={card.style}
            color={card.color}
            name={name}
            photos={preview}
            sizes="150px"
            className="aspect-square w-full rounded-md"
          />
          <p className="truncate px-1 pb-0.5 pt-2 text-[13px] font-semibold">{name}</p>
        </div>
        <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">{t("services.card.preview")}</figcaption>
      </figure>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <fieldset>
          <legend className="text-[13px] font-medium text-muted-foreground">{t("services.card.style")}</legend>
          <div role="radiogroup" aria-label={t("services.card.style")} className="mt-1.5 flex flex-wrap gap-1.5">
            {CARD_STYLES.map((s) => {
              const Icon = STYLE_ICON[s];
              const on = card.style === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange({ ...card, style: s })}
                  className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition ${
                    on ? "bg-foreground text-background" : "bg-foreground/6 text-foreground hover:bg-foreground/12"
                  }`}
                >
                  <Icon aria-hidden className="size-4" />
                  {t(`services.card.styles.${s}`)}
                </button>
              );
            })}
          </div>
        </fieldset>

        {room > 0 && (
          <div>
            <p className="text-[13px] font-medium text-muted-foreground">{t("services.card.photos", { n: room + 1 })}</p>
            <ul className="mt-1.5 flex flex-wrap gap-2">
              <li className="relative">
                <PhotoFrame
                  ladder={(known[cover.path] ?? coverPhoto)?.ladder}
                  src={(known[cover.path] ?? coverPhoto)?.ladder ? undefined : bunnyUrl(cover.path)}
                  thumbhash={(known[cover.path] ?? coverPhoto)?.thumbhash}
                  position={`${cover.x}% ${cover.y}%`}
                  alt=""
                  sizes="56px"
                  className="size-14 rounded-md ring-1 ring-border"
                />
                <span className="absolute inset-x-1 bottom-1 rounded-sm bg-black/65 text-center text-[10px] font-semibold leading-4 text-white">
                  {t("services.card.coverTag")}
                </span>
              </li>
              {extras.map((path) => {
                const p = known[path];
                return (
                  <li key={path} className="relative">
                    <PhotoFrame
                      ladder={p?.ladder}
                      src={p?.ladder ? undefined : bunnyUrl(path)}
                      thumbhash={p?.thumbhash}
                      alt=""
                      sizes="56px"
                      className="size-14 rounded-md ring-1 ring-border"
                    />
                    <button
                      type="button"
                      onClick={() => remove(path)}
                      aria-label={t("services.card.remove", { name: p?.fileName ?? path.split("/").pop() ?? path })}
                      title={t("services.card.remove", { name: p?.fileName ?? path.split("/").pop() ?? path })}
                      className="absolute -right-1.5 -top-1.5 inline-flex size-6 items-center justify-center rounded-full bg-background text-foreground ring-1 ring-border transition hover:bg-foreground hover:text-background"
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </li>
                );
              })}
              {extras.length < room && (
                <li>
                  <Picker taken={[cover.path, ...card.photos]} onPick={add} />
                </li>
              )}
            </ul>
            {/* Said where it happens: a collage of one is the cover alone. */}
            {card.style === "collage" && extras.length === 0 && (
              <p className="mt-2 text-[13px] text-muted-foreground">{t("services.card.collageNeedsMore")}</p>
            )}
          </div>
        )}

        {card.style === "poster" && (
          <fieldset>
            <legend className="text-[13px] font-medium text-muted-foreground">{t("services.card.colour")}</legend>
            <div role="radiogroup" aria-label={t("services.card.colour")} className="mt-1.5 flex flex-wrap gap-2">
              {CARD_COLOR_NAMES.map((c) => {
                const on = card.color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={t(`services.card.colors.${c}`)}
                    title={t(`services.card.colors.${c}`)}
                    onClick={() => onChange({ ...card, color: c })}
                    className={`grid size-8 place-items-center rounded-full transition ${on ? "ring-2 ring-foreground ring-offset-2 ring-offset-card" : "hover:scale-110"}`}
                    style={{ background: CARD_COLORS[c] }}
                  >
                    {on && <Check aria-hidden className="size-4 text-white" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}

/** "+": one photo from a published album, not already on the card. */
function Picker({ taken, onPick }: { taken: string[]; onPick: (photo: ServicePhoto) => void }) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<ServicePhoto[] | "loading" | "failed">("loading");

  const open = async () => {
    dialog.current?.showModal();
    if (Array.isArray(choices)) return;
    setChoices("loading");
    const res = await listCoverChoices();
    setChoices(Array.isArray(res) ? res : "failed");
  };

  const albums = Array.isArray(choices)
    ? choices.reduce<Map<string, ServicePhoto[]>>((acc, p) => acc.set(p.album, [...(acc.get(p.album) ?? []), p]), new Map())
    : null;

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label={t("services.card.add")}
        title={t("services.card.add")}
        className="grid size-14 place-items-center rounded-md border border-dashed border-border text-muted-foreground transition hover:border-foreground/50 hover:text-foreground"
      >
        <Plus aria-hidden className="size-5" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="card-picker-title"
        className="m-auto max-h-[85dvh] w-[min(56rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-foreground backdrop:bg-black/60"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0">
              <h2 id="card-picker-title" className="text-base font-semibold">
                {t("services.card.pick")}
              </h2>
              <p className="text-[13px] text-muted-foreground">{t("services.cover.pickHint")}</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label={t("services.cover.close")}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <div className="overflow-y-auto px-4 py-4">
            {choices === "loading" && <p className="text-sm text-muted-foreground">{t("services.cover.loading")}</p>}
            {choices === "failed" && <p className="text-sm text-destructive">{t("services.errors.failed")}</p>}
            {albums && albums.size === 0 && <p className="text-sm text-muted-foreground">{t("services.cover.none")}</p>}
            {albums &&
              [...albums.entries()].map(([album, list]) => (
                <section key={album} className="mb-5 last:mb-0">
                  <h3 className="mb-2 truncate text-sm font-semibold">{album}</h3>
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                    {list.map((p) => {
                      const used = taken.includes(p.path);
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            aria-label={p.fileName}
                            disabled={used}
                            onClick={() => {
                              onPick(p);
                              dialog.current?.close();
                            }}
                            className={`relative block w-full overflow-hidden rounded-md ring-1 ring-border transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45`}
                          >
                            <PhotoFrame ladder={p.ladder} thumbhash={p.thumbhash} alt="" sizes="(min-width: 1024px) 140px, 30vw" className="aspect-square w-full" />
                            {used && (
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
        </div>
      </dialog>
    </>
  );
}
