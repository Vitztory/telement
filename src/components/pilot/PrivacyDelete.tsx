"use client";

import { useTranslations } from "next-intl";
import { usePilot } from "@/state/pilotStore";
import { PilotPanel } from "./PilotPanel";

/** The deletion control on /privacy: the pilot panel, or a plain note when this browser has nothing on our server. */
export function PrivacyDelete() {
  const t = useTranslations("Privacy");
  const { enabled, choice } = usePilot();
  if (enabled && choice?.status === "joined") return <PilotPanel showPrivacyLink={false} />;
  return <p className="text-sm text-ink-soft">{t("deleteNone")}</p>;
}
