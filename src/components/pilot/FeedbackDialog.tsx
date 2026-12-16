"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cx } from "@/components/ui";
import { FeedbackForm, useFeedbackAvailable } from "./FeedbackForm";

/**
 * A quiet "Send pilot feedback" link (in the footer) that opens the feedback form in a modal dialog.
 * Uses the native <dialog>: focus moves in, Escape closes, focus returns to the link.
 * Renders nothing while the pilot isn't running (no server to store feedback).
 */
export function FeedbackTrigger({ className }: { className?: string }) {
  const t = useTranslations("Feedback");
  const available = useFeedbackAvailable();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else d.setAttribute("open", "");
  }, [open]);

  if (!available) return null;

  const show = () => {
    // A fresh form each time after a successful send.
    if (sent) {
      setRound((r) => r + 1);
      setSent(false);
    }
    setOpen(true);
  };
  const close = () => {
    const d = ref.current;
    if (d && typeof d.close === "function" && d.open) d.close();
    else d?.removeAttribute("open");
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        className={cx("min-h-11 font-semibold text-ink-soft underline underline-offset-4 hover:text-ink", className)}
      >
        {t("trigger")}
      </button>
      {open && (
        <dialog
          ref={ref}
          aria-label={t("dialogLabel")}
          onClose={() => setOpen(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) close(); // click on the backdrop
          }}
          className="m-auto w-[min(36rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-card border border-line bg-card p-0 text-ink shadow-lift backdrop:bg-ink/40 backdrop:backdrop-blur-sm"
        >
          <div className="relative p-5 sm:p-7">
            <button
              type="button"
              onClick={close}
              className="absolute end-3 top-3 grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-sunken hover:text-ink"
            >
              <span aria-hidden className="text-2xl leading-none">
                ×
              </span>
              <span className="sr-only">{t("close")}</span>
            </button>
            <FeedbackForm key={round} className="pe-8" onSent={() => setSent(true)} />
          </div>
        </dialog>
      )}
    </>
  );
}

/** The feedback card under the Discover finish screen. */
export function FeedbackCard() {
  const available = useFeedbackAvailable();
  if (!available) return null;
  return (
    <section className="mt-6 rounded-card border border-line bg-card p-5 shadow-soft sm:p-7">
      <FeedbackForm />
    </section>
  );
}
