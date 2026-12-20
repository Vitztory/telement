import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { CLUSTERS, DIMENSIONS, EXPERIMENTS, LEARNING_METHOD_CATEGORIES, LEARNING_METHOD_IDS, QUESTIONS } from "@/content";

const LOCALES = ["en", "he"];
const FILES = ["ui", "dimensions", "questions", "pathways", "experiments", "coaching", "regions", "market", "learningMethods"];

const load = (locale: string, file: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "..", "messages", locale, `${file}.json`), "utf8"));

function keyPaths(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keyPaths(v, prefix ? `${prefix}.${k}` : k));
}

const get = (obj: Record<string, unknown>, p: string): unknown =>
  p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

describe("content integrity", () => {
  it("has the expected content volume", () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(30);
    expect(CLUSTERS.length).toBeGreaterThanOrEqual(10);
    expect(EXPERIMENTS.length).toBeGreaterThanOrEqual(25);
  });

  it("links clusters and experiments both ways", () => {
    const expIds = new Set(EXPERIMENTS.map((e) => e.id));
    const clusterIds = new Set(CLUSTERS.map((c) => c.id));
    for (const c of CLUSTERS) for (const id of c.experimentIds) expect(expIds.has(id), `${c.id} → ${id}`).toBe(true);
    for (const e of EXPERIMENTS) for (const id of e.clusterIds) expect(clusterIds.has(id), `${e.id} → ${id}`).toBe(true);
  });

  it("only uses known dimensions", () => {
    const dims = new Set(DIMENSIONS.map((d) => d.id));
    for (const q of QUESTIONS) {
      const signals =
        q.kind === "single" || q.kind === "multi" ? q.options.flatMap((o) => o.signals)
        : q.kind === "tradeoff" ? [...q.optionA.signals, ...q.optionB.signals]
        : q.kind === "context" ? []
        : q.signals;
      for (const s of signals) expect(dims.has(s.dimension), `${q.id}: ${s.dimension}`).toBe(true);
    }
    for (const e of EXPERIMENTS) for (const d of e.tests) expect(dims.has(d)).toBe(true);
  });
});

describe("signal coverage", () => {
  const signalsOf = (q: (typeof QUESTIONS)[number]) =>
    q.kind === "single" || q.kind === "multi" ? q.options.flatMap((o) => o.signals)
    : q.kind === "tradeoff" ? [...q.optionA.signals, ...q.optionB.signals]
    : q.kind === "context" ? []
    : q.signals;

  const MIN_SOURCES = 4;

  it("gives every aptitude and passion at least 4 contributing questions", () => {
    for (const d of DIMENSIONS.filter((x) => x.quadrant === "aptitude" || x.quadrant === "passion")) {
      const sources = QUESTIONS.filter((q) => signalsOf(q).some((s) => s.dimension === d.id && s.weight > 0));
      const msg = `${d.id} has only ${sources.length} questions: ${sources.map((q) => q.id).join(", ")}`;
      expect(sources.length, msg).toBeGreaterThanOrEqual(MIN_SOURCES);
    }
  });

  it("doesn't read a business or science passion into team roles or improving things", () => {
    const tradeoff = (id: string) => QUESTIONS.find((q) => q.id === id)!;
    for (const id of ["leadVsExpert", "inventVsImprove"]) {
      const q = tradeoff(id);
      if (q.kind !== "tradeoff") throw new Error(id);
      const dims = [...(id === "leadVsExpert" ? q.optionA.signals : []), ...q.optionB.signals].map((s) => s.dimension);
      expect(dims).not.toContain("passion.businessEnterprise");
      if (id === "leadVsExpert") expect(dims).not.toContain("passion.scienceDiscovery");
    }
  });
});

describe("locale files", () => {
  it("have identical keys in every locale", () => {
    for (const file of FILES) {
      const en = keyPaths(load("en", file)).sort();
      for (const locale of LOCALES.slice(1)) {
        expect(keyPaths(load(locale, file)).sort(), `${locale}/${file}.json`).toEqual(en);
      }
    }
  });

  it("use the same placeholders, ICU arguments and rich-text tags in every locale", () => {
    // {name}, {count, plural, …}, {tested, select, …} → the argument names; <b>…</b> → the tag names.
    const tokens = (s: string) =>
      [...[...s.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((m) => `{${m[1]}}`), ...[...s.matchAll(/<\/?(\w+)>/g)].map((m) => `<${m[1]}>`)].sort();
    for (const file of FILES) {
      const en = load("en", file);
      for (const key of keyPaths(en)) {
        const enText = get(en, key);
        if (typeof enText !== "string") continue;
        for (const locale of LOCALES.slice(1)) {
          const text = get(load(locale, file), key);
          expect(tokens(String(text)), `${locale}/${file}.json → ${key}`).toEqual(tokens(enText));
        }
      }
    }
  });

  it("don't write Hebrew number ranges with a dash (they display reversed in RTL, e.g. 5–10 shows as 10–5)", () => {
    for (const file of FILES) {
      const he = load("he", file);
      for (const key of keyPaths(he)) {
        const text = get(he, key);
        if (typeof text === "string") expect(text, `he/${file}.json → ${key}`).not.toMatch(/\d\s*[–—]\s*\d/);
      }
    }
  });

  it("contain text for every content ID", () => {
    for (const locale of LOCALES) {
      const q = load(locale, "questions");
      for (const question of QUESTIONS) {
        expect(get(q, `${question.id}.prompt`), `${locale} ${question.id}`).toBeTypeOf("string");
        const opts =
          question.kind === "single" || question.kind === "multi" || question.kind === "context" ? question.options.map((o) => o.id)
          : question.kind === "tradeoff" ? [question.optionA.id, question.optionB.id]
          : [];
        for (const o of opts) expect(get(q, `${question.id}.options.${o}`), `${locale} ${question.id}.${o}`).toBeTypeOf("string");
      }
      const p = load(locale, "pathways");
      for (const c of CLUSTERS) {
        for (const k of ["name", "tagline", "description", "studyExamples", "roleExamples"]) expect(get(p, `${c.id}.${k}`)).toBeTypeOf("string");
        for (const s of c.nextSteps) expect(get(p, `${c.id}.nextSteps.${s.id}`), `${locale} ${c.id}.${s.id}`).toBeTypeOf("string");
      }
      const e = load(locale, "experiments");
      for (const x of EXPERIMENTS) for (const k of ["title", "summary", "step1", "step2", "step3", "reflect"]) expect(get(e, `${x.id}.${k}`), `${locale} ${x.id}.${k}`).toBeTypeOf("string");
      const lm = load(locale, "learningMethods");
      for (const c of LEARNING_METHOD_CATEGORIES) {
        for (const k of ["title", "hint"]) expect(get(lm, `${c.id}.${k}`), `${locale} ${c.id}.${k}`).toBeTypeOf("string");
        for (const id of c.methodIds) expect(get(lm, `${c.id}.methods.${id}`), `${locale} ${c.id}.${id}`).toBeTypeOf("string");
      }
      const d = load(locale, "dimensions");
      for (const dim of DIMENSIONS) expect(get(d, `${dim.id}.name`)).toBeTypeOf("string");
    }
  });

  it("groups learning methods into five categories with unique ids", () => {
    expect(LEARNING_METHOD_CATEGORIES).toHaveLength(5);
    expect(new Set(LEARNING_METHOD_IDS).size).toBe(LEARNING_METHOD_IDS.length);
    expect(LEARNING_METHOD_IDS.length).toBeGreaterThanOrEqual(50);
  });
});
