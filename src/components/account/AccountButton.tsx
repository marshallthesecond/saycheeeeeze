"use client";

// The way to one's account, in the bar at the top of every page. Signed out:
// a person's outline on a phone, "Sign in" from 640px, and a tap opens the
// sign-in sheet right there. Signed in: the first letter of the name, and a
// tap opens the account.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound } from "lucide-react";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { useAccount } from "./AccountProvider";

/** The letter that stands for someone: the first of their name, whole even when it is an emoji. */
export function initialOf(name: string): string {
  return ([...name.trim()][0] ?? "?").toUpperCase();
}

export default function AccountButton({ className = "" }: { className?: string }) {
  const { t, locale } = useT();
  const { status, visitor, askToSignIn } = useAccount();
  const href = `/${locale}/account`;
  const onAccountPage = usePathname() === href;

  if (visitor) {
    return (
      <Link
        href={href}
        aria-label={t("account.yours")}
        aria-current={onAccountPage ? "page" : undefined}
        className={`grid size-7 shrink-0 place-items-center rounded-lg bg-primary text-[12px] font-bold text-primary-foreground transition hover:opacity-90 active:scale-95 ${className}`}
      >
        {initialOf(visitor.name)}
      </Link>
    );
  }
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={(e) => {
        // The account page has the same two buttons, for before scripts have
        // loaded and for when it is not known whether anyone is signed in.
        if (status !== "out" || onAccountPage || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        askToSignIn({ reason: "account" });
      }}
      aria-label={t("account.signIn")}
      className={`flex h-7 shrink-0 items-center rounded-lg bg-[color-mix(in_oklab,var(--background)_90%,transparent)] px-1.5 text-[11px] font-semibold text-foreground/85 backdrop-blur-md transition hover:text-foreground active:scale-95 sm:px-2.5 ${className}`}
    >
      <CircleUserRound aria-hidden className="size-4 sm:hidden" />
      <span className="hidden whitespace-nowrap sm:inline">{t("account.signIn")}</span>
    </Link>
  );
}
