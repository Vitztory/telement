"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  analyze,
  createEmptyState,
  type Answer,
  type BeatStatus,
  type ChapterId,
  type CheckIn,
  type HypothesisReaction,
  type UserState,
} from "@/domain";
import { CONTENT } from "@/content";
import { profileRepository, STORAGE_KEY } from "@/services/storage";
import { clearCachedInsights } from "@/services/ai/client";
import { clearUiPrefs } from "./uiStore";

/**
 * Tiny client-side store for the user's progress.
 * - Reads/writes through the ProfileRepository (localStorage for now).
 * - Exposes `useUserState()` (null until loaded in the browser) and
 *   `useAnalysis()` (the derived Element profile, pathways and patterns).
 */

let cache: UserState | undefined;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function getSnapshot(): UserState {
  if (!cache) cache = profileRepository.load() ?? createEmptyState();
  return cache;
}

function getServerSnapshot(): UserState | null {
  return null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep multiple open tabs in sync.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    cache = undefined;
    emit();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function update(fn: (s: UserState) => UserState) {
  cache = { ...fn(getSnapshot()), updatedAt: new Date().toISOString() };
  profileRepository.save(cache);
  emit();
}

export function useUserState(): UserState | null {
  return useSyncExternalStore<UserState | null>(subscribe, getSnapshot, getServerSnapshot);
}

export function useAnalysis() {
  const state = useUserState();
  const analysis = useMemo(() => (state ? analyze(state, CONTENT) : null), [state]);
  return { state, analysis };
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random());

export const userActions = {
  setAnswer(questionId: string, answer: Answer | undefined) {
    update((s) => {
      const answers = { ...s.answers };
      if (answer) answers[questionId] = answer;
      else delete answers[questionId];
      return { ...s, answers };
    });
  },
  /** "Start over": clears answers and the journey's hunch reactions and real-world check. */
  resetAnswers() {
    update((s) => ({ ...s, answers: {}, hypotheses: undefined, beat: undefined }));
  },
  /** Records (or with `undefined`, removes) the reaction to the hunch shown after a chapter. UI-only, never scored. */
  setHypothesisReaction(checkpoint: ChapterId, id: string, reaction: HypothesisReaction | undefined) {
    update((s) => {
      const rest = (s.hypotheses ?? []).filter((r) => r.checkpoint !== checkpoint);
      const hypotheses = reaction ? [...rest, { checkpoint, id, reaction }] : rest;
      return { ...s, hypotheses: hypotheses.length ? hypotheses : undefined };
    });
  },
  setBeat(beat: BeatStatus) {
    update((s) => ({ ...s, beat }));
  },
  addExperiment(experimentId: string, clusterId: string) {
    update((s) =>
      s.experiments.some((e) => e.experimentId === experimentId && e.status !== "dropped")
        ? s
        : {
            ...s,
            experiments: [
              ...s.experiments.filter((e) => e.experimentId !== experimentId),
              { experimentId, clusterId, status: "active", startedAt: new Date().toISOString() },
            ],
          },
    );
  },
  dropExperiment(experimentId: string) {
    update((s) => ({ ...s, experiments: s.experiments.filter((e) => e.experimentId !== experimentId) }));
  },
  addCheckIn(input: Omit<CheckIn, "id" | "createdAt">) {
    update((s) => ({
      ...s,
      checkIns: [...s.checkIns, { ...input, id: newId(), createdAt: new Date().toISOString() }],
      experiments: s.experiments.map((e) =>
        e.experimentId === input.experimentId ? { ...e, status: "completed" } : e,
      ),
    }));
  },
  /** Manual Global / Israel choice (overrides the location answer and language default). */
  setRegion(regionId: string) {
    update((s) => ({ ...s, regionId }));
  },
  /** Opt-in for "Personalize with AI". Turning it off also clears cached AI text. */
  setAIConsent(consent: boolean) {
    update((s) => ({ ...s, aiConsent: consent || undefined }));
    if (!consent) clearCachedInsights();
  },
  replaceState(next: UserState) {
    update(() => next);
  },
  /** "Clear all data": answers, experiments, check-ins, AI text and UI-only prefs (ticked steps, reveal seen). */
  clearAll() {
    profileRepository.clear();
    clearCachedInsights();
    clearUiPrefs();
    cache = createEmptyState();
    emit();
  },
};
