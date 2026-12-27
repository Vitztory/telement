"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button, buttonClass } from "@/components/ui";
import { pilotActions } from "@/state/pilotStore";
import { userActions, useUserState } from "@/state/userStore";
import { clearChat } from "@/state/advisorChatStore";
import { snapshotToState, tokenFromHash } from "@/services/pilot/restore";
import { RestoreRequest } from "./RestoreRequest";

type Phase = "reading" | "noLink" | "ready" | "working" | "done" | "invalidLink" | "rateLimited" | "error";

/**
 * Opened from the magic link. The token is read from the #t= fragment and removed from the address bar
 * at once (so it isn't left in history, bookmarks or a shared screen). Nothing is used up until the
 * person presses the button: email scanners that open links can't spend it.
 * Opened without a link (e.g. from "already in the pilot on another device?"), or when a link fails,
 * it offers the form that emails a new one.
 */
export function RestoreView() {
  const t = useTranslations("Restore");
  const state = useUserState();
  const token = useRef<string | null>(null);
  const [phase, setPhase] = useState<Phase>("reading");
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    token.current = tokenFromHash(window.location.hash);
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    // Deferred one tick so the address bar is already clean when the page updates.
    const id = window.setTimeout(() => setPhase(token.current ? "ready" : "noLink"), 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (phase !== "reading" && phase !== "ready" && phase !== "working" && phase !== "noLink") statusRef.current?.focus();
  }, [phase]);

  const confirm = async () => {
    if (!token.current) return;
    setPhase("working");
    const r = await pilotActions.confirmRestore(token.current);
    if (r.status !== "ok") return setPhase(r.status);
    token.current = null;
    clearChat(); // the advisor picks up the saved conversation, if there is one
    userActions.replaceState(snapshotToState(r.snapshot));
    setPhase("done");
  };

  const hasLocalData = Boolean(state && (Object.keys(state.answers).length || state.experiments.length));

  return (
    <section aria-labelledby="restore-title" className="mx-auto max-w-xl space-y-5 rounded-card border border-line bg-card p-6 shadow-soft sm:p-8">
      <h1 id="restore-title" className="text-2xl font-extrabold sm:text-3xl">
        {t("title")}
      </h1>

      {(phase === "ready" || phase === "working") && (
        <>
          <p className="leading-relaxed">{t("body")}</p>
          {hasLocalData && <p className="rounded-2xl bg-attitude-soft/70 p-4 text-sm leading-relaxed">{t("replaceWarning")}</p>}
          <Button variant="primary" size="lg" disabled={phase === "working"} onClick={() => void confirm()}>
            {phase === "working" ? t("working") : t("confirm")}
          </Button>
          <p className="text-sm text-ink-soft">{t("notMe")}</p>
        </>
      )}

      {phase === "done" && (
        <div ref={statusRef} tabIndex={-1} role="status" className="space-y-4 focus:outline-none">
          <p className="leading-relaxed">{t("done")}</p>
          <Link href="/profile" className={buttonClass("primary")}>
            {t("toProfile")}
          </Link>
        </div>
      )}

      {(phase === "invalidLink" || phase === "rateLimited" || phase === "error") && (
        <div ref={statusRef} tabIndex={-1} role="status" className="focus:outline-none">
          <p className="leading-relaxed">{t(phase)}</p>
        </div>
      )}

      {(phase === "noLink" || phase === "invalidLink" || phase === "rateLimited" || phase === "error") && <RestoreRequest heading="h2" />}
    </section>
  );
}
