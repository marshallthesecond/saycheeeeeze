"use client";

// The moment between a shared photo's link and its album: the photo, where the
// album's viewer is about to show it.

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { blurStyle, fallbackSrc, hasLadder, srcSet, type LadderSources } from "@/src/lib/ladder";

export default function OpenPhoto({
  to,
  title,
  photo,
}: {
  to: string;
  title: string;
  photo: { ladder?: LadderSources; src: string; thumbhash?: string };
}) {
  const router = useRouter();
  // replace: Back goes where they came from, not here again.
  useEffect(() => router.replace(to), [router, to]);

  return (
    <Link href={to} replace className="fixed inset-0 z-50 grid place-items-center bg-black p-4" aria-label={title}>
      {hasLadder(photo.ladder) ? (
        <picture>
          <source type="image/avif" sizes="100vw" srcSet={srcSet(photo.ladder, "avif")} />
          <img
            src={fallbackSrc(photo.ladder)}
            srcSet={srcSet(photo.ladder, "webp")}
            sizes="100vw"
            alt={title}
            fetchPriority="high"
            className="max-h-[calc(100dvh-2rem)] max-w-full object-contain"
          />
        </picture>
      ) : (
        <span aria-hidden className="size-40 rounded-lg" style={blurStyle(photo.thumbhash)} />
      )}
    </Link>
  );
}
