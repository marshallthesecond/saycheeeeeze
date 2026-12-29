"use client";

// Who is signed in, for every page of the site, and the sign-in sheet any of
// them can open (Marshall, 2026-12-29).
//
// The pages are built once and cached, so none of them can know who is
// reading. The browser asks /api/account/me after the page is there, and only
// when the hint cookie says somebody is signed in: for everyone else there is
// no request at all.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  SIGN_IN_PROBLEMS,
  VISITOR_HINT_COOKIE,
  type SignInProblem,
  type VisitorView,
} from "@/src/lib/visitor/config";
import SignInSheet from "./SignInSheet";

/** What the person was about to do: it is the sheet's title. */
export type SignInReason = "account" | "comment" | "gallery";

export interface SignInRequest {
  reason: SignInReason;
  /** Where to come back to. This page, unless said otherwise. */
  next?: string;
  /** Called as the browser leaves for Google or Telegram: the moment to put a draft away. */
  onLeave?: () => void;
}

interface AccountValue {
  /** "unknown" until the browser has been asked, and when Supabase does not answer. */
  status: "unknown" | "out" | "in";
  visitor: VisitorView | null;
  askToSignIn: (request: SignInRequest) => void;
  /** The sign-in sheet is open: nothing behind it should take the focus. */
  asking: boolean;
  /** After changing the name. */
  setName: (name: string) => void;
}

const AccountContext = createContext<AccountValue>({
  status: "unknown",
  visitor: null,
  askToSignIn: () => {},
  asking: false,
  setName: () => {},
});

type Known = Pick<AccountValue, "status" | "visitor">;
const UNKNOWN: Known = { status: "unknown", visitor: null };

// What was learnt last, for when the language is switched: the layout, and
// this with it, is made anew.
let known: Known = UNKNOWN;
function remember(who: Known): Known {
  known = who;
  return who;
}

function hasHint(): boolean {
  return document.cookie.split("; ").some((c) => c === `${VISITOR_HINT_COOKIE}=1`);
}

async function whoIsIt(): Promise<Known> {
  if (!hasHint()) return { status: "out", visitor: null };
  try {
    const res = await fetch("/api/account/me", { cache: "no-store" });
    const { visitor } = (await res.json()) as { visitor?: VisitorView | null };
    // Neither somebody nor nobody: the server could not tell.
    if (visitor === undefined) return UNKNOWN;
    return visitor ? { status: "in", visitor } : { status: "out", visitor: null };
  } catch {
    return UNKNOWN;
  }
}

/** Takes ?signin=<problem> off the address and returns it. */
function takeProblem(): SignInProblem | null {
  const url = new URL(window.location.href);
  const raw = url.searchParams.get("signin");
  if (raw === null) return null;
  url.searchParams.delete("signin");
  // Supabase adds the reason after a #, and browsers carry it along.
  const hash = url.hash.startsWith("#error=") ? "" : url.hash;
  // null, not history.state: with its own state in hand Next takes the call for
  // its own and puts the old address back at the next change.
  window.history.replaceState(null, "", `${url.pathname}${url.search}${hash}`);
  return SIGN_IN_PROBLEMS.find((p) => p === raw) ?? null;
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [who, setWho] = useState<Known>(known);
  const [request, setRequest] = useState<SignInRequest | null>(null);
  const [problem, setProblem] = useState<SignInProblem | null>(null);

  useEffect(() => {
    let live = true;
    const ask = async () => {
      const answer = remember(await whoIsIt());
      if (!live) return;
      setWho(answer);
      const went = takeProblem();
      // Pressing Cancel at Google is not a problem to report.
      if (went && went !== "cancelled" && answer.status !== "in") {
        setProblem(went);
        setRequest({ reason: "account" });
      }
    };
    void ask();
    // Back from Google with the Back button: the page returns as it was left,
    // the sheet still open and possibly no longer true.
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setRequest(null);
      void ask();
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      live = false;
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  const askToSignIn = useCallback((r: SignInRequest) => {
    setProblem(null);
    setRequest(r);
  }, []);
  const setName = useCallback((name: string) => {
    setWho((w) => remember(w.visitor ? { ...w, visitor: { ...w.visitor, name } } : w));
  }, []);
  const close = useCallback(() => setRequest(null), []);

  const asking = request !== null;
  const value = useMemo(() => ({ ...who, askToSignIn, asking, setName }), [who, askToSignIn, asking, setName]);
  return (
    <AccountContext.Provider value={value}>
      {children}
      {request && <SignInSheet request={request} problem={problem} onClose={close} />}
    </AccountContext.Provider>
  );
}

export const useAccount = (): AccountValue => useContext(AccountContext);
