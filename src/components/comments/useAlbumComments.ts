"use client";

// An album page's comments: loaded once the page is open, written and deleted
// through /api/albums/<slug>/comments. One owner per page (AlbumView), shared
// by the list under the photos and the panel in the photo viewer, so a
// comment written in one is in the other at once.
//
// The album page itself is built once and cached; the comments are not part
// of it, so they are always fresh and the page stays fast.
//
// What this browser wrote is remembered in localStorage (the id and the token
// that lets it delete it), and so is the name, so the next comment does not
// ask for it again. Neither leaves the browser except to delete.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CommentView } from "@/src/lib/feedback-shared";

const TOKENS_KEY = "sc:comment-tokens";
const NAME_KEY = "sc:comment-name";
/** The server wants a form at least three seconds old. */
const FORM_MIN_MS = 3200;

export type CommentsStatus = "loading" | "ready" | "error" | "off";

export interface PostInput {
  photoId: string | null;
  name: string;
  body: string;
  /** The honeypot: whatever is in the field no person sees. */
  website: string;
  locale: string;
}

// The tokens, as an external store: read during render without a mismatch
// between the server (none) and the browser.
const listeners = new Set<() => void>();
function readTokens(): string {
  try {
    return window.localStorage.getItem(TOKENS_KEY) ?? "";
  } catch {
    return "";
  }
}
function subscribeTokens(notify: () => void): () => void {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}
function parseTokens(raw: string): Record<string, string> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function writeTokens(next: Record<string, string>): void {
  // The newest hundred are plenty.
  const entries = Object.entries(next).slice(-100);
  try {
    window.localStorage.setItem(TOKENS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Private mode: the comment is posted, it just cannot be deleted from here.
  }
  for (const l of listeners) l();
}

export function rememberedName(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
function rememberName(name: string): void {
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    // Nothing to do.
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The comments and a fresh form token, or null when they could not be had. */
async function fetchComments(slug: string): Promise<{ comments: CommentView[]; token: string | null } | null> {
  try {
    const res = await fetch(`/api/albums/${encodeURIComponent(slug)}/comments`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      comments: Array.isArray(data.comments) ? (data.comments as CommentView[]) : [],
      token: typeof data.token === "string" ? data.token : null,
    };
  } catch {
    return null;
  }
}

export function useAlbumComments(slug: string | null) {
  const [status, setStatus] = useState<CommentsStatus>("loading");
  const [comments, setComments] = useState<CommentView[]>([]);
  const token = useRef<{ value: string | null; at: number }>({ value: null, at: 0 });
  const rawTokens = useSyncExternalStore(subscribeTokens, readTokens, () => "");
  const mine = useMemo(() => new Set(Object.keys(parseTokens(rawTokens))), [rawTokens]);

  /** What a load brought: the list, the token, and whether comments are on. */
  const apply = useCallback((got: Awaited<ReturnType<typeof fetchComments>>) => {
    if (!got) {
      setStatus((s) => (s === "ready" ? s : "error"));
      return;
    }
    token.current = { value: got.token, at: Date.now() };
    setComments(got.comments);
    setStatus(got.token ? "ready" : "off");
  }, []);

  const load = useCallback(async () => {
    if (slug) apply(await fetchComments(slug));
  }, [slug, apply]);

  useEffect(() => {
    if (!slug) return;
    let live = true;
    fetchComments(slug).then((got) => {
      if (live) apply(got);
    });
    return () => {
      live = false;
    };
  }, [slug, apply]);

  const reload = useCallback(() => {
    setStatus("loading");
    void load();
  }, [load]);

  /** Null when it was posted, otherwise the reason (a key under comments.errors). */
  const post = useCallback(
    async (input: PostInput): Promise<string | null> => {
      if (!slug) return "failed";
      const send = async () => {
        const age = Date.now() - token.current.at;
        if (age < FORM_MIN_MS) await wait(FORM_MIN_MS - age);
        const res = await fetch(`/api/albums/${encodeURIComponent(slug)}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ ...input, token: token.current.value }),
        });
        const data = await res.json().catch(() => ({}));
        return { res, data } as { res: Response; data: Record<string, unknown> };
      };

      try {
        let { res, data } = await send();
        // A page open for days, or a token the server no longer takes: a
        // fresh one, then once more.
        if (!res.ok && (data.error === "stale" || data.error === "form" || data.error === "early")) {
          if (data.error !== "early") await load();
          ({ res, data } = await send());
        }
        if (res.status === 202) return null; // the honeypot: nothing was saved
        if (!res.ok || !data.comment) return typeof data.error === "string" ? data.error : "failed";

        const comment = data.comment as CommentView;
        setComments((list) => [comment, ...list.filter((c) => c.id !== comment.id)]);
        if (typeof data.ownerToken === "string") {
          writeTokens({ ...parseTokens(readTokens()), [comment.id]: data.ownerToken });
        }
        rememberName(input.name.trim());
        return null;
      } catch {
        return "failed";
      }
    },
    [slug, load],
  );

  /** True when it was deleted. */
  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (!slug) return false;
      const tokens = parseTokens(readTokens());
      const ownerToken = tokens[id];
      if (!ownerToken) return false;
      try {
        const res = await fetch(`/api/albums/${encodeURIComponent(slug)}/comments`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ id, ownerToken }),
        });
        if (res.ok || res.status === 404) {
          // 404: already gone (hidden or deleted by the photographer).
          setComments((list) => list.filter((c) => c.id !== id));
          delete tokens[id];
          writeTokens(tokens);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [slug],
  );

  const byPhoto = useMemo(() => {
    const map = new Map<string, CommentView[]>();
    for (const c of comments) {
      if (!c.photoId) continue;
      const list = map.get(c.photoId);
      if (list) list.push(c);
      else map.set(c.photoId, [c]);
    }
    return map;
  }, [comments]);

  return { status, comments, byPhoto, mine, post, remove, reload };
}

export type AlbumComments = ReturnType<typeof useAlbumComments>;
