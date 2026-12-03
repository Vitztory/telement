"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { fetchAIEnabled } from "@/services/ai";
import { SparkIcon, cx } from "@/components/ui";
import { useUserState, userActions } from "@/state/userStore";

/** Opt-in switch for AI personalization, with a plain-language explanation of what is shared. */
export function AIConsentToggle({ className }: { className?: string }) {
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
    <div className={cx("space-y-2 rounded-2xl bg-sunken/70 p-4", className)}>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold" id="ai-toggle-label">
            <SparkIcon className="text-brand" /> {t("toggleLabel")}
          </p>
          <p className="text-sm text-ink-soft">{t("toggleHint")}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="ai-toggle-label"
          onClick={() => userActions.setAIConsent(!on)}
          className={cx("relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300", on ? "bg-lens" : "bg-track")}
        >
          <span aria-hidden className={cx("absolute top-1 h-6 w-6 rounded-full bg-white shadow-soft transition-all duration-300", on ? "start-7" : "start-1")} />
        </button>
      </div>
      <details className="group text-sm">
        <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold text-brand">{t("whatsShared")}</summary>
        <div className="mt-1 space-y-2 text-ink-soft">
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
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand" title={t("badge")}>
      <SparkIcon className="h-3 w-3" /> {label ?? t("badge")}
    </span>
  );
}
