"use client";

// An album page's comments: loaded once the page is open, written and deleted
// through /api/albums/<slug>/comments. One owner per page (AlbumView), shared
// by the list under the photos and the panel in the photo viewer, so a
// comment written in one is in the other at once.
//
// The album page itself is built once and cached; the comments are not part
// of it, so they are always fresh and the page stays fast.
//
// Writing one needs an account since 2026-12-29. Whoever has none writes
// first and signs in when they press Post: what they wrote waits in
// sessionStorage while they are away at Google or Telegram, and is back in its
// place, beside the same photo, when they return.
//
// The comments of the day before, written without an account, can still be
// deleted from the browser that wrote them: it kept a token for each.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CommentView } from "@/src/lib/feedback-shared";

const TOKENS_KEY = "sc:comment-tokens";
const DRAFT_KEY = "sc:comment-draft";

export type CommentsStatus = "loading" | "ready" | "error" | "off";

/** Which form a draft belongs to: a photo's, or the album's own. */
const draftKey = (photoId: string | null) => photoId ?? "album";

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
function forgetToken(id: string): void {
  const tokens = parseTokens(readTokens());
  if (!(id in tokens)) return;
  delete tokens[id];
  try {
    window.localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // Nothing to do: the comment is gone either way.
  }
  for (const l of listeners) l();
}

interface Draft {
  photoId: string | null;
  body: string;
}

/** The draft put away for this album, once: it is taken out of storage. */
function takeDraft(slug: string): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as { slug?: unknown; photoId?: unknown; body?: unknown };
    if (d.slug !== slug || typeof d.body !== "string") return null;
    window.sessionStorage.removeItem(DRAFT_KEY);
    return { photoId: typeof d.photoId === "string" ? d.photoId : null, body: d.body };
  } catch {
    return null;
  }
}

/** The comments, or null when they could not be had. */
async function fetchComments(slug: string): Promise<{ comments: CommentView[]; on: boolean } | null> {
  try {
    const res = await fetch(`/api/albums/${encodeURIComponent(slug)}/comments`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return { comments: Array.isArray(data.comments) ? (data.comments as CommentView[]) : [], on: data.on === true };
  } catch {
    return null;
  }
}

export function useAlbumComments(slug: string | null) {
  const [status, setStatus] = useState<CommentsStatus>("loading");
  const [comments, setComments] = useState<CommentView[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** The draft that has just come back from signing in, until its form has it. */
  const [returned, setReturned] = useState<Draft | null>(null);
  const rawTokens = useSyncExternalStore(subscribeTokens, readTokens, () => "");
  const tokens = useMemo(() => parseTokens(rawTokens), [rawTokens]);

  const apply = useCallback((got: Awaited<ReturnType<typeof fetchComments>>) => {
    if (!got) {
      setStatus((s) => (s === "ready" ? s : "error"));
      return;
    }
    setComments(got.comments);
    setStatus(got.on ? "ready" : "off");
  }, []);

  useEffect(() => {
    if (!slug) return;
    let live = true;
    fetchComments(slug).then((got) => {
      if (!live) return;
      apply(got);
      const draft = takeDraft(slug);
      if (draft) {
        setDrafts((d) => ({ ...d, [draftKey(draft.photoId)]: draft.body }));
        setReturned(draft);
      }
    });
    return () => {
      live = false;
    };
  }, [slug, apply]);

  const reload = useCallback(async () => {
    if (slug) apply(await fetchComments(slug));
  }, [slug, apply]);

  const draftOf = useCallback((photoId: string | null) => drafts[draftKey(photoId)] ?? "", [drafts]);
  const setDraft = useCallback((photoId: string | null, body: string) => {
    setDrafts((d) => ({ ...d, [draftKey(photoId)]: body }));
  }, []);
  /** Puts a draft away for the trip to Google or Telegram and back. */
  const keepDraft = useCallback(
    (photoId: string | null, body: string) => {
      try {
        window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ slug, photoId, body }));
      } catch {
        // No storage: they come back to an empty box, which is all this can do.
      }
    },
    [slug],
  );
  const received = useCallback(() => setReturned(null), []);

  /** Null when it was posted, otherwise the reason (a key under comments.errors, or "signed_out"). */
  const post = useCallback(
    async (input: { photoId: string | null; body: string; locale: string }): Promise<string | null> => {
      if (!slug) return "failed";
      try {
        const res = await fetch(`/api/albums/${encodeURIComponent(slug)}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok || !data.comment) return typeof data.error === "string" ? data.error : "failed";
        const comment = data.comment as CommentView;
        setComments((list) => [comment, ...list.filter((c) => c.id !== comment.id)]);
        return null;
      } catch {
        return "failed";
      }
    },
    [slug],
  );

  /** True when it was deleted. */
  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (!slug) return false;
      const ownerToken = tokens[id];
      try {
        const res = await fetch(`/api/albums/${encodeURIComponent(slug)}/comments`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(ownerToken ? { id, ownerToken } : { id }),
        });
        // 404: already gone (hidden or deleted by the photographer).
        if (!res.ok && res.status !== 404) return false;
        setComments((list) => list.filter((c) => c.id !== id));
        forgetToken(id);
        return true;
      } catch {
        return false;
      }
    },
    [slug, tokens],
  );

  const isMine = useCallback((c: CommentView) => c.mine || c.id in tokens, [tokens]);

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

  return {
    status,
    comments,
    byPhoto,
    isMine,
    post,
    remove,
    reload,
    draftOf,
    setDraft,
    keepDraft,
    returned,
    received,
  };
}

export type AlbumComments = ReturnType<typeof useAlbumComments>;
