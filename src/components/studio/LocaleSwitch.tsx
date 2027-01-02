"use client";

// EN / RU / UZ for the Studio: the site's language button (LanguageList), with
// a form and a Server Action behind it rather than an address. The site's
// switcher rewrites the /[locale]/ part of the address, and the Studio's
// address has none.

import LanguageList from "@/src/components/common/LanguageList";
import { localeShort, type Locale } from "@/src/lib/i18n/config";
import { setStudioLocale } from "@/src/app/studio/actions";

export default function LocaleSwitch({ active, label, up }: { active: Locale; label: string; up?: boolean }) {
  return (
    <form action={setStudioLocale}>
      <LanguageList
        label={label}
        active={active}
        up={up}
        option={(loc, props) => (
          <button {...props} type="submit" name="locale" value={loc}>
            {localeShort[loc]}
          </button>
        )}
      />
    </form>
  );
}
