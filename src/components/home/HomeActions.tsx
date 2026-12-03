"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, buttonClass } from "@/components/ui";
import { useUserState } from "@/state/userStore";

/** Start / resume buttons, depending on saved progress. */
export function HomeActions() {
  const t = useTranslations("Home");
  const state = useUserState();
  const answered = state ? Object.keys(state.answers).length : 0;

  return (
    <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
      <Link href="/discover" className={buttonClass("lens", "lg")}>
        {answered > 0 ? t("resume") : t("start")}
        <ArrowIcon />
      </Link>
      {answered > 0 && (
        <Link href="/profile" className={buttonClass("secondary", "lg")}>
          {t("seeProfile")}
        </Link>
      )}
    </div>
  );
}
