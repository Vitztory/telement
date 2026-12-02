"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { fetchAIEnabled } from "@/services/ai";
import { cx } from "@/components/ui";
import { useUserState, userActions } from "@/state/userStore";

/** Opt-in switch for AI personalization, with a plain-language explanation of what is shared. */
export function AIConsentToggle() {
  const t = useTranslations("AI");
  const state = useUserState();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchAIEnabled().then((e) => !cancelled && setEnabled(e));
    return () => {
      cancelled = true;
    };
  }, []);
  if (!state) return null;
  const on = state.aiConsent === true;

  return (
    <div className="space-y-2 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium" id="ai-toggle-label">
            ✦ {t("toggleLabel")}
          </p>
          <p className="text-sm text-ink-soft">{t("toggleHint")}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="ai-toggle-label"
          onClick={() => userActions.setAIConsent(!on)}
          className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-brand" : "bg-black/15")}
        >
          <span
            aria-hidden
            className={cx(
              "absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all",
              on ? "start-6" : "start-1",
            )}
          />
        </button>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-brand">{t("whatsShared")}</summary>
        <div className="mt-2 space-y-2 text-ink-soft">
          <p>{t("sharedIntro")}</p>
          <ul className="list-disc space-y-1 ps-5">
            {t("sharedItems")
              .split("|")
              .map((item) => (
                <li key={item}>{item}</li>
              ))}
          </ul>
          <p className="font-medium text-ink">{t("sharedNever")}</p>
        </div>
      </details>
      {on && enabled === false && <p className="text-sm text-ink-soft">{t("unavailable")}</p>}
    </div>
  );
}

export function AIBadge({ label }: { label?: string }) {
  const t = useTranslations("AI");
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand" title={t("badge")}>
      ✦ {label ?? t("badge")}
    </span>
  );
}
