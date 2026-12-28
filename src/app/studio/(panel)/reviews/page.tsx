// Reviews and comments (Marshall, 2026-12-28): what clients wrote under their
// private galleries and what visitors wrote on the albums, newest first. Both
// are on the site the moment they are written; here they are hidden, pinned,
// answered or deleted. Two tabs, by ?tab=.

import type { Metadata } from "next";
import Link from "next/link";
import FeedbackList from "@/src/components/studio/feedback/FeedbackList";
import { STUDIO_REVIEWS } from "@/src/lib/studio/config";
import {
  FeedbackNotSetUp,
  listStudioComments,
  listStudioReviews,
  type StudioComment,
  type StudioReview,
} from "@/src/lib/studio/feedback";
import { formatWhen } from "@/src/lib/studio/format";
import { getStudioDictionary, translator } from "@/src/lib/studio/i18n";
import { getStudioLocale } from "@/src/lib/studio/locale";
import { requireStudio } from "@/src/lib/studio/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getStudioDictionary(await getStudioLocale()));
  return { title: t("feedback.title") };
}

export default async function StudioReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireStudio();
  const locale = await getStudioLocale();
  const t = translator(await getStudioDictionary(locale));
  const tab = (await searchParams).tab === "comments" ? "comments" : "reviews";

  let reviews: StudioReview[];
  let comments: StudioComment[];
  try {
    [reviews, comments] = await Promise.all([listStudioReviews(session), listStudioComments(session)]);
    // Dates printed here, on the server: the browser's locale data can differ.
    reviews = reviews.map((r) => ({ ...r, when: formatWhen(r.date, locale) }));
    comments = comments.map((c) => ({ ...c, when: formatWhen(c.date, locale) }));
  } catch (e) {
    if (!(e instanceof FeedbackNotSetUp)) throw e;
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold leading-tight">{t("feedback.title")}</h1>
        <p className="mt-4 max-w-prose rounded-lg border border-border bg-card px-4 py-3 text-sm">{t("feedback.notSetUp")}</p>
      </div>
    );
  }

  const tabs = [
    { key: "reviews", href: STUDIO_REVIEWS, label: t("feedback.tabs.reviews"), count: reviews.length },
    { key: "comments", href: `${STUDIO_REVIEWS}?tab=comments`, label: t("feedback.tabs.comments"), count: comments.length },
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold leading-tight">{t("feedback.title")}</h1>
      <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{t("feedback.blurb")}</p>

      <nav aria-label={t("feedback.title")} className="mt-6 border-b border-border">
        <ul className="-mb-px flex gap-6">
          {tabs.map((item) => {
            const active = item.key === tab;
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm transition ${
                    active
                      ? "border-foreground font-semibold text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                  <span className="tabular-nums text-muted-foreground">{item.count}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {tab === "reviews" ? (
        <FeedbackList key="reviews" kind="reviews" reviews={reviews} />
      ) : (
        <FeedbackList key="comments" kind="comments" comments={comments} />
      )}
    </div>
  );
}
