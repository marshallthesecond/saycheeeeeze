"use client";

// The name beside someone's comments, and changing it on the spot: on the
// account page, and in the comment form ("Posting as ..."), because the name
// Google or Telegram gives is a full one and may not be what they want shown.

import { useId, useState } from "react";
import { Pencil } from "lucide-react";
import { hasLink, tidyName } from "@/src/lib/feedback-shared";
import { useT } from "@/src/lib/i18n/LanguageProvider";
import { VISITOR_NAME_MAX } from "@/src/lib/visitor/config";
import { useAccount } from "./AccountProvider";

export default function EditableName({
  name,
  label,
  onChanged,
  className = "",
}: {
  name: string;
  /** What stands there when it is not being changed. */
  label: React.ReactNode;
  onChanged?: (name: string) => void;
  className?: string;
}) {
  const { t } = useT();
  const { setName } = useAccount();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"nameError" | "saveFailed" | null>(null);

  const save = async () => {
    if (busy || draft === null) return;
    const wanted = tidyName(draft);
    if (wanted === name) return setDraft(null);
    if (wanted.length < 1 || hasLink(wanted)) return setError("nameError");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ name: wanted }),
      });
      const data = (await res.json().catch(() => ({}))) as { name?: string };
      if (res.ok && data.name) {
        setName(data.name);
        onChanged?.(data.name);
        setDraft(null);
      } else setError(res.status === 400 ? "nameError" : "saveFailed");
    } catch {
      setError("saveFailed");
    }
    setBusy(false);
  };

  if (draft === null) {
    return (
      <span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setDraft(name);
          }}
          aria-label={t("account.editName")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:text-foreground"
        >
          <Pencil aria-hidden className="size-3.5" />
        </button>
      </span>
    );
  }

  // Not a <form>: this can stand inside the comment's own.
  return (
    <span className="flex w-full min-w-0 flex-col gap-1">
      <span className="flex min-w-0 items-center gap-2">
        <label htmlFor={id} className="sr-only">
          {t("account.nameLabel")}
        </label>
        <input
          id={id}
          value={draft}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save();
            } else if (e.key === "Escape") {
              // Only this, not the photo it may be standing beside.
              e.nativeEvent.stopImmediatePropagation();
              setDraft(null);
            }
          }}
          maxLength={VISITOR_NAME_MAX}
          autoComplete="name"
          aria-invalid={error === "nameError"}
          aria-describedby={error ? `${id}-err` : undefined}
          className="h-9 min-w-0 flex-1 rounded-md bg-background px-2.5 text-base font-normal ring-1 ring-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 aria-[invalid=true]:ring-destructive sm:text-sm"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="btn-glass h-9 shrink-0 whitespace-nowrap px-3 text-[13px] font-semibold"
        >
          {t("account.save")}
        </button>
      </span>
      {error && (
        <span id={`${id}-err`} role="alert" className="text-[12px] font-normal text-destructive">
          {t(`account.${error}`)}
        </span>
      )}
    </span>
  );
}
