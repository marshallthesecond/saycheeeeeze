// Any address under a language that no page answers (/en/no-such-page).
// Without this, Next showed its own bare white 404 for those, the one white
// page left once every page went black (2026-12-15). Now they get the site's
// 404, ../not-found.tsx, in the visitor's language. A catch-all is the lowest
// match, so every real page still wins.

import { notFound } from "next/navigation";

export default function Missing() {
  notFound();
}
