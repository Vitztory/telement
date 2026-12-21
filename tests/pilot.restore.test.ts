import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { analyze, createEmptyState, type Answer, type UserState } from "@/domain";
import { CONTENT, QUESTIONS } from "@/content";
import { pilotSchema } from "@/services/pilot/server/db/schema";
import { PilotStore, setPilotStoreForTests, type PilotDb } from "@/services/pilot/server/store";
import { resetPilotLimitsForTests } from "@/services/pilot/server/limits";
import { hashToken } from "@/services/pilot/server/auth";
import { ADVISOR_COLUMNS, advisorRows, toCsv } from "@/services/pilot/server/export";
import { ADVISOR_STORAGE_SINCE, CONSENT_VERSION, RESTORE_TOKEN_MINUTES, canStoreAdvisorChats } from "@/services/pilot/constants";
import { buildAdvisorContext } from "@/services/advisor/client";

const sent: { to: string; subject: string; text: string; html: string }[] = [];
vi.mock("@/services/report/server/sender", () => ({
  sendReportEmail: vi.fn(async (msg: { to: string; subject: string; text: string; html: string }) => {
    sent.push(msg);
    return { ok: true };
  }),
}));

import * as statusRoute from "@/app/api/pilot/route";
import * as joinRoute from "@/app/api/pilot/join/route";
import * as syncRoute from "@/app/api/pilot/sync/route";
import * as contactRoute from "@/app/api/pilot/contact/route";
import * as meRoute from "@/app/api/pilot/me/route";
import * as advisorRoute from "@/app/api/pilot/advisor/route";
import * as conversationRoute from "@/app/api/pilot/advisor/conversation/route";
import * as restoreRoute from "@/app/api/pilot/restore/route";
import * as restoreRequestRoute from "@/app/api/pilot/restore/request/route";
import * as restoreVerifyRoute from "@/app/api/pilot/restore/verify/route";
import * as retentionRoute from "@/app/api/cron/retention/route";
import * as loginRoute from "@/app/api/admin/login/route";
import * as exportRoute from "@/app/api/admin/export/route";

// A real Postgres (PGlite, in memory) with the real migrations, as in pilot.test.ts.
let pg: PGlite;
let store: PilotStore;
const TABLES = ["participants", "sessions", "journey_events", "experiments", "deletions", "pilot_feedback", "advisor_conversations", "advisor_messages", "device_tokens", "restore_tokens"];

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
beforeEach(async () => {
  await pg.exec(`TRUNCATE ${TABLES.join(", ")} CASCADE`);
  setPilotStoreForTests(store);
  resetPilotLimitsForTests();
  sent.length = 0;
  vi.stubEnv("GEMINI_API_KEY", ""); // built-in fallback replies: no network
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("EMAIL_FROM", "Element Compass <hello@example.org>");
  vi.stubEnv("APP_URL", "https://telement.example");
});
afterEach(() => vi.unstubAllEnvs());

const count = async (table: string) => Number((await pg.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n);

const ORIGIN = "https://pilot.test";
function req(url: string, init: { method?: string; body?: unknown; cookie?: string; ip?: string; origin?: string; host?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": init.ip ?? "203.0.113.20", origin: init.origin ?? ORIGIN };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.host) headers.host = init.host;
  return new Request(ORIGIN + url, { method: init.method ?? "POST", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
}
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];
const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

async function join(locale: "en" | "he" = "he") {
  const res = await joinRoute.POST(req("/api/pilot/join", { body: { consent: true, adult: true, consentVersion: CONSENT_VERSION, locale } }));
  expect(res.status).toBe(200);
  return cookieOf(res);
}
async function addContact(cookie: string, email = "dana@example.com") {
  const res = await contactRoute.POST(req("/api/pilot/contact", { cookie, body: { firstName: "Dana", email, age: 30 } }));
  expect(res.status).toBe(200);
}
/** A participant who joined under the consent text from before chats were stored. */
async function oldParticipant() {
  const token = "old-consent-token-abcdefghijklmnopqrstuvwxyz";
  await store.createParticipant({ tokenHash: hashToken(token), locale: "he", consentVersion: "2026-12-10" });
  const [{ id }] = (await pg.query<{ id: string }>("select id from participants")).rows;
  return { id, cookie: `ec_pilot=${token}` };
}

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
const context = buildAdvisorContext(analyze(state, CONTENT), state);
const opening = { role: "advisor", text: "Opening reflection." };
const ask = async (cookie: string | undefined, messages: { role: string; text: string }[]) => {
  const res = await advisorRoute.POST(req("/api/pilot/advisor", { cookie, body: { locale: "en", adult: true, context, messages } }));
  return { code: res.status, data: await json(res) };
};
const saved = async (cookie: string) => json(await conversationRoute.GET(req("/api/pilot/advisor/conversation", { method: "GET", cookie })));

describe("consent versions", () => {
  it("chats are stored only under the consent text that mentions them", () => {
    expect(CONSENT_VERSION >= ADVISOR_STORAGE_SINCE).toBe(true);
    expect(canStoreAdvisorChats(CONSENT_VERSION)).toBe(true);
    expect(canStoreAdvisorChats("2026-12-10")).toBe(false);
    expect(canStoreAdvisorChats("")).toBe(false);
  });

  it("existing participants are asked once: re-consent updates the same participant (no new one, no new cookie)", async () => {
    const { id, cookie } = await oldParticipant();
    expect(await json(await statusRoute.GET(req("/api/pilot", { method: "GET", cookie })))).toMatchObject({ joined: true, consentCurrent: false });
    const res = await joinRoute.POST(req("/api/pilot/join", { cookie, body: { consent: true, adult: true, consentVersion: CONSENT_VERSION, locale: "he" } }));
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ status: "ok", reconsented: true, contact: false });
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await count("participants")).toBe(1);
    expect((await pg.query<{ id: string; consent_version: string }>("select id, consent_version from participants")).rows).toEqual([{ id, consent_version: CONSENT_VERSION }]);
    expect(await json(await statusRoute.GET(req("/api/pilot", { method: "GET", cookie })))).toMatchObject({ joined: true, consentCurrent: true });
  });
});

describe("advisor chats on the server", () => {
  it("are not stored for visitors outside the pilot or for participants under the old consent", async () => {
    expect((await ask(undefined, [opening, { role: "user", text: "hello" }])).data).toMatchObject({ status: "fallback", stored: false });
    const { cookie } = await oldParticipant();
    expect((await ask(cookie, [opening, { role: "user", text: "hello" }])).data).toMatchObject({ stored: false });
    expect(await count("advisor_conversations")).toBe(0);
    expect(await count("advisor_messages")).toBe(0);
    expect(await saved(cookie)).toMatchObject({ stored: false, conversation: null });
  });

  it("are stored (redacted) for participants under the current consent; history and turn count come from the database", async () => {
    const cookie = await join("en");
    await addContact(cookie);
    const r1 = await ask(cookie, [opening, { role: "user", text: "I'm Dana, write to dana@example.com" }]);
    expect(r1.data).toMatchObject({ stored: true, turnsLeft: 5 });
    const conv = await saved(cookie);
    const c = conv.conversation as { id: string; turnCount: number; messages: { role: string; text: string }[] };
    expect(c.id).toBe(r1.data.conversationId);
    expect(c.turnCount).toBe(1);
    expect(c.messages.map((m) => m.role)).toEqual(["advisor", "user", "advisor"]);
    expect(c.messages[0].text).toBe("Opening reflection.");
    expect(c.messages[1].text).not.toMatch(/Dana|example\.com/);
    expect(c.messages[1].text).toContain("[email]");

    // The browser "forgets" the chat and sends only a new message: the server still counts from what it has.
    const r2 = await ask(cookie, [opening, { role: "user", text: "second" }]);
    expect(r2.data).toMatchObject({ stored: true, turnsLeft: 4, conversationId: c.id });
    expect(await count("advisor_conversations")).toBe(1);
    expect(await count("advisor_messages")).toBe(5);
    for (let i = 3; i <= 6; i++) expect((await ask(cookie, [opening, { role: "user", text: `m${i}` }])).code).toBe(200);
    expect((await ask(cookie, [opening, { role: "user", text: "seventh" }])).data).toMatchObject({ status: "turnLimit" });
  });

  it("'start new' archives the chat, leaves the map and the plan alone, and is limited per day", async () => {
    const cookie = await join("en");
    await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: { energyCare: { kind: "energy", value: 5 } }, events: [] } }));
    const answersBefore = (await pg.query("select answers from sessions")).rows;
    await ask(cookie, [opening, { role: "user", text: "hello" }]);
    const first = (await saved(cookie)).conversation as { id: string };

    const res = await conversationRoute.POST(req("/api/pilot/advisor/conversation", { cookie, body: { action: "new" } }));
    expect(await json(res)).toMatchObject({ status: "ok", stored: true });
    expect(await saved(cookie)).toMatchObject({ stored: true, conversation: null });
    expect((await pg.query("select status from advisor_conversations")).rows).toEqual([{ status: "archived" }]);
    expect((await pg.query("select answers from sessions")).rows).toEqual(answersBefore);

    const r = await ask(cookie, [opening, { role: "user", text: "fresh start" }]);
    expect(r.data).toMatchObject({ turnsLeft: 5 });
    expect(r.data.conversationId).not.toBe(first.id);

    expect((await conversationRoute.POST(req("/api/pilot/advisor/conversation", { cookie, body: { action: "nope" } }))).status).toBe(400);
    expect((await conversationRoute.POST(req("/api/pilot/advisor/conversation", { cookie, body: { action: "new" }, origin: "https://evil.example" }))).status).toBe(403);
    let last = 200;
    for (let i = 0; i < 6; i++) last = (await conversationRoute.POST(req("/api/pilot/advisor/conversation", { cookie, body: { action: "new" } }))).status;
    expect(last).toBe(429);
  });

  it("'Delete my data' deletes chats, messages and sign-in tokens with the participant", async () => {
    const cookie = await join();
    await addContact(cookie);
    await ask(cookie, [opening, { role: "user", text: "hello" }]);
    await restoreRequestRoute.POST(req("/api/pilot/restore/request", { body: { email: "dana@example.com", locale: "he" } }));
    expect(await count("advisor_messages")).toBeGreaterThan(0);
    expect(await count("restore_tokens")).toBe(1);
    await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie }));
    for (const t of ["participants", "advisor_conversations", "advisor_messages", "restore_tokens", "device_tokens"]) expect(await count(t), t).toBe(0);
  });
});

describe("restore on another device", () => {
  const request = (email: string, init: Parameters<typeof req>[1] = {}) => restoreRequestRoute.POST(req("/api/pilot/restore/request", { ...init, body: { email, locale: "he" } }));
  const tokenFrom = (text: string) => /#t=([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? "";
  const verify = (token: string, init: Parameters<typeof req>[1] = {}) => restoreVerifyRoute.POST(req("/api/pilot/restore/verify", { ...init, body: { token } }));

  it("is off without email + APP_URL, and the status says so", async () => {
    vi.stubEnv("APP_URL", "");
    expect((await request("dana@example.com")).status).toBe(503);
    expect(await json(await statusRoute.GET(req("/api/pilot", { method: "GET" })))).toMatchObject({ enabled: true, restore: false });
    vi.stubEnv("APP_URL", "https://telement.example");
    expect(await json(await statusRoute.GET(req("/api/pilot", { method: "GET" })))).toMatchObject({ restore: true });
  });

  it("answers the same whether or not the email is known, and emails a link to APP_URL only (never the Host header)", async () => {
    const cookie = await join();
    await addContact(cookie, "Dana@Example.com");
    const unknown = await request("nobody@example.com");
    expect(unknown.status).toBe(200);
    const known = await request("dana@example.com", { host: "evil.example" });
    expect(known.status).toBe(200);
    expect(await json(unknown)).toEqual(await json(known));
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("dana@example.com");
    expect(sent[0].text).toMatch(/^.*https:\/\/telement\.example\/he\/restore#t=[A-Za-z0-9_-]{20,}/m);
    expect(sent[0].html).not.toContain("evil.example");
    expect(sent[0].text).toContain(String(RESTORE_TOKEN_MINUTES));
    // Only the hash is stored.
    const token = tokenFrom(sent[0].text);
    const rows = (await pg.query<{ token_hash: string }>("select token_hash from restore_tokens")).rows;
    expect(rows).toEqual([{ token_hash: hashToken(token) }]);
  });

  it("validates input and limits requests per IP and per email", async () => {
    for (const body of [{ email: "not-an-email", locale: "he" }, { email: "a@b.co", locale: "fr" }, { email: "a@b.co", locale: "he", extra: 1 }])
      expect((await restoreRequestRoute.POST(req("/api/pilot/restore/request", { body }))).status).toBe(400);
    expect((await request("a@b.co", { origin: "https://evil.example" })).status).toBe(403);

    const cookie = await join();
    await addContact(cookie);
    for (let i = 0; i < 5; i++) await request("dana@example.com", { ip: `198.51.100.${i}` });
    expect(sent).toHaveLength(3); // per-email limit: the answer stays "ok", nothing more is sent
    resetPilotLimitsForTests();
    let last = 200;
    for (let i = 0; i < 6; i++) last = (await request(`x${i}@example.com`)).status;
    expect(last).toBe(429);
  });

  it("a link works once: the new device gets its own cookie, the original keeps working, and the data comes back", async () => {
    const cookie = await join();
    await addContact(cookie);
    const answers = { energyCare: { kind: "energy", value: 5 } };
    const events = [
      { type: "hypothesis", checkpoint: "flow", hypothesisId: "passion:passion.healthWellbeing", reaction: "spotOn", at: new Date().toISOString() },
      { type: "beat", status: "later", at: new Date().toISOString() },
    ];
    expect((await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers, events } }))).status).toBe(200);
    await request("dana@example.com");
    const token = tokenFrom(sent[0].text);

    expect((await restoreRoute.GET(req("/api/pilot/restore", { method: "GET" }))).status).toBe(401);
    expect((await verify(token, { origin: "https://evil.example" })).status).toBe(403);
    const ok = await verify(token);
    expect(ok.status).toBe(200);
    const deviceCookie = cookieOf(ok);
    expect(deviceCookie).toMatch(/^ec_pilot=[A-Za-z0-9_-]{40,}$/);
    expect(deviceCookie).not.toBe(cookie);
    expect(await count("device_tokens")).toBe(1);

    const data = (await json(await restoreRoute.GET(req("/api/pilot/restore", { method: "GET", cookie: deviceCookie })))).data as Record<string, unknown>;
    expect(data.answers).toEqual(answers);
    expect(data.hypotheses).toEqual([{ checkpoint: "flow", id: "passion:passion.healthWellbeing", reaction: "spotOn" }]);
    expect(data.beat).toBe("later");
    expect(data).toMatchObject({ contact: true, consentVersion: CONSENT_VERSION });
    expect(JSON.stringify(data)).not.toMatch(/dana|token/i);
    expect(await json(await statusRoute.GET(req("/api/pilot", { method: "GET", cookie })))).toMatchObject({ joined: true });
    expect(await json(await statusRoute.GET(req("/api/pilot", { method: "GET", cookie: deviceCookie })))).toMatchObject({ joined: true });

    // Second use of the same link is refused.
    expect(await json(await verify(token))).toMatchObject({ status: "invalid", reason: "expired" });
  });

  it("an expired, unknown or malformed link is refused", async () => {
    const cookie = await join();
    const [p] = (await pg.query<{ id: string }>("select id from participants")).rows;
    const token = "expired-token-abcdefghijklmnopqrstuvwxyz0123";
    await store.createRestoreToken(p.id, hashToken(token), new Date(Date.now() - 1000));
    expect(await json(await verify(token))).toMatchObject({ reason: "expired" });
    expect(await json(await verify("never-issued-abcdefghijklmnopqrstuvwxyz"))).toMatchObject({ reason: "expired" });
    expect((await verify("short")).status).toBe(400);
    expect((await verify("bad token with spaces and more characters")).status).toBe(400);
    // Tokens issued within the window expire 15 minutes later.
    await store.createRestoreToken(p.id, hashToken(token + "x"), new Date(Date.now() + RESTORE_TOKEN_MINUTES * 60_000));
    expect(await store.consumeRestoreToken(hashToken(token + "x"), new Date(Date.now() + (RESTORE_TOKEN_MINUTES + 1) * 60_000))).toBeNull();
    expect(cookie).toBeTruthy();
  });

  it("retention purges used and expired tokens, and keeps valid ones", async () => {
    await join();
    const [p] = (await pg.query<{ id: string }>("select id from participants")).rows;
    await store.createRestoreToken(p.id, "h-expired", new Date(Date.now() - 1000));
    await store.createRestoreToken(p.id, "h-used", new Date(Date.now() + 60_000));
    await store.consumeRestoreToken("h-used");
    await store.createRestoreToken(p.id, "h-valid", new Date(Date.now() + 60_000));
    vi.stubEnv("CRON_SECRET", "a-long-cron-secret-value");
    const res = await retentionRoute.GET(new Request(ORIGIN + "/api/cron/retention", { headers: { authorization: "Bearer a-long-cron-secret-value" } }));
    expect(res.status).toBe(200);
    expect((await pg.query<{ token_hash: string }>("select token_hash from restore_tokens")).rows).toEqual([{ token_hash: "h-valid" }]);
  });
});

describe("admin: advisor export", () => {
  it("advisor CSV has one row per message, columns in sync, and no token hashes anywhere in the export", async () => {
    const cookie = await join("en");
    await addContact(cookie);
    await ask(cookie, [opening, { role: "user", text: "=HYPERLINK(1)" }]);
    await restoreRequestRoute.POST(req("/api/pilot/restore/request", { body: { email: "dana@example.com", locale: "en" } }));
    const verified = await restoreVerifyRoute.POST(req("/api/pilot/restore/verify", { body: { token: /#t=([A-Za-z0-9_-]+)/.exec(sent[0].text)![1] } }));
    expect(verified.status).toBe(200);

    const data = await store.exportData();
    const rows = advisorRows(data);
    expect(rows).toHaveLength(3);
    expect(Object.keys(rows[0])).toEqual([...ADVISOR_COLUMNS]);
    expect(rows.map((r) => r.role)).toEqual(["advisor", "user", "advisor"]);
    expect(toCsv(rows, ADVISOR_COLUMNS)).toContain(`"'=HYPERLINK(1)"`);

    vi.stubEnv("ADMIN_PASSWORD", "a-very-long-admin-password");
    vi.stubEnv("ADMIN_SESSION_SECRET", "a-very-long-admin-session-secret-value-123");
    const login = await loginRoute.POST(req("/api/admin/login", { body: { password: "a-very-long-admin-password" } }));
    const admin = cookieOf(login);
    const csv = await exportRoute.GET(req("/api/admin/export?format=csv&dataset=advisor", { method: "GET", cookie: admin }));
    expect(csv.headers.get("content-disposition")).toMatch(/pilot-advisor-/);
    const body = await csv.text();
    expect(body.split("\r\n")[0]).toContain('"conversation_id"');
    const full = await (await exportRoute.GET(req("/api/admin/export?format=json", { method: "GET", cookie: admin }))).text();
    expect(full).toContain('"advisorMessages"');
    expect(full).not.toMatch(/token_?hash/i);
    const tokenHashes = [
      ...(await pg.query<{ h: string }>("select token_hash as h from participants")).rows,
      ...(await pg.query<{ h: string }>("select token_hash as h from device_tokens")).rows,
      ...(await pg.query<{ h: string }>("select token_hash as h from restore_tokens")).rows,
    ].map((r) => r.h);
    expect(tokenHashes.length).toBe(3);
    for (const h of tokenHashes) expect(full).not.toContain(h);
    expect(JSON.parse(full).summary).toMatchObject({ advisorConversations: 1, advisorMessages: 3 });
  });
});
