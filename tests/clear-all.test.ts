import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** In-memory stand-in for the browser's localStorage. */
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
    keys: () => [...map.keys()],
  };
}

describe('"Clear all data" deletes everything the app stores', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    vi.resetModules();
    storage = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage, addEventListener() {}, removeEventListener() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("removes answers, experiments, AI text, ticked steps, the reveal flag and the advisor chat", async () => {
    const { userActions } = await import("@/state/userStore");
    const { REVEAL_SEEN_KEY } = await import("@/state/uiStore");

    // Everything a real session can leave behind:
    userActions.setAnswer("energyCare", { kind: "energy", value: 5 }); // answers / profile
    userActions.addExperiment("careVolunteer", "healthCare"); // experiments
    storage.setItem("element-compass:ai:abc123", JSON.stringify({ savedAt: 1, insights: {} })); // AI text
    storage.setItem("element-compass:ui:steps", JSON.stringify({ careVolunteer: [1, 2] })); // ticked steps
    storage.setItem(REVEAL_SEEN_KEY, "1"); // reveal seen
    storage.setItem("element-compass:advisor", JSON.stringify({ v: 1, opening: "o", messages: [], suggestion: null, updatedAt: "" })); // advisor chat
    expect(storage.keys().length).toBeGreaterThanOrEqual(4);

    userActions.clearAll();

    expect(storage.keys().filter((k) => k.startsWith("element-compass:"))).toEqual([]);
  });
});
