"use client";

// On a private gallery opened with its code by someone without an account: an
// offer to keep it. One line and a button, gone for good once closed.
//
// Signing in is all it takes: the callback puts every gallery this browser has
// opened on the account (api/account/callback).

import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { useAccount } from "./AccountProvider";

const KEY = "sc:save-gallery-closed";
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
function isClosed(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export default function SaveGalleryNotice() {
  const { t } = useT();
  const { status, askToSignIn } = useAccount();
  const closed = useSyncExternalStore(subscribe, isClosed, () => true);
  if (closed || status !== "out") return null;

  return (
    <div className="mx-4 my-3 flex items-center gap-3 rounded-lg bg-card py-2 pl-3 pr-1.5 ring-1 ring-border sm:mx-auto sm:w-fit">
      <p className="min-w-0 flex-1 text-[13px] leading-snug">{t("account.saveGallery")}</p>
      <button
        type="button"
        onClick={() => askToSignIn({ reason: "gallery" })}
        className="btn-glass h-8 shrink-0 whitespace-nowrap px-3 text-[12.5px] font-semibold"
      >
        {t("account.save")}
      </button>
      <button
        type="button"
        onClick={() => {
          try {
            window.localStorage.setItem(KEY, "1");
          } catch {
            // It comes back on the next visit; nothing worse.
          }
          for (const l of listeners) l();
        }}
        aria-label={t("common.close")}
        className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:text-foreground"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
