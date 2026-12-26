// The picture part of a session card in Home's "Plan your shoot", in the
// style chosen for it in the Studio (src/lib/home-card.ts): the cover alone, a
// collage, or a colour card with the session's name and the photos as
// overlapping circles. Also the Studio's preview of it, so both draw the same.
//
// The box it fills (its shape and corners) comes from the caller's className.
// No hooks: usable on the server and in the browser.

import PhotoFrame from "@/src/components/common/PhotoFrame";
import { CARD_COLORS, CARD_EXTRA, type CardColor, type CardStyle } from "@/src/lib/home-card";
import type { LadderSources } from "@/src/lib/ladder";

export interface CardPhoto {
  ladder?: LadderSources;
  /** Without a ladder: the file itself. */
  src?: string;
  thumbhash?: string;
  /** CSS object-position; the cover's focus point. */
  position?: string;
}

/** The style actually drawn: a collage needs a second photo, else it is the cover alone. */
export function drawnStyle(style: CardStyle, photos: number): CardStyle {
  return style === "collage" && photos < 2 ? "photo" : style;
}

function Cell({ photo, sizes, priority, className = "" }: { photo: CardPhoto; sizes: string; priority?: boolean; className?: string }) {
  return (
    <PhotoFrame
      ladder={photo.ladder}
      src={photo.src}
      thumbhash={photo.thumbhash}
      position={photo.position}
      alt=""
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}

// The circles, cover first and in front: one large at the bottom right, partly
// off the edge; a middle one to its left; a small one tucked above, between.
const CIRCLES = [
  { width: "62%", right: "-8%", bottom: "-7%", z: 3 },
  { width: "44%", left: "7%", bottom: "8%", z: 2 },
  { width: "29%", left: "37%", bottom: "41%", z: 1 },
] as const;

export default function SessionCardArt({
  style,
  color,
  name,
  photos,
  sizes,
  priority,
  className = "",
}: {
  style: CardStyle;
  color: CardColor;
  /** The session's name, set large on the colour card. */
  name: string;
  /** The cover first, then the others. */
  photos: CardPhoto[];
  /** The card's own width, as for a sizes attribute. */
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const shown = photos.slice(0, 1 + CARD_EXTRA[style]);
  const drawn = drawnStyle(style, shown.length);

  if (drawn === "collage") {
    const n = shown.length;
    // Two side by side; three with the cover tall on the left; four in a square.
    const grid = n === 2 ? "grid-cols-2" : n === 3 ? "grid-cols-[3fr_2fr] grid-rows-2" : "grid-cols-2 grid-rows-2";
    return (
      <span className={`grid gap-0.5 overflow-hidden ${grid} ${className}`}>
        {shown.map((p, i) => (
          <Cell
            key={i}
            photo={p}
            sizes={sizes}
            priority={priority && i === 0}
            className={`h-full w-full ${n === 3 && i === 0 ? "row-span-2" : ""}`}
          />
        ))}
      </span>
    );
  }

  if (drawn === "poster") {
    const ground = CARD_COLORS[color];
    // As large as the longest word allows: a word is never broken, and the
    // name keeps out of the top right corner (the card's tick).
    // Cyrillic letters run wider than Latin ones in this face.
    const longest = Math.max(1, ...name.split(/\s+/).map((w) => w.length));
    const perLetter = /[\u0400-\u04ff]/.test(name) ? 0.68 : 0.6;
    const size = Math.min(12, Math.max(6.5, 60 / (longest * perLetter)));
    return (
      <span className={`relative block overflow-hidden ${className}`} style={{ background: ground, containerType: "inline-size" }}>
        <span
          aria-hidden
          className="absolute left-[8%] top-[7%] max-w-[64%] font-extrabold leading-[0.92] tracking-[-0.03em] text-white"
          style={{ fontSize: `${size.toFixed(2)}cqw` }}
        >
          {name}
        </span>
        {shown.map((p, i) => {
          const c = CIRCLES[i];
          return (
            <span
              key={i}
              className="absolute block aspect-square overflow-hidden rounded-full"
              style={{
                width: c.width,
                bottom: c.bottom,
                ...("right" in c ? { right: c.right } : { left: c.left }),
                zIndex: c.z,
                boxShadow: `0 0 0 3px ${ground}`,
              }}
            >
              <Cell photo={p} sizes={sizes} priority={priority && i === 0} className="h-full w-full" />
            </span>
          );
        })}
      </span>
    );
  }

  return shown[0] ? <Cell photo={shown[0]} sizes={sizes} priority={priority} className={className} /> : <span className={`block bg-muted ${className}`} />;
}
