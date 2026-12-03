import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  analyze,
  buildAIBrief,
  DEMAND_RANK,
  marketOutlookFor,
  sortMatches,
  type AnswerMap,
} from "@/domain";
import { CLUSTERS, CONTENT, EXPERIMENTS, GLOBAL, MARKET, QUESTIONS } from "@/content";
import { ISRAEL } from "@/content/regions/il";
import { AIBriefSchema } from "@/services/ai/schema";

const load = (locale: string, file: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "..", "messages", locale, `${file}.json`), "utf8"));
const get = (obj: unknown, p: string): unknown =>
  p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

const answers: AnswerMap = {
  flowMoments: { kind: "multi", optionIds: ["deepTalk", "teachingSomeone", "fixingTech"] },
  causes: { kind: "multi", optionIds: ["mentalHealth", "techFuture"] },
  energyCare: { kind: "energy", value: 5 },
  energyTinker: { kind: "energy", value: 4 },
  groupProject: { kind: "single", optionId: "people" },
  helpAsked: { kind: "multi", optionIds: ["advice", "tech"] },
};

describe("market content", () => {
  it("covers every pathway with a qualitative, reviewable outlook", () => {
    const clusterIds = new Set(CLUSTERS.map((c) => c.id));
    expect(MARKET.lastReviewed).toMatch(/^\d{4}-\d{2}$/);
    expect(new Set(MARKET.outlooks.map((o) => o.clusterId))).toEqual(clusterIds);
    for (const o of MARKET.outlooks) {
      expect(o.needsVerification).toBe(true);
      expect(o.automating.length).toBeGreaterThanOrEqual(2);
      expect(o.humanCritical.length).toBeGreaterThanOrEqual(2);
      expect(o.emerging.length).toBeGreaterThanOrEqual(2);
      for (const e of o.emerging) {
        if (e.relatedClusterId) {
          expect(clusterIds.has(e.relatedClusterId), `${o.clusterId} → ${e.relatedClusterId}`).toBe(true);
          expect(e.relatedClusterId).not.toBe(o.clusterId);
        }
      }
    }
  });

  for (const locale of ["en", "he"]) {
    it(`has ${locale} text for every outlook, reality check and Israel note`, () => {
      const m = load(locale, "market");
      const ui = load(locale, "ui");
      const r = load(locale, "regions");
      for (const o of MARKET.outlooks) {
        for (const k of ["summary", "realityCheck"]) expect(get(m, `${o.clusterId}.${k}`), `${locale} ${o.clusterId}.${k}`).toBeTypeOf("string");
        for (const id of o.automating) expect(get(m, `${o.clusterId}.automating.${id}`)).toBeTypeOf("string");
        for (const id of o.humanCritical) expect(get(m, `${o.clusterId}.humanCritical.${id}`)).toBeTypeOf("string");
        for (const e of o.emerging) expect(get(m, `${o.clusterId}.emerging.${e.id}`)).toBeTypeOf("string");
        expect(get(ui, `Market.demand.${o.demand}`)).toBeTypeOf("string");
        expect(get(ui, `Market.signal.${o.signal}`)).toBeTypeOf("string");
      }
      for (const cid of Object.keys(ISRAEL.market ?? {})) expect(get(r, `il.market.${cid}`), `${locale} il.market.${cid}`).toBeTypeOf("string");
    });
  }

  it("contains no salaries, percentages or hard numbers", () => {
    for (const locale of ["en", "he"]) {
      const text = JSON.stringify(load(locale, "market")) + JSON.stringify(load(locale, "regions").il.market);
      expect(text).not.toMatch(/%|₪|\$|€|NIS|ש״ח|\d{2,}/);
    }
  });

  it("reflects the requested Israel nuances", () => {
    const il = ISRAEL.market ?? {};
    for (const id of ["healthCare", "peoplePsychology", "educationLearning", "engineeringMaking", "climateSustainability"]) {
      expect(il[id], id).toBeDefined();
    }
    expect(il.peoplePsychology?.demand).toBe("highDemand"); // mental health, emotional support, social resilience
    const en = load("en", "regions").il.market.peoplePsychology as string;
    expect(en).toMatch(/mental-health/);
    expect(en).toMatch(/resilience/);
  });
});

describe("market never distorts Element fit", () => {
  const { pathways } = analyze({ answers, checkIns: [] }, CONTENT);
  const demandOf = (id: string) => marketOutlookFor(id, MARKET, ISRAEL)?.demand;

  it("keeps Element-fit order by default", () => {
    expect(sortMatches(pathways.core, "element", demandOf)).toEqual(pathways.core);
  });

  it("only re-orders within a section: same items, same fits", () => {
    for (const section of [pathways.core, pathways.adjacent]) {
      const sorted = sortMatches(section, "demand", demandOf);
      expect(sorted.map((m) => m.clusterId).sort()).toEqual(section.map((m) => m.clusterId).sort());
      for (const m of sorted) expect(m).toEqual(section.find((x) => x.clusterId === m.clusterId));
      const ranks = sorted.map((m) => DEMAND_RANK[demandOf(m.clusterId)!]);
      expect([...ranks].sort((a, b) => b - a)).toEqual(ranks);
    }
  });

  it("breaks demand ties by Element fit", () => {
    const sorted = sortMatches(pathways.adjacent, "demand", () => "steady");
    expect(sorted).toEqual(pathways.adjacent);
  });

  it("matching itself doesn't read market data", () => {
    const again = analyze({ answers, checkIns: [] }, CONTENT).pathways;
    expect(again).toEqual(pathways);
  });
});

describe("regional resolution", () => {
  it("applies regional demand overrides and notes only where defined", () => {
    const glob = marketOutlookFor("peoplePsychology", MARKET, GLOBAL)!;
    const il = marketOutlookFor("peoplePsychology", MARKET, ISRAEL)!;
    expect(glob.demand).toBe("growing");
    expect(glob.hasRegionalNote).toBe(false);
    expect(il.demand).toBe("highDemand");
    expect(il.globalDemand).toBe("growing");
    expect(il.hasRegionalNote).toBe(true);
    const sw = marketOutlookFor("softwareDigital", MARKET, ISRAEL)!;
    expect(sw.demand).toBe("shifting"); // note without override keeps the global tag
    expect(sw.hasRegionalNote).toBe(true);
    expect(marketOutlookFor("unknown", MARKET)).toBeUndefined();
  });
});

describe("AI brief market context", () => {
  const analysis = analyze({ answers, checkIns: [] }, CONTENT);
  const base = { analysis, answers, questions: QUESTIONS, clusters: CLUSTERS, experiments: EXPERIMENTS, locale: "he", regionId: "il" };
  const marketOf = (id: string) => {
    const o = marketOutlookFor(id, MARKET, ISRAEL);
    return o ? { demand: o.demand, emerging: o.emerging.map((e) => e.id) } : undefined;
  };

  it("adds demand + emerging IDs that pass the whitelist", () => {
    const brief = buildAIBrief({ ...base, marketOf });
    expect(brief.pathways.every((p) => p.market)).toBe(true);
    expect(AIBriefSchema.safeParse(brief).success).toBe(true);
  });

  it("rejects invented emerging tracks", () => {
    const brief = buildAIBrief({ ...base, marketOf });
    brief.pathways[0].market = { demand: "growing", emerging: ["inventedTrack"] };
    expect(AIBriefSchema.safeParse(brief).success).toBe(false);
  });

  it("leaves market out when not provided", () => {
    expect(buildAIBrief(base).pathways.some((p) => p.market)).toBe(false);
  });
});
