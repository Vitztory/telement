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
import { logPilotEvent, onRestoredData } from "./pilotStore";
import { clearLocalChat } from "./advisorStore";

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
    logPilotEvent({ type: "answer", questionId, answer: answer ?? null });
  },
  /** "Start over": clears answers and the journey's hunch reactions and real-world check. */
  resetAnswers() {
    update((s) => ({ ...s, answers: {}, hypotheses: undefined, beat: undefined }));
    logPilotEvent({ type: "restart" });
  },
  /** Records (or with `undefined`, removes) the reaction to the hunch shown after a chapter. UI-only, never scored. */
  setHypothesisReaction(checkpoint: ChapterId, id: string, reaction: HypothesisReaction | undefined) {
    update((s) => {
      const rest = (s.hypotheses ?? []).filter((r) => r.checkpoint !== checkpoint);
      const hypotheses = reaction ? [...rest, { checkpoint, id, reaction }] : rest;
      return { ...s, hypotheses: hypotheses.length ? hypotheses : undefined };
    });
    logPilotEvent({ type: "hypothesis", checkpoint, hypothesisId: id, reaction: reaction ?? null });
  },
  setBeat(beat: BeatStatus) {
    update((s) => ({ ...s, beat }));
    logPilotEvent({ type: "beat", status: beat });
  },
  addExperiment(experimentId: string, clusterId: string) {
    if (!getSnapshot().experiments.some((e) => e.experimentId === experimentId && e.status !== "dropped"))
      logPilotEvent({ type: "experiment", action: "added", experimentId, clusterId });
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
    const dropped = getSnapshot().experiments.find((e) => e.experimentId === experimentId);
    if (dropped) logPilotEvent({ type: "experiment", action: "dropped", experimentId, clusterId: dropped.clusterId });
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
    // Ratings only: the free-text note never leaves this device.
    logPilotEvent({ type: "checkIn", experimentId: input.experimentId, energy: input.energy, ease: input.ease, wantMore: input.wantMore });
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
  /**
   * "Clear this device": answers, experiments, check-ins, the advisor chat, AI text and UI-only prefs (ticked steps, reveal seen).
   * Server data (pilot) is deleted separately, with "Delete my data from our server".
   */
  clearAll() {
    logPilotEvent({ type: "restart" });
    profileRepository.clear();
    clearLocalChat();
    clearCachedInsights();
    clearUiPrefs();
    cache = createEmptyState();
    emit();
  },
};

/**
 * A sign-in link restored the pilot data on this device: the saved map (answers, hunch reactions, real-world
 * check) and the plan replace what is in this browser. Check-ins aren't restored (their notes are never sent).
 */
onRestoredData((d) => {
  update((s) => ({
    ...s,
    answers: d.answers ?? {},
    hypotheses: d.hypotheses?.length ? d.hypotheses : undefined,
    beat: d.beat,
    experiments: d.experiments ?? [],
    ...(d.regionId ? { regionId: d.regionId } : {}),
    updatedAt: new Date().toISOString(),
  }));
});
