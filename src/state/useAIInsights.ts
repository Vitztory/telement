"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { buildAIBrief, marketOutlookFor } from "@/domain";
import { CLUSTERS, EXPERIMENTS, MARKET, QUESTIONS, getRegion } from "@/content";
import { fetchAIEnabled, insightsCacheKey, readCachedInsights, requestInsights, type AIInsights } from "@/services/ai";
import { useAnalysis } from "./userStore";
import { useRegion } from "./useRegion";

export type AIStatus = "off" | "loading" | "ready" | "fallback" | "notCached";

/**
 * AI insights for the current profile version.
 * - Only active when the person opted in.
 * - `fetchIfMissing` (Profile screen) triggers the single combined request;
 *   other screens only read the cache.
 */
export function useAIInsights({ fetchIfMissing = false }: { fetchIfMissing?: boolean } = {}) {
  const { state, analysis } = useAnalysis();
  const locale = useLocale();
  const { regionId } = useRegion();
  const consent = state?.aiConsent === true;

  const brief = useMemo(
    () =>
      consent && state && analysis && analysis.profile.answeredCount > 0
        ? buildAIBrief({
            analysis,
            answers: state.answers,
            questions: QUESTIONS,
            clusters: CLUSTERS,
            experiments: EXPERIMENTS,
            locale,
            regionId,
            activeExperimentIds: state.experiments.filter((e) => e.status === "active").map((e) => e.experimentId),
            marketOf: (id) => {
              const o = marketOutlookFor(id, MARKET, getRegion(regionId));
              return o ? { demand: o.demand, emerging: o.emerging.map((e) => e.id) } : undefined;
            },
          })
        : null,
    [consent, state, analysis, locale, regionId],
  );
  const key = brief ? insightsCacheKey(brief) : null;
  const cached = useMemo(() => (brief ? readCachedInsights(brief) : null), [brief]);
  const [fetched, setFetched] = useState<{ key: string; insights: AIInsights | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!fetchIfMissing || !brief || !key || cached) return;
    let cancelled = false;
    fetchAIEnabled()
      .then((enabled) => (enabled ? requestInsights(brief) : null))
      .then((insights) => {
        if (!cancelled) setFetched({ key, insights });
      });
    return () => {
      cancelled = true;
    };
  }, [fetchIfMissing, brief, key, cached, attempt]);

  const insights = cached ?? (fetched?.key === key ? fetched.insights : null);
  const status: AIStatus = !brief
    ? "off"
    : insights
      ? "ready"
      : fetched?.key === key
        ? "fallback"
        : fetchIfMissing
          ? "loading"
          : "notCached";

  return {
    insights,
    status,
    retry: () => {
      setFetched(null);
      setAttempt((a) => a + 1);
    },
  };
}
