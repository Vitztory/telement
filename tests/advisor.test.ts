import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { analyze, createEmptyState, type Answer, type UserState } from "@/domain";
import { CONTENT, EXPERIMENTS, QUESTIONS } from "@/content";
import { pilotSchema } from "@/services/pilot/server/db/schema";
import { PilotStore, setPilotStoreForTests, type PilotDb } from "@/services/pilot/server/store";
import { resetPilotLimitsForTests } from "@/services/pilot/server/limits";
import { CONSENT_VERSION } from "@/services/pilot/constants";
import { buildAdvisorContext } from "@/services/advisor/client";
import { ADVISOR_MAX_CHARS, ADVISOR_MAX_TURNS, cleanAdvisorText, redactPII, type AdvisorContext } from "@/services/advisor/schema";
import { ADVISOR_SYSTEM_PROMPT, buildContextMessage, parseModelReply, toGeminiTurns } from "@/services/advisor/server/prompt";
import { readGeminiConfig } from "@/services/advisor/server/gemini";
import * as advisorRoute from "@/app/api/pilot/advisor/route";
import * as joinRoute from "@/app/api/pilot/join/route";
import * as contactRoute from "@/app/api/pilot/contact/route";
import { loadMessages } from "../messages";

// ---------------------------------------------------------------------------
// Setup: a real (in-memory) pilot database, so the participant-name redaction is tested end to end.
// ---------------------------------------------------------------------------

let pg: PGlite;
let store: PilotStore;
beforeAll(async () => {
  pg = new PGlite();
  const dir = path.join(__dirname, "..", "drizzle");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of fs.readFileSync(path.join(dir, file), "utf8").split("--> statement-breakpoint")) if (stmt.trim()) await pg.exec(stmt);
  }
  store = new PilotStore(drizzle(pg, { schema: pilotSchema }) as unknown as PilotDb);
});
afterAll(async () => {
  setPilotStoreForTests(undefined);
  await pg.close();
});

type GeminiCall = { url: string; headers: Record<string, string>; body: string };
let geminiCalls: GeminiCall[];
let geminiReply: () => Response | Promise<Response>;
const geminiJson = (payload: unknown) =>
  new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(payload) }] } }] }), { status: 200 });

beforeEach(async () => {
  await pg.exec("TRUNCATE participants, sessions, journey_events, experiments, deletions, pilot_feedback CASCADE");
  setPilotStoreForTests(store);
  resetPilotLimitsForTests();
  geminiCalls = [];
  geminiReply = () => geminiJson({ reply: "Sounds like a real meeting point. Want to test it this week?", experimentId: null });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      geminiCalls.push({ url: String(url), headers: init.headers as Record<string, string>, body: String(init.body) });
      return geminiReply();
    }),
  );
  vi.stubEnv("GEMINI_API_KEY", "test-key-123");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const fullAnswers = () => {
  const answers: UserState["answers"] = {};
  QUESTIONS.forEach((x, i) => {
    if (x.kind === "single" || x.kind === "context") answers[x.id] = { kind: x.kind, optionId: x.options[0].id } as Answer;
    else if (x.kind === "multi") answers[x.id] = { kind: "multi", optionIds: x.options.slice(0, x.maxSelect).map((o) => o.id) };
    else if (x.kind === "energy") answers[x.id] = { kind: "energy", value: i % 2 ? 5 : 2 };
    else if (x.kind === "belief") answers[x.id] = { kind: "belief", value: 4 };
    else answers[x.id] = { kind: "tradeoff", lean: -2 };
  });
  return answers;
};
const state = { ...createEmptyState(), answers: fullAnswers() };
const context: AdvisorContext = buildAdvisorContext(analyze(state, CONTENT), state);

const ORIGIN = "https://pilot.test";
function req(body: unknown, init: { cookie?: string; ip?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": init.ip ?? "198.51.100.9", origin: init.origin ?? ORIGIN };
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(ORIGIN + "/api/pilot/advisor", { method: "POST", headers, body: JSON.stringify(body) });
}
const chat = (userTexts: string[], extra: Record<string, unknown> = {}) => ({
  locale: "he",
  adult: true,
  context,
  messages: userTexts.flatMap((text, i) => (i === 0 ? [{ role: "user", text }] : [{ role: "advisor", text: "תשובה קצרה." }, { role: "user", text }])),
  ...extra,
});
const send = async (body: unknown, init?: Parameters<typeof req>[1]) => {
  const res = await advisorRoute.POST(req(body, init));
  return { code: res.status, data: (await res.json()) as Record<string, unknown> };
};

describe("advisor context", () => {
  it("is IDs only and carries suggested catalog experiments", () => {
    expect(context.suggestedExperiments.length).toBeGreaterThan(0);
    expect(JSON.stringify(context)).not.toMatch(/firstName|phone|email/i);
  });
});

describe("POST /api/pilot/advisor", () => {
  it("answers with Gemini's reply, keeps only an offered experiment, and counts turns", async () => {
    const id = context.suggestedExperiments[0];
    geminiReply = () => geminiJson({ reply: "**נשמע** כמו כיוון. אפשר לנסות את זה שבוע.", experimentId: id });
    const r = await send(chat(["זה מרגיש מדויק"]));
    expect(r.code).toBe(200);
    expect(r.data).toMatchObject({ status: "ok", experimentId: id, turnsLeft: ADVISOR_MAX_TURNS - 1 });
    expect(r.data.reply).toBe("נשמע כמו כיוון. אפשר לנסות את זה שבוע."); // markdown stripped

    const other = EXPERIMENTS.map((e) => e.id).find((e) => !context.suggestedExperiments.includes(e) && !context.selectedExperiments.includes(e))!;
    geminiReply = () => geminiJson({ reply: "משהו אחר.", experimentId: other });
    expect((await send(chat(["ועוד"]))).data.experimentId).toBeNull();
  });

  it("sends the key in a header (never the URL), the system prompt, and the results as labels", async () => {
    await send(chat(["שלום"]));
    const call = geminiCalls[0];
    expect(call.url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[a-z0-9.-]+:generateContent$/);
    expect(call.url).not.toContain("test-key-123");
    expect(call.headers["x-goog-api-key"]).toBe("test-key-123");
    const body = JSON.parse(call.body);
    expect(body.systemInstruction.parts[0].text).toBe(ADVISOR_SYSTEM_PROMPT);
    expect(body.contents[0].role).toBe("user");
    expect(body.contents[0].parts[0].text).toContain("Write in: Hebrew");
    expect(body.generationConfig.responseSchema.properties.experimentId.enum).toEqual(expect.arrayContaining(context.suggestedExperiments));
  });

  it("never sends PII to Gemini: unknown fields are dropped, emails/phones and the participant's name are redacted", async () => {
    const join = await joinRoute.POST(req({ consent: true, adult: true, consentVersion: CONSENT_VERSION, locale: "he" }));
    const cookie = (join.headers.get("set-cookie") ?? "").split(";")[0];
    await contactRoute.POST(new Request(ORIGIN + "/api/pilot/contact", { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, cookie }, body: JSON.stringify({ firstName: "Dana", email: "dana@example.com", phone: "+972 54-123-4567", age: 22 }) }));
    const text = "Hi, I'm Dana! dana.k@example.com, call +972 54-123-4567 or 0541234567. ולDana יש רעיון.";
    const r = await send(
      {
        ...chat([text]),
        firstName: "Dana",
        email: "dana@example.com",
        phone: "0541234567",
        context: { ...context, firstName: "Dana", email: "dana@example.com" },
      },
      { cookie },
    );
    expect(r.code).toBe(200);
    expect(r.data.status).toBe("ok");
    const sent = geminiCalls[0].body;
    for (const pii of ["Dana", "dana", "example.com", "4567", "0541234567", "firstName", "email\""]) expect(sent).not.toContain(pii);
    expect(sent).toContain("[name]");
    expect(sent).toContain("[email]");
    expect(sent).toContain("[phone]");
  });

  it("falls back gracefully without GEMINI_API_KEY (no call), and on API errors, timeouts or blocks", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const m = await loadMessages("he");
    let r = await send(chat(["אין לי הרבה זמן כרגע"]));
    expect(geminiCalls).toHaveLength(0);
    expect(r.code).toBe(200);
    expect(r.data).toMatchObject({ status: "fallback", experimentId: context.suggestedExperiments[0], turnsLeft: ADVISOR_MAX_TURNS - 1 });
    expect(r.data.reply).toContain(m.experiments[context.suggestedExperiments[0] as keyof typeof m.experiments].title);

    vi.stubEnv("GEMINI_API_KEY", "test-key-123");
    for (const fail of [
      () => new Response("{}", { status: 500 }),
      () => new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 }),
      () => new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }), { status: 200 }),
      () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply": "cut off' }] } }] }), { status: 200 }),
      () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" })),
      () => Promise.reject(new TypeError("network")),
    ]) {
      geminiReply = fail;
      r = await send(chat(["שלום"]));
      expect(r.code).toBe(200);
      expect(r.data.status).toBe("fallback");
      expect(r.data.reply).toBeTruthy();
    }
  });

  it("enforces the 6-turn limit on the server", async () => {
    const six = Array.from({ length: ADVISOR_MAX_TURNS }, (_, i) => `הודעה ${i + 1}`);
    expect((await send(chat(six))).data).toMatchObject({ status: "ok", turnsLeft: 0 });
    const seven = [...six, "עוד אחת"];
    const r = await send(chat(seven));
    expect(r.code).toBe(400);
    expect(r.data.status).toBe("turnLimit");
    expect(geminiCalls).toHaveLength(1);
  });

  it("rate-limits per IP (or participant)", async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await send(chat(["שלום"]))).code;
    expect(last).toBe(429);
    expect((await send(chat(["שלום"]), { ip: "192.0.2.44" })).code).toBe(200);
  });

  it("caps messages at 500 characters and strips control and bidi-override characters", async () => {
    const r = await send(chat(["א".repeat(ADVISOR_MAX_CHARS + 1)]));
    expect(r).toMatchObject({ code: 400, data: { status: "tooLong" } });
    expect((await send(chat(["א".repeat(ADVISOR_MAX_CHARS)]))).code).toBe(200);

    await send(chat(["שלום\u202e עולם\u0007\u2066!"]));
    const sent = geminiCalls[geminiCalls.length - 1].body;
    expect(sent).toContain("שלום עולם!");
    expect(sent).not.toMatch(/\\u202e|\\u2066|\\u0007/i);
  });

  it("rejects bad requests: no 18+ confirmation, cross-origin, history ending with the advisor, unknown IDs", async () => {
    expect((await send({ ...chat(["hi"]), adult: false })).code).toBe(400);
    expect((await send(chat(["hi"]), { origin: "https://evil.example" })).code).toBe(403);
    expect((await send({ ...chat(["hi"]), messages: [{ role: "user", text: "hi" }, { role: "advisor", text: "yo" }] })).code).toBe(400);
    expect((await send({ ...chat(["hi"]), context: { ...context, corePathways: ["notACluster"] } })).code).toBe(400);
    expect(geminiCalls).toHaveLength(0);
  });
});

describe("advisor helpers", () => {
  it("redactPII handles emails, phone formats and names with Hebrew prefixes, but leaves short numbers alone", () => {
    expect(redactPII("mail me at a.b-c@mail.co.il or 054-123-4567", [])).toBe("mail me at [email] or [phone]");
    expect(redactPII("שלום, אני נועה ולנועה יש 3 חתולים", ["נועה"])).toBe("שלום, אני [name] ול[name] יש 3 חתולים");
    expect(redactPII("Danaher is not Dana", ["dana"])).toBe("Danaher is not [name]");
    expect(redactPII("ב-2026 עשיתי 14 ימים", [])).toBe("ב-2026 עשיתי 14 ימים");
  });

  it("cleanAdvisorText keeps Hebrew/ZWJ text but drops bidi overrides", () => {
    expect(cleanAdvisorText("  a\u202eb\u2067c\r\n\n\n\nd ")).toBe("abc\n\nd");
    expect(cleanAdvisorText("👩‍💻")).toBe("👩‍💻");
  });

  it("Gemini turns start with the results and alternate", () => {
    const turns = toGeminiTurns("CTX", [
      { role: "advisor", text: "opening" },
      { role: "user", text: "a" },
      { role: "user", text: "b" },
    ]);
    expect(turns.map((t) => t.role)).toEqual(["user", "model", "user"]);
    expect(turns[2].text).toBe("a\n\nb");
  });

  it("parseModelReply rejects half-written JSON and unknown experiments", () => {
    expect(parseModelReply('{"reply": "x', ["e1"])).toBeNull();
    expect(parseModelReply("plain words", ["e1"])).toEqual({ reply: "plain words", experimentId: null });
    expect(parseModelReply('{"reply":"ok","experimentId":"zz"}', ["e1"])).toEqual({ reply: "ok", experimentId: null });
  });

  it("readGeminiConfig: no key → disabled; unsafe model names fall back to the default", () => {
    expect(readGeminiConfig({})).toBeNull();
    expect(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "../x?y" })?.model).toBe("gemini-3.5-flash");
    expect(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-3.8-flash" })?.model).toBe("gemini-3.8-flash");
  });

  it("the context message holds localized labels, never raw contact fields", async () => {
    const msg = await buildContextMessage(context, "en");
    expect(msg).toContain("Write in: English");
    expect(msg).not.toMatch(/aptitude\.|passion\./);
    expect(msg).toContain("Ways to learn and explore");
    expect(msg).toContain("Shadowing a professional");
    expect(await buildContextMessage(context, "he")).toContain("הצמדות כצל לאיש מקצוע");
  });
});

describe("gender-neutral Hebrew", () => {
  const GENDERED = /(^|[^\u0590-\u05ff])(אתה|תרצה|תרצי|מוכן|מוכנה|תנסה|תנסי|בן\/בת|את\/ה)(?=$|[^\u0590-\u05ff])/;
  const SLASH = /[\u0590-\u05ff]\/[\u0590-\u05ff]/;

  it("the system prompt requires plural/impersonal Hebrew and forbids slash forms", () => {
    expect(ADVISOR_SYSTEM_PROMPT).toMatch(/plural forms/);
    expect(ADVISOR_SYSTEM_PROMPT).toMatch(/never slash forms/);
    expect(ADVISOR_SYSTEM_PROMPT).toMatch(/Two to four short sentences/);
    expect(ADVISOR_SYSTEM_PROMPT).toMatch(/7–14 days/);
  });

  it("all Hebrew advisor, privacy and consent copy is gender-neutral, with no slash forms", async () => {
    const m = await loadMessages("he");
    const strings: string[] = [];
    const walk = (v: unknown) => (typeof v === "string" ? strings.push(v) : v && typeof v === "object" && Object.values(v).forEach(walk));
    walk(m.Advisor);
    walk(m.learningMethods);
    walk([m.Restore, m.RestoreEmail, m.Privacy.pilotRestore]);
    walk(Object.entries(m.Pilot).filter(([k]) => k.startsWith("restore")).map(([, v]) => v));
    walk([m.Experiments.methodsTitle, m.Experiments.methodsSubtitle, m.Experiments.methodsCount]);
    walk([m.Privacy.advisorTitle, m.Privacy.advisorBody, m.Privacy.pilotAdvisor, m.Pilot.storeAdvisor, m.Pilot.deleteServerConfirm, m.Pilot.privateNote]);
    expect(strings.length).toBeGreaterThan(25);
    for (const s of strings) {
      expect(s, s).not.toMatch(GENDERED);
      expect(s, s).not.toMatch(SLASH);
    }
  });

  it("en and he advisor copy have the same keys and placeholders", async () => {
    const [en, he] = await Promise.all([loadMessages("en"), loadMessages("he")]);
    const flat = (o: Record<string, unknown>, p = ""): Record<string, string> =>
      Object.entries(o).reduce((acc, [k, v]) => (typeof v === "string" ? { ...acc, [p + k]: v } : { ...acc, ...flat(v as Record<string, unknown>, `${p}${k}.`) }), {});
    const [fe, fh] = [flat(en.Advisor), flat(he.Advisor)];
    expect(Object.keys(fh).sort()).toEqual(Object.keys(fe).sort());
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(fe)) expect(ph(fh[k]), k).toEqual(ph(fe[k]));
  });

  it("the privacy page and consent mention Gemini, and say chats are saved only by choice, in the pilot", async () => {
    const [en, he] = await Promise.all([loadMessages("en"), loadMessages("he")]);
    expect(en.Privacy.advisorBody).toMatch(/Google \(Gemini\)/);
    expect(en.Privacy.advisorBody).toMatch(/Without the pilot, the conversation is kept only in this browser and we don't save it/);
    expect(en.Privacy.advisorBody).toMatch(/we ask once whether to save it/);
    expect(en.Privacy.advisorBody).toMatch(/12 months/);
    expect(en.Privacy.advisorBody).toMatch(/no name or contact details/);
    expect(he.Privacy.advisorBody).toMatch(/Gemini/);
    expect(he.Privacy.advisorBody).toMatch(/בלי הפיילוט, השיחה נשמרת רק בדפדפן הזה, ואנחנו לא שומרים אותה/);
    expect(he.Privacy.advisorBody).toMatch(/12 חודשים/);
    expect(en.Pilot.storeAdvisor).toMatch(/only if you choose/);
    expect(he.Pilot.storeAdvisor).toMatch(/רק אם בוחרים/);
    for (const m of [en, he]) {
      expect(m.Pilot.storeAdvisor).toMatch(/Gemini/);
      expect(m.Pilot).not.toHaveProperty("neverAdvisor");
      expect(m.Privacy).not.toHaveProperty("neverAdvisor");
    }
    // Without a saved yes the chat notice still says nothing is saved; with one, it says so.
    expect(en.Advisor.notice).toMatch(/kept only in this browser; we don't save it on our server/);
    expect(he.Advisor.notice).toMatch(/רק בדפדפן הזה, ולא אצלנו/);
    expect(en.Advisor.noticeSaved).toMatch(/saved with your pilot data/);
    expect(he.Advisor.noticeSaved).toMatch(/נשמרת אצלנו/);
  });
});
