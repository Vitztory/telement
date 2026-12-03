import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { analyze, buildAIBrief, createEmptyState, type AIBrief, type AnswerMap, type CheckIn } from "@/domain";
import { CLUSTERS, CONTENT, EXPERIMENTS, QUESTIONS } from "@/content";
import { AIBriefSchema, AI_PROMPT_VERSION, VALID_EVIDENCE_REFS } from "@/services/ai/schema";
import { sanitizeInsights } from "@/services/ai/validate";
import { insightsCacheKey, readCachedInsights, requestInsights } from "@/services/ai/client";
import { readAIConfig } from "@/services/ai/server/config";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const answers: AnswerMap = {
  flowMoments: { kind: "multi", optionIds: ["deepTalk", "teachingSomeone"] },
  causes: { kind: "multi", optionIds: ["mentalHealth", "educationAccess"] },
  energyCare: { kind: "energy", value: 5 },
  groupProject: { kind: "single", optionId: "people" },
  teamRole: { kind: "single", optionId: "glue" },
  peopleVsThings: { kind: "tradeoff", lean: -2 },
  beliefOneShot: { kind: "belief", value: 5 },
  contextStage: { kind: "context", optionId: "gapOrService" },
  contextBudget: { kind: "context", optionId: "free" },
  contextLocation: { kind: "context", optionId: "israel" },
};

const SECRET_NOTE = "my name is Dana and I live at 12 Herzl St";
const checkIns: CheckIn[] = [
  { id: "c1", experimentId: "careVolunteer", createdAt: "2026-11-01", energy: 5, ease: 4, wantMore: 5, note: SECRET_NOTE },
];

function makeBrief(overrides: Partial<{ locale: string; regionId: string; answers: AnswerMap; checkIns: CheckIn[] }> = {}): AIBrief {
  const a = overrides.answers ?? answers;
  const analysis = analyze({ answers: a, checkIns: overrides.checkIns ?? checkIns }, CONTENT);
  return buildAIBrief({
    analysis,
    answers: a,
    questions: QUESTIONS,
    clusters: CLUSTERS,
    experiments: EXPERIMENTS,
    locale: overrides.locale ?? "he",
    regionId: overrides.regionId ?? "il",
  });
}

const validInsights = (brief: AIBrief) => ({
  narrative: {
    paragraphs: ["It seems conversations where you help someone light you up.", "Still worth testing in real life."],
    beliefNotes: brief.limitingBeliefs.map((beliefId) => ({ beliefId, text: "Your next step can be an experiment." })),
  },
  bridges: brief.pathways.map((p) => ({ clusterId: p.clusterId, text: "It combines how you listen with what you care about." })),
  experimentPrompts: brief.experimentIds.map((experimentId) => ({
    experimentId,
    intro: "A small way to test this during your year of service.",
    steps: ["Find one place nearby.", "Go twice in two weeks.", "Write down one moment."],
  })),
});

function memoryStore() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
    map,
  };
}

// ---------------------------------------------------------------------------
// Brief: zero PII, only whitelisted IDs, deterministic
// ---------------------------------------------------------------------------

describe("AI brief", () => {
  it("never contains free text the person typed", () => {
    const json = JSON.stringify(makeBrief());
    expect(json).not.toContain("Dana");
    expect(json).not.toContain("Herzl");
    expect(json).not.toMatch(/note/i);
  });

  it("contains only known IDs and passes the server schema", () => {
    const brief = makeBrief();
    expect(AIBriefSchema.safeParse(brief).success).toBe(true);
    for (const p of [...brief.aptitudes, ...brief.passions]) for (const ref of p.evidence) expect(VALID_EVIDENCE_REFS.has(ref)).toBe(true);
    expect(brief.limitingBeliefs).toEqual(["oneShot"]);
    expect(brief.experimentIds.length).toBeGreaterThan(0);
    expect(brief.experimentIds.length).toBeLessThanOrEqual(2);
  });

  it("grounds patterns in the person's own everyday choices", () => {
    const brief = makeBrief();
    const people = brief.aptitudes.find((a) => a.dimension === "aptitude.interpersonal")!;
    expect(people.evidence.length).toBeGreaterThan(0);
    for (const ref of [...brief.aptitudes, ...brief.passions].flatMap((p) => p.evidence)) {
      const [qid, oid] = ref.split(".");
      const a = answers[qid];
      expect(a, ref).toBeDefined();
      if (a.kind === "single") expect(a.optionId).toBe(oid);
      if (a.kind === "multi") expect(a.optionIds).toContain(oid);
    }
  });

  it("has a stable cache key that changes with locale, region and answers only", () => {
    const base = insightsCacheKey(makeBrief());
    expect(insightsCacheKey(makeBrief())).toBe(base);
    expect(insightsCacheKey(makeBrief({ locale: "en" }))).not.toBe(base);
    expect(insightsCacheKey(makeBrief({ regionId: "global" }))).not.toBe(base);
    expect(insightsCacheKey(makeBrief({ answers: { ...answers, teamRole: { kind: "single", optionId: "solver" } } }))).not.toBe(base);
    // A different note text alone must not create a new AI call.
    const otherNote = [{ ...checkIns[0], note: "something else entirely" }];
    expect(insightsCacheKey(makeBrief({ checkIns: otherNote }))).toBe(base);
  });

  it("rejects unknown IDs, extra fields and oversized input", () => {
    const brief = makeBrief();
    expect(AIBriefSchema.safeParse({ ...brief, pathways: [{ ...brief.pathways[0], clusterId: "astronaut" }] }).success).toBe(false);
    expect(AIBriefSchema.safeParse({ ...brief, name: "Dana" }).success).toBe(false);
    expect(AIBriefSchema.safeParse({ ...brief, experimentIds: ["tinyApp", "dataStory", "firstAid"] }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Output validation: the AI can't add pathways, numbers or broken shapes
// ---------------------------------------------------------------------------

describe("sanitizeInsights", () => {
  const brief = makeBrief();

  it("keeps valid output", () => {
    const out = sanitizeInsights(validInsights(brief), brief)!;
    expect(out.narrative?.paragraphs).toHaveLength(2);
    expect(out.bridges).toHaveLength(brief.pathways.length);
    expect(out.experimentPrompts).toHaveLength(brief.experimentIds.length);
  });

  it("drops invented pathways, experiments and beliefs", () => {
    const raw = validInsights(brief);
    raw.bridges.push({ clusterId: "astronaut", text: "You should be an astronaut." });
    raw.experimentPrompts.push({ experimentId: "tinyApp", intro: "x", steps: ["a", "b", "c"] });
    raw.narrative.beliefNotes.push({ beliefId: "fixedLabel", text: "not flagged" });
    const out = sanitizeInsights(raw, brief)!;
    expect(out.bridges.map((b) => b.clusterId)).not.toContain("astronaut");
    expect(out.experimentPrompts.every((e) => brief.experimentIds.includes(e.experimentId))).toBe(true);
    expect(out.narrative!.beliefNotes.map((n) => n.beliefId)).toEqual(["oneShot"]);
  });

  it("drops text with scores, percentages or digits from reflections", () => {
    const raw = validInsights(brief);
    raw.narrative.paragraphs = ["You scored 87% on people sense.", "A gentle, valid paragraph."];
    raw.bridges[0].text = "Ranked #1 for you";
    const out = sanitizeInsights(raw, brief)!;
    expect(out.narrative!.paragraphs).toEqual(["A gentle, valid paragraph."]);
    expect(out.bridges.find((b) => b.clusterId === brief.pathways[0].clusterId)).toBeUndefined();
  });

  it("requires exactly three steps per experiment and strips markdown", () => {
    const raw = validInsights(brief);
    raw.experimentPrompts[0].steps = ["only one"];
    raw.narrative.paragraphs[0] = "**Bold** start";
    const out = sanitizeInsights(raw, brief)!;
    expect(out.experimentPrompts.find((e) => e.experimentId === raw.experimentPrompts[0].experimentId)).toBeUndefined();
    expect(out.narrative!.paragraphs[0]).toBe("Bold start");
  });

  it("returns null for garbage so the UI falls back", () => {
    expect(sanitizeInsights("nope", brief)).toBeNull();
    expect(sanitizeInsights({ narrative: { paragraphs: [] }, bridges: [], experimentPrompts: [] }, brief)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Client: caching and graceful fallback
// ---------------------------------------------------------------------------

describe("client requestInsights", () => {
  const brief = makeBrief();

  it("caches a good response and doesn't call the server again", async () => {
    const store = memoryStore();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "ok", promptVersion: AI_PROMPT_VERSION, insights: validInsights(brief) })));
    const first = await requestInsights(brief, fetchMock as unknown as typeof fetch, store);
    const second = await requestInsights(brief, fetchMock as unknown as typeof fetch, store);
    expect(first).not.toBeNull();
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(readCachedInsights(brief, store)).toEqual(first);
  });

  it("falls back (null) on fallback status, network errors and stale prompt versions", async () => {
    const store = memoryStore();
    const respond = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    expect(await requestInsights(brief, respond({ status: "fallback", reason: "disabled" }), store)).toBeNull();
    expect(await requestInsights(brief, respond({ status: "ok", promptVersion: "old", insights: validInsights(brief) }), store)).toBeNull();
    const failing = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await requestInsights(brief, failing, store)).toBeNull();
    expect(store.length).toBe(0);
  });

  it("sends only the brief", async () => {
    const store = memoryStore();
    const fetchMock = vi.fn(async (...args: [string, RequestInit?]) => {
      void args;
      return new Response(JSON.stringify({ status: "fallback", reason: "disabled" }));
    });
    await requestInsights(brief, fetchMock as unknown as typeof fetch, store);
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sent).toEqual(JSON.parse(JSON.stringify(brief)));
  });
});

// ---------------------------------------------------------------------------
// Server route: config, validation, provider results
// ---------------------------------------------------------------------------

const providerMock = vi.hoisted(() => ({ generateWithClaude: vi.fn() }));
vi.mock("@/services/ai/server/anthropicProvider", () => providerMock);

describe("POST /api/ai/insights", () => {
  const brief = makeBrief();
  const post = async (body: unknown, raw = false) => {
    const { POST } = await import("@/app/api/ai/insights/route");
    return POST(new Request("http://localhost/api/ai/insights", { method: "POST", body: raw ? (body as string) : JSON.stringify(body), headers: { "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` } }));
  };

  beforeEach(() => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    providerMock.generateWithClaude.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("returns a fallback when AI is not configured (the default)", async () => {
    vi.stubEnv("AI_PROVIDER", "");
    const res = await post(brief);
    expect(await res.json()).toEqual({ status: "fallback", reason: "disabled" });
    expect(providerMock.generateWithClaude).not.toHaveBeenCalled();
    const { GET } = await import("@/app/api/ai/insights/route");
    expect(await (await GET()).json()).toEqual({ enabled: false });
  });

  it("rejects invalid or unknown input before calling the model", async () => {
    expect((await post("{not json", true)).status).toBe(400);
    expect((await post({ ...brief, extra: "Dana" })).status).toBe(400);
    expect((await post("x".repeat(9000), true)).status).toBe(413);
    expect(providerMock.generateWithClaude).not.toHaveBeenCalled();
  });

  it("returns sanitized insights on success", async () => {
    const raw = validInsights(brief);
    raw.bridges.push({ clusterId: "astronaut", text: "invented" });
    providerMock.generateWithClaude.mockResolvedValue({ kind: "ok", raw });
    const body = await (await post(brief)).json();
    expect(body.status).toBe("ok");
    expect(body.promptVersion).toBe(AI_PROMPT_VERSION);
    expect(body.insights.bridges.map((b: { clusterId: string }) => b.clusterId)).not.toContain("astronaut");
  });

  it("maps every provider failure to a fallback", async () => {
    for (const kind of ["refusal", "timeout", "error", "empty"]) {
      providerMock.generateWithClaude.mockResolvedValue({ kind });
      expect(await (await post(brief)).json()).toEqual({ status: "fallback", reason: kind });
    }
    providerMock.generateWithClaude.mockResolvedValue({ kind: "ok", raw: { nonsense: true } });
    expect(await (await post(brief)).json()).toEqual({ status: "fallback", reason: "empty" });
  });

  it("rate-limits a single client", async () => {
    providerMock.generateWithClaude.mockResolvedValue({ kind: "error" });
    const { POST } = await import("@/app/api/ai/insights/route");
    const call = () => POST(new Request("http://x/api/ai/insights", { method: "POST", body: JSON.stringify(brief), headers: { "x-forwarded-for": "192.168.1.1" } }));
    const statuses = [];
    for (let i = 0; i < 10; i++) statuses.push((await call()).status);
    expect(statuses).toContain(429);
  });
});

describe("AI config", () => {
  it("is off by default and defaults to Claude Sonnet at low effort", () => {
    expect(readAIConfig({})).toEqual({ provider: "none", model: "claude-sonnet-5-5", effort: "low", timeoutMs: 20000 });
    expect(readAIConfig({ AI_PROVIDER: "anthropic", AI_MODEL: "claude-opus-5-5", AI_EFFORT: "medium" })).toMatchObject({
      provider: "anthropic",
      model: "claude-opus-5-5",
      effort: "medium",
    });
  });
});

// ---------------------------------------------------------------------------
// Prompt + provider call shape (SDK mocked, no network)
// ---------------------------------------------------------------------------

const sdkMock = vi.hoisted(() => {
  const parse = vi.fn();
  class APIError extends Error {
    status?: number;
  }
  class APIConnectionTimeoutError extends APIError {}
  class Anthropic {
    static APIError = APIError;
    static APIConnectionTimeoutError = APIConnectionTimeoutError;
    beta = { messages: { parse } };
  }
  return { parse, Anthropic };
});
vi.mock("@anthropic-ai/sdk", () => ({ default: sdkMock.Anthropic }));

describe("Claude provider", () => {
  it("builds a localized prompt grounded in the person's own answers", async () => {
    const { buildUserMessage } = await import("@/services/ai/server/prompt");
    const msg = await buildUserMessage(makeBrief());
    expect(msg).toContain("Write in: Hebrew");
    expect(msg).toContain("Israel");
    expect(msg).toContain("שיחה ארוכה ואמיתית"); // the deepTalk option, in Hebrew
    expect(msg).not.toContain("Dana");
  });

  it("calls Sonnet with structured output, fallbacks and effort; handles refusals", async () => {
    const real = await vi.importActual<typeof import("@/services/ai/server/anthropicProvider")>("@/services/ai/server/anthropicProvider");
    const brief = makeBrief();
    sdkMock.parse.mockResolvedValueOnce({ stop_reason: "end_turn", parsed_output: validInsights(brief) });
    const ok = await real.generateWithClaude(brief, readAIConfig({ AI_PROVIDER: "anthropic" }));
    expect(ok.kind).toBe("ok");
    const params = sdkMock.parse.mock.calls[0][0];
    expect(params.model).toBe("claude-sonnet-5-5");
    expect(params.fallbacks).toBe("default");
    expect(params.betas).toContain("server-side-fallback-2026-07-01");
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format).toBeDefined();

    sdkMock.parse.mockResolvedValueOnce({ stop_reason: "refusal", parsed_output: null });
    expect((await real.generateWithClaude(brief, readAIConfig({ AI_PROVIDER: "anthropic" }))).kind).toBe("refusal");
    sdkMock.parse.mockRejectedValueOnce(new sdkMock.Anthropic.APIConnectionTimeoutError("t"));
    expect((await real.generateWithClaude(brief, readAIConfig({ AI_PROVIDER: "anthropic" }))).kind).toBe("timeout");
  });
});

// ---------------------------------------------------------------------------
// Guardrails across the codebase
// ---------------------------------------------------------------------------

describe("AI guardrails", () => {
  it("never lets the SDK or server-only AI code into client code", () => {
    const root = path.join(__dirname, "..", "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
      }
    };
    walk(root);
    const serverDirs = [path.join(root, "services/ai/server"), path.join(root, "app/api")];
    for (const f of files) {
      if (serverDirs.some((d) => f.startsWith(d))) continue;
      const src = fs.readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/(from|import)\s*\(?\s*["'][^"']*(@anthropic-ai\/sdk|services\/ai\/server)|process\.env\.ANTHROPIC/);
    }
    for (const f of files.filter((x) => x.startsWith(path.join(root, "services/ai/server")))) {
      expect(fs.readFileSync(f, "utf8"), f).toContain('import "server-only"');
    }
  });

  it("AI consent never changes scores or matches", () => {
    const plain = { ...createEmptyState(), answers, checkIns };
    const consented = { ...plain, aiConsent: true };
    const a = analyze(plain, CONTENT);
    const b = analyze(consented, CONTENT);
    expect(b).toEqual(a);
  });

  it("has AI and region UI text in both languages", () => {
    for (const locale of ["en", "he"]) {
      const ui = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "messages", locale, "ui.json"), "utf8"));
      for (const k of ["toggleLabel", "sharedIntro", "sharedItems", "sharedNever", "badge", "loading", "fallback", "retry", "personalNote", "tailoredBadge", "showOriginal", "showTailored", "unavailable"]) {
        expect(typeof ui.AI[k], `${locale} AI.${k}`).toBe("string");
      }
      expect(ui.AI.sharedItems.split("|")).toHaveLength(3);
      expect(typeof ui.Region.showMore).toBe("string");
    }
  });
});

describe("experiment tailoring selection", () => {
  it("tailors experiments the person started first, and only curated ones", () => {
    const analysis = analyze({ answers, checkIns }, CONTENT);
    const brief = buildAIBrief({
      analysis,
      answers,
      questions: QUESTIONS,
      clusters: CLUSTERS,
      experiments: EXPERIMENTS,
      locale: "en",
      regionId: "global",
      activeExperimentIds: ["dataStory", "not-a-real-experiment"],
    });
    expect(brief.experimentIds[0]).toBe("dataStory");
    expect(brief.experimentIds).not.toContain("not-a-real-experiment");
    expect(brief.experimentIds.length).toBeLessThanOrEqual(2);
  });
});

describe("prompt market context", () => {
  it("labels market outlook as context, never a reason to choose", async () => {
    const { buildUserMessage, SYSTEM_PROMPT } = await import("@/services/ai/server/prompt");
    const brief = makeBrief({ locale: "en", regionId: "global" });
    brief.pathways[0].market = { demand: "highDemand", emerging: [] };
    const msg = await buildUserMessage(brief);
    expect(msg).toContain("market context only (not a reason to choose): High demand");
    expect(SYSTEM_PROMPT).toMatch(/never present it as the reason to choose/i);
  });
});
