"use client";

import { useTranslations } from "next-intl";
import { LEARNING_METHOD_CATEGORIES } from "@/content";
import { ChevronIcon, SectionTitle } from "@/components/ui";

/**
 * Optional inspiration: ways to learn and explore, folded into five categories so the
 * page stays calm. Nothing here is tracked or saved; it only widens how an experiment can be done.
 */
export function LearningMethods() {
  const t = useTranslations("Experiments");
  const tm = useTranslations("learningMethods");
  return (
    <section>
      <SectionTitle title={t("methodsTitle")} body={t("methodsSubtitle")} />
      <div className="space-y-3">
        {LEARNING_METHOD_CATEGORIES.map((c) => (
          <details key={c.id} className="group rounded-card border border-line bg-card transition-colors open:border-brand/25">
            <summary className="flex min-h-14 cursor-pointer items-center gap-3 rounded-card px-5 py-4 transition-colors hover:bg-sunken/70 sm:px-6">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold">{tm(`${c.id}.title`)}</h3>
                <p className="text-sm text-ink-soft">{t("methodsCount", { count: c.methodIds.length })}</p>
              </div>
              <ChevronIcon className="text-ink-faint transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <div className="animate-fade-up space-y-4 px-5 pb-6 sm:px-6">
              <p className="text-sm text-ink-soft">{tm(`${c.id}.hint`)}</p>
              <ul className="flex flex-wrap gap-2">
                {c.methodIds.map((id) => (
                  <li key={id} className="rounded-full bg-sunken px-3 py-1.5 text-sm">
                    {tm(`${c.id}.methods.${id}`)}
                  </li>
                ))}
              </ul>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
