"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useMessages, useTranslations } from "next-intl";
import type { Analysis } from "@/domain";
import { buildReportPayload } from "@/services/report/payload";
import { renderReport } from "@/services/report/render";
import type { SendReportResponse, SendReportStatus } from "@/services/report/schema";
import { Button, cx } from "@/components/ui";
import { useRegion } from "@/state/useRegion";

let enabledPromise: Promise<boolean> | null = null;
function fetchEmailEnabled(): Promise<boolean> {
  enabledPromise ??= fetch("/api/send-report")
    .then((r) => r.json() as Promise<{ enabled?: boolean }>)
    .then((b) => b.enabled === true)
    .catch(() => false);
  return enabledPromise;
}

type UiStatus = "idle" | "sending" | SendReportStatus;

/**
 * "Email or save my report". The address only lives in this component's state:
 * it's never written to storage, and it's cleared after sending.
 */
export function EmailReport({ analysis }: { analysis: Analysis }) {
  const t = useTranslations("Report");
  const locale = useLocale();
  const messages = useMessages();
  const { regionId } = useRegion();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState<UiStatus>("idle");

  useEffect(() => {
    let cancelled = false;
    fetchEmailEnabled().then((e) => !cancelled && setEnabled(e));
    return () => {
      cancelled = true;
    };
  }, []);

  const payload = () => buildReportPayload(analysis, locale, regionId);
  const today = () => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date());

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("/api/send-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), website, report: payload() }),
      });
      const body = (await res.json()) as SendReportResponse;
      setStatus(body.status);
      if (body.status === "sent") setEmail("");
    } catch {
      setStatus("error");
    }
  };

  const download = () => {
    const { html } = renderReport(payload(), messages as Record<string, unknown>, {
      date: today(),
      appUrl: `${window.location.origin}/${locale}`,
      channel: "download",
    });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `element-compass-report-${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const message =
    status === "sent" || status === "invalid" || status === "rateLimited" || status === "unavailable" || status === "error" ? t(status) : null;

  return (
    <div className="space-y-5">
      {enabled !== false && (
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <label htmlFor="report-email" className="block text-sm font-semibold">
            {t("emailLabel")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="report-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              required
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (status !== "sending") setStatus("idle");
              }}
              placeholder={t("emailPlaceholder")}
              aria-describedby="report-email-privacy report-email-status"
              className="min-h-11 flex-1 rounded-xl border border-line bg-paper px-4 text-base text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none rtl:text-right"
            />
            {/* Honeypot: hidden from people and assistive tech; bots tend to fill it. */}
            <div aria-hidden className="sr-only">
              <label htmlFor="report-website">{t("honeypotLabel")}</label>
              <input id="report-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
            <Button type="submit" disabled={status === "sending" || email.trim().length < 6 || enabled === null}>
              {status === "sending" ? t("sending") : t("send")}
            </Button>
          </div>
          <p id="report-email-privacy" className="text-xs text-ink-soft">
            {t("privacyLine")}
          </p>
        </form>
      )}

      <p
        id="report-email-status"
        role="status"
        aria-live="polite"
        className={cx(
          "text-sm font-medium",
          !message && enabled !== false && "sr-only",
          status === "sent" && "text-opportunity-deep",
          (status === "invalid" || status === "error" || status === "rateLimited") && "text-danger",
          (status === "unavailable" || (enabled === false && status === "idle")) && "text-ink-soft",
        )}
      >
        {enabled === false && status === "idle" ? t("unavailable") : message}
      </p>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button variant="secondary" onClick={download}>
          {t("download")}
        </Button>
        <span className="text-xs text-ink-soft">{t("downloadHint")}</span>
      </div>
    </div>
  );
}
