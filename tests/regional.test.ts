import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  analyze,
  buildExport,
  createEmptyState,
  parseState,
  regionalContextFor,
  regionalOverview,
  resolveRegionId,
  type AnswerMap,
  type UserContext,
} from "@/domain";
import { CLUSTERS, CONTENT, GLOBAL, REGION_IDS, getRegion } from "@/content";
import { ISRAEL } from "@/content/regions/il";

const loadRegions = (locale: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "..", "messages", locale, "regions.json"), "utf8"));
const loadUi = (locale: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "..", "messages", locale, "ui.json"), "utf8"));
const get = (obj: unknown, p: string): unknown =>
  p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

const allItems = [...ISRAEL.tracks, ...ISRAEL.funding, ...ISRAEL.frameworks, ...ISRAEL.steps];

describe("Israel layer: content integrity", () => {
  it("is registered next to the empty global layer", () => {
    expect(REGION_IDS).toEqual(["global", "il"]);
    expect(getRegion("il")).toBe(ISRAEL);
    expect(getRegion("nowhere")).toBe(GLOBAL);
  });

  it("gives every pathway at least one local track and one local first step", () => {
    for (const c of CLUSTERS) {
      const ctx = regionalContextFor(c.id, ISRAEL, {});
      expect(ctx.tracks.length, `${c.id} tracks`).toBeGreaterThan(0);
      expect(ctx.steps.length, `${c.id} steps`).toBeGreaterThan(0);
      expect(ctx.funding.length, `${c.id} funding`).toBeGreaterThan(0);
    }
  });

  it("only references existing pathways and has unique IDs", () => {
    const clusterIds = new Set(CLUSTERS.map((c) => c.id));
    for (const item of allItems) {
      if ("clusterIds" in item && item.clusterIds !== "all") {
        for (const id of item.clusterIds) expect(clusterIds.has(id), `${item.id} → ${id}`).toBe(true);
      }
    }
    for (const group of [ISRAEL.tracks, ISRAEL.funding, ISRAEL.frameworks, ISRAEL.steps]) {
      const ids = group.map((i) => i.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("marks every item as needing verification", () => {
    for (const item of allItems) expect(item.needsVerification).toBe(true);
  });

  it("includes routes that don't assume military service and inclusive routes", () => {
    const tagged = (a: string) => allItems.filter((i) => i.audiences?.includes(a as never)).length;
    expect(tagged("noMilitaryService")).toBeGreaterThanOrEqual(3);
    expect(tagged("arabSociety")).toBeGreaterThanOrEqual(3);
    expect(tagged("haredi")).toBeGreaterThanOrEqual(3);
  });
});

describe("Israel layer: localized text", () => {
  for (const locale of ["en", "he"]) {
    it(`has ${locale} text for every item and every label used`, () => {
      const r = loadRegions(locale);
      const ui = loadUi(locale);
      for (const t of ISRAEL.tracks) {
        for (const k of ["name", "description", "examples"]) expect(get(r, `il.tracks.${t.id}.${k}`), `${locale} ${t.id}.${k}`).toBeTypeOf("string");
        expect(get(ui, `Region.kind.${t.kind}`)).toBeTypeOf("string");
        expect(get(ui, `Region.entry.${t.entry}`)).toBeTypeOf("string");
        expect(get(ui, `Region.cost.${t.cost}`)).toBeTypeOf("string");
      }
      for (const f of ISRAEL.funding) {
        for (const k of ["name", "description"]) expect(get(r, `il.funding.${f.id}.${k}`), `${locale} ${f.id}`).toBeTypeOf("string");
        expect(get(ui, `Region.fundingCategory.${f.category}`)).toBeTypeOf("string");
      }
      for (const f of ISRAEL.frameworks) {
        for (const k of ["name", "description"]) expect(get(r, `il.frameworks.${f.id}.${k}`), `${locale} ${f.id}`).toBeTypeOf("string");
      }
      for (const s of ISRAEL.steps) expect(get(r, `il.steps.${s.id}`), `${locale} ${s.id}`).toBeTypeOf("string");
      for (const a of new Set(allItems.flatMap((i) => i.audiences ?? []))) expect(get(ui, `Region.audience.${a}`)).toBeTypeOf("string");
      for (const id of REGION_IDS) expect(get(ui, `Region.names.${id}`)).toBeTypeOf("string");
    });
  }

  it("contains no hardcoded amounts or currency", () => {
    for (const locale of ["en", "he"]) {
      const text = JSON.stringify(loadRegions(locale));
      expect(text).not.toMatch(/₪|NIS|ש״ח|ש"ח|\$|€/);
      expect(text).not.toMatch(/\d{3,}/); // no figures like 2000 or 10,000
    }
  });
});

describe("Israel layer: ranking (re-orders, never hides)", () => {
  it("returns the same items whatever the person's situation", () => {
    const situations: UserContext[] = [{}, { stage: "school" }, { stage: "working", budget: "free", learningFormat: "online" }];
    for (const c of CLUSTERS) {
      const sets = situations.map((ctx) => {
        const r = regionalContextFor(c.id, ISRAEL, ctx);
        return [r.tracks, r.funding, r.steps].map((g) => g.map((i) => i.id).sort().join(","));
      });
      for (const s of sets) expect(s).toEqual(sets[0]);
    }
  });

  it("puts stage-matching routes first", () => {
    const school = regionalContextFor("educationLearning", ISRAEL, { stage: "school" });
    expect(school.tracks[0].stages).toContain("school");
    const working = regionalContextFor("softwareDigital", ISRAEL, { stage: "working" });
    expect(working.tracks[0].stages).toContain("working");
    const overview = regionalOverview(ISRAEL, { stage: "gapOrService" });
    expect(overview.frameworks[0].stages).toContain("gapOrService");
    expect(overview.frameworks).toHaveLength(ISRAEL.frameworks.length);
  });

  it("prefers free options when budget is free-only", () => {
    const r = regionalContextFor("healthCare", ISRAEL, { budget: "free" });
    expect(r.steps[0].cost).toBe("free");
  });

  it("returns nothing for the empty global layer", () => {
    const r = regionalContextFor("softwareDigital", GLOBAL, { stage: "school" });
    expect([...r.tracks, ...r.funding, ...r.steps]).toHaveLength(0);
  });
});

describe("region never affects Element scoring", () => {
  const base: AnswerMap = {
    flowMoments: { kind: "multi", optionIds: ["deepTalk", "fixingTech"] },
    causes: { kind: "multi", optionIds: ["climate"] },
    energyCare: { kind: "energy", value: 4 },
    contextStage: { kind: "context", optionId: "school" },
  };
  it("gives identical scores and pathways for Israel vs elsewhere", () => {
    const il = analyze({ answers: { ...base, contextLocation: { kind: "context", optionId: "israel" } }, checkIns: [] }, CONTENT);
    const away = analyze({ answers: { ...base, contextLocation: { kind: "context", optionId: "elsewhere" } }, checkIns: [] }, CONTENT);
    expect(il.profile.scores).toEqual(away.profile.scores);
    expect(il.pathways).toEqual(away.pathways);
    expect(il.profile.context.location).toBe("israel");
  });
});

describe("resolveRegionId", () => {
  const available = REGION_IDS;
  it("defaults by interface language", () => {
    expect(resolveRegionId({ locale: "he", available })).toBe("il");
    expect(resolveRegionId({ locale: "en", available })).toBe("global");
  });
  it("uses the location answer over the language", () => {
    expect(resolveRegionId({ locale: "en", location: "israel", available })).toBe("il");
    expect(resolveRegionId({ locale: "he", location: "elsewhere", available })).toBe("global");
    expect(resolveRegionId({ locale: "he", location: "undecided", available })).toBe("il");
  });
  it("lets the manual switch win, and ignores unknown regions", () => {
    expect(resolveRegionId({ locale: "he", location: "israel", manual: "global", available })).toBe("global");
    expect(resolveRegionId({ locale: "en", manual: "il", available })).toBe("il");
    expect(resolveRegionId({ locale: "en", manual: "mars", available })).toBe("global");
  });
});

describe("region choice persists", () => {
  it("starts unset and round-trips through export/import", () => {
    expect(createEmptyState().regionId).toBeUndefined();
    const parsed = parseState(JSON.stringify(buildExport({ ...createEmptyState(), regionId: "il" })));
    expect(parsed.ok && parsed.state.regionId).toBe("il");
  });
});
