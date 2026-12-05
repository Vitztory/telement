import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Journey state lives only in this browser's storage, and "Start over" / "Clear all data" wipe it. */
function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
    dump: () => [...map.values()].join("\n"),
  };
}

describe("journey state in the user store", () => {
  let storage: ReturnType<typeof memoryStorage>;
  beforeEach(() => {
    vi.resetModules();
    storage = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage, addEventListener() {}, removeEventListener() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("records one reaction per checkpoint, can undo it, and 'Start over' clears it with the beat", async () => {
    const { userActions } = await import("@/state/userStore");
    const { profileRepository } = await import("@/services/storage");
    userActions.setAnswer("energyCare", { kind: "energy", value: 5 });
    userActions.setHypothesisReaction("flow", "passion:passion.healthWellbeing", "close");
    userActions.setHypothesisReaction("flow", "passion:passion.healthWellbeing", "spotOn");
    userActions.setBeat("later");
    expect(profileRepository.load()?.hypotheses).toEqual([{ checkpoint: "flow", id: "passion:passion.healthWellbeing", reaction: "spotOn" }]);
    expect(profileRepository.load()?.beat).toBe("later");

    userActions.setHypothesisReaction("flow", "passion:passion.healthWellbeing", undefined);
    expect(profileRepository.load()?.hypotheses).toBeUndefined();

    userActions.setHypothesisReaction("scenarios", "aptitude:aptitude.verbal", "notMe");
    userActions.resetAnswers();
    const s = profileRepository.load();
    expect(s?.answers).toEqual({});
    expect(s?.hypotheses).toBeUndefined();
    expect(s?.beat).toBeUndefined();
  });

  it("'Clear all data' leaves no journey state behind", async () => {
    const { userActions } = await import("@/state/userStore");
    userActions.setHypothesisReaction("strengths", "aptitude:aptitude.verbal", "spotOn");
    userActions.setBeat("done");
    userActions.clearAll();
    expect(storage.dump()).not.toMatch(/hypotheses|aptitude\.verbal|"beat"/);
  });
});
