"use client";

// Which albums fill the page's Samples tab (2027-01-02). Ticked in any order:
// the number on an album is its turn in the mix. Part of the draft, like the
// rest of the service, and live on Publish. A photo added to a ticked album
// later shows up by itself.

import PhotoFrame from "@/src/components/common/PhotoFrame";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import type { LadderSources } from "@/src/lib/ladder";
import { LIMITS } from "@/src/lib/service-content";
import { fieldId } from "./parts";

export interface SampleAlbum {
  slug: string;
  title: string;
  photos: number;
  ladder?: LadderSources;
  thumbhash?: string;
}

export default function SamplesEditor({
  chosen,
  albums,
  onChange,
}: {
  chosen: string[];
  /** The published albums, as the site lists them. */
  albums: SampleAlbum[];
  onChange: (slugs: string[]) => void;
}) {
  const { t } = useT();
  // By the album's own spelling ("Sara" and "sara" open the same album). One
  // unpublished or deleted since is left out of the next change.
  const here = chosen.flatMap((slug) => albums.find((a) => a.slug.toLowerCase() === slug.toLowerCase())?.slug ?? []);

  return (
    <div id={fieldId("samples")} tabIndex={-1} className="outline-none">
      {albums.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("services.samples.noAlbums")}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-5 lg:grid-cols-6">
          {albums.map((a) => {
            const turn = here.indexOf(a.slug) + 1;
            const on = turn > 0;
            return (
              <li key={a.slug}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  disabled={!on && here.length >= LIMITS.samples}
                  onClick={() => onChange(on ? here.filter((s) => s !== a.slug) : [...here, a.slug])}
                  className="group block w-full text-left disabled:opacity-50"
                >
                  <span className={`relative block rounded-md transition ${on ? "ring-2 ring-foreground" : "ring-1 ring-border group-hover:ring-foreground/40"}`}>
                    <PhotoFrame
                      ladder={a.ladder}
                      thumbhash={a.thumbhash}
                      alt=""
                      sizes="(min-width: 1024px) 140px, 30vw"
                      className={`aspect-square w-full rounded-md transition-opacity ${on ? "" : "opacity-60 group-hover:opacity-100"}`}
                    />
                    <span
                      aria-hidden
                      className={`absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full text-[11px] font-bold tabular-nums ${
                        on ? "bg-foreground text-background" : "border-2 border-white bg-black/25"
                      }`}
                    >
                      {on ? turn : null}
                    </span>
                  </span>
                  <span className="mt-1.5 block truncate text-[13px] font-medium" title={a.title}>
                    {a.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">{t("services.samples.photos", { n: a.photos })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {albums.length > 0 && here.length === 0 && <p className="mt-3 text-[13px] text-muted-foreground">{t("services.samples.none")}</p>}
    </div>
  );
}
