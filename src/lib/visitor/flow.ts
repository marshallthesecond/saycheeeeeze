// A sign-in on its way: where it returns to, and how a page is told that it
// did not go through.

import "server-only";

import { safeNext, type SignInProblem } from "./config";

export interface SignInFlow {
  next: string;
  /** Adding a second method to an account, not signing in. */
  connect: boolean;
}

export function readFlow(raw: string | undefined): SignInFlow {
  try {
    const flow = JSON.parse(raw ?? "") as { next?: unknown; connect?: unknown };
    return { next: safeNext(flow.next), connect: flow.connect === true };
  } catch {
    return { next: "/", connect: false };
  }
}

/** `next` with ?signin=<problem> (or ?connect=<problem>) before its #fragment. */
export function withProblem(next: string, problem: SignInProblem, connect: boolean): string {
  const url = new URL(next, "https://site.invalid");
  url.searchParams.set(connect ? "connect" : "signin", problem);
  return `${url.pathname}${url.search}${url.hash}`;
}
