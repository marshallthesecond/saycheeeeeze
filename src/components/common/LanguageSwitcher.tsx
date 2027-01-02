"use client";

// The language, at the top of every page: the one in use, and the other two
// when it is pressed (Marshall, 2027-01-02; the three side by side before).
//
// The button opens downwards into a list on the same ground, so it reads as
// one piece growing rather than a menu appearing. Navigating rewrites the
// locale segment of the current path, so switching keeps you on the same page,
// with its ?p= and #samples.

import { usePathname, useRouter } from "next/navigation";
import { localeShort, pathWithLocale, type Locale } from "@/src/lib/i18n/config";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { rememberLocale } from "@/src/lib/i18n/rememberLocale";
import LanguageList from "./LanguageList";

export default function LanguageSwitcher({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale: active, t } = useT();

  const switchTo = (next: Locale) => {
    // Remember the choice so middleware can honour it on a bare "/" visit.
    rememberLocale(next);
    router.push(`${pathWithLocale(pathname, next)}${window.location.search}${window.location.hash}`);
  };

  return (
    <LanguageList
      label={t("common.language")}
      active={active}
      className={className}
      option={(loc, props) => (
        <button {...props} type="button" onClick={() => switchTo(loc)}>
          {localeShort[loc]}
        </button>
      )}
    />
  );
}