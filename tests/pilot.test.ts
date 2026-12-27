import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { analyze, type AnswerMap } from "@/domain";
import { CONTENT, QUESTIONS } from "@/content";
import { pilotSchema } from "@/services/pilot/server/db/schema";
import { PilotStore, setPilotStoreForTests, type PilotDb } from "@/services/pilot/server/store";
import { resetPilotLimitsForTests } from "@/services/pilot/server/limits";
import { ADVISOR_CONSENT_VERSION, CONSENT_VERSION, RESTORE_TOKEN_TTL_MS } from "@/services/pilot/constants";
import { ADVISOR_COLUMNS, FEEDBACK_COLUMNS, SESSION_COLUMNS, advisorRows, feedbackRows, sessionRows, summary, toCsv } from "@/services/pilot/server/export";
import * as statusRoute from "@/app/api/pilot/route";
import * as joinRoute from "@/app/api/pilot/join/route";
import * as syncRoute from "@/app/api/pilot/sync/route";
import * as contactRoute from "@/app/api/pilot/contact/route";
import * as meRoute from "@/app/api/pilot/me/route";
import * as feedbackRoute from "@/app/api/pilot/feedback/route";
import * as loginRoute from "@/app/api/admin/login/route";
import * as exportRoute from "@/app/api/admin/export/route";
import * as retentionRoute from "@/app/api/cron/retention/route";
import * as advisorConsentRoute from "@/app/api/pilot/advisor/consent/route";
import * as conversationsRoute from "@/app/api/pilot/advisor/conversations/route";
import * as restoreRequestRoute from "@/app/api/pilot/restore/request/route";
import * as restoreVerifyRoute from "@/app/api/pilot/restore/verify/route";
import { setRestoreMailerForTests, buildRestoreEmail } from "@/services/pilot/server/restoreMail";
import { hashToken } from "@/services/pilot/server/auth";
import * as messagesRoute from "@/app/api/pilot/advisor/conversations/[id]/messages/route";

// ---------------------------------------------------------------------------
// A real Postgres (PGlite, in memory) with the real migrations, so SQL, constraints and cascades are tested.
// ---------------------------------------------------------------------------

let pg: PGlite;
let store: PilotStore;
const TABLES = ["admin_reads", "participants", "sessions", "journey_events", "experiments", "deletions", "pilot_feedback", "participant_devices", "restore_tokens", "advisor_conversations", "advisor_messages"];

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
});
afterEach(() => vi.unstubAllEnvs());

const count = async (table: string) => Number(((await pg.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]).n);

const ORIGIN = "https://pilot.test";
function req(url: string, init: { method?: string; body?: unknown; cookie?: string; ip?: string; origin?: string | null; raw?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": init.ip ?? "203.0.113.7" };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(ORIGIN + url, { method: init.method ?? "POST", headers, body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)) });
}
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];
const validJoin = { consent: true, adult: true, consentVersion: CONSENT_VERSION, locale: "he" };

async function join(ip = "203.0.113.7") {
  const res = await joinRoute.POST(req("/api/pilot/join", { body: validJoin, ip }));
  expect(res.status).toBe(200);
  return cookieOf(res);
}

function someAnswers(): AnswerMap {
  const answers: AnswerMap = {};
  for (const q of QUESTIONS.slice(0, 12)) {
    if (q.kind === "single" || q.kind === "context") answers[q.id] = { kind: q.kind, optionId: q.options[0].id } as AnswerMap[string];
    else if (q.kind === "multi") answers[q.id] = { kind: "multi", optionIds: q.options.slice(0, q.maxSelect).map((o) => o.id) };
    else if (q.kind === "energy") answers[q.id] = { kind: "energy", value: 5 };
  }
  return answers;
}
const at = () => new Date().toISOString();

describe("pilot off (no database configured)", () => {
  it("reports disabled and refuses writes", async () => {
    setPilotStoreForTests(null);
    expect(await (await statusRoute.GET(req("/api/pilot", { method: "GET" }))).json()).toEqual({ enabled: false, joined: false, contact: false });
    expect((await joinRoute.POST(req("/api/pilot/join", { body: validJoin }))).status).toBe(503);
    expect((await syncRoute.POST(req("/api/pilot/sync", { body: { answers: {}, events: [] } }))).status).toBe(503);
  });
});

describe("join: explicit consent, adults only", () => {
  it("requires both consent boxes and the current consent version, with no extra fields", async () => {
    for (const body of [
      { ...validJoin, consent: false },
      { ...validJoin, adult: false },
      { ...validJoin, consentVersion: "2020-01-01" },
      { ...validJoin, email: "x@y.z" },
      { consent: true, adult: true, locale: "he" },
    ])
      expect((await joinRoute.POST(req("/api/pilot/join", { body }))).status, JSON.stringify(body)).toBe(400);
    expect(await count("participants")).toBe(0);
  });

  it("creates a participant and an empty session, and sets an httpOnly Secure cookie scoped to the pilot API", async () => {
    const res = await joinRoute.POST(req("/api/pilot/join", { body: validJoin }));
    expect(res.status).toBe(200);
    const sc = res.headers.get("set-cookie")!;
    expect(sc).toMatch(/^ec_pilot=[A-Za-z0-9_-]{40,};/);
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/Secure/i);
    expect(sc).toMatch(/Path=\/api\/pilot/);
    expect(sc).toMatch(/SameSite=lax/i);
    const token = cookieOf(res).split("=")[1];
    const row = (await pg.query<Record<string, unknown>>("select * from participants")).rows[0];
    expect(row.token_hash).not.toBe(token);
    expect(row.adult_confirmed).toBe(true);
    expect(row.consent_version).toBe(CONSENT_VERSION);
    expect(row.first_name).toBeNull();
    expect(await count("sessions")).toBe(1);
  });

  it("never stores the IP address or user agent", async () => {
    const cookie = await join("198.51.100.23");
    await syncRoute.POST(req("/api/pilot/sync", { cookie, ip: "198.51.100.23", body: { answers: someAnswers(), events: [{ type: "beat", status: "done", at: at() }] } }));
    const dump = JSON.stringify(await store.exportData());
    expect(dump).not.toContain("198.51.100.23");
    const cols = (await pg.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema='public'")).rows.map((r) => r.column_name);
    expect(cols.filter((c) => /(^|_)ip(_|$)|address|agent/i.test(c))).toEqual([]);
  });

  it("rejects other websites and limits sign-ups per IP", async () => {
    expect((await joinRoute.POST(req("/api/pilot/join", { body: validJoin, origin: "https://evil.example" }))).status).toBe(403);
    for (let i = 0; i < 5; i++) await join("192.0.2.1");
    expect((await joinRoute.POST(req("/api/pilot/join", { body: validJoin, ip: "192.0.2.1" }))).status).toBe(429);
  });

  it("status reflects the cookie", async () => {
    const cookie = await join();
    expect(await (await statusRoute.GET(req("/api/pilot", { method: "GET", cookie }))).json()).toEqual({ enabled: true, joined: true, contact: false });
    expect(await (await statusRoute.GET(req("/api/pilot", { method: "GET", cookie: "ec_pilot=not-a-real-token-at-all-123" }))).json()).toMatchObject({ joined: false });
  });
});

describe("sync: answers, recomputed profile, journey events", () => {
  it("needs the participant cookie", async () => {
    expect((await syncRoute.POST(req("/api/pilot/sync", { body: { answers: {}, events: [] } }))).status).toBe(401);
  });

  it("rejects anything outside the whitelist: unknown options, extra fields, free text, oversize bodies", async () => {
    const cookie = await join();
    const bad = [
      { answers: { flowMoments: { kind: "multi", optionIds: ["hacking"] } }, events: [] },
      { answers: { flowMoments: { kind: "single", optionId: "fixingTech" } }, events: [] },
      { answers: { notAQuestion: { kind: "energy", value: 3 } }, events: [] },
      { answers: {}, events: [], profile: { scores: {} } },
      { answers: {}, events: [{ type: "checkIn", experimentId: "tinyApp", energy: 4, ease: 4, wantMore: 4, note: "my name is Dana", at: at() }] },
      { answers: {}, events: [{ type: "swap", questionId: "flowMoments", in: "<script>", out: "writing", at: at() }] },
    ];
    for (const body of bad) expect((await syncRoute.POST(req("/api/pilot/sync", { cookie, body }))).status, JSON.stringify(body).slice(0, 80)).toBe(400);
    expect((await syncRoute.POST(req("/api/pilot/sync", { cookie, raw: "x".repeat(70_000) }))).status).toBe(413);
    expect(await count("journey_events")).toBe(0);
  });

  it("stores the answers and the profile recomputed by the server engine", async () => {
    const cookie = await join();
    const answers = someAnswers();
    const res = await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers, events: [] } }));
    expect(res.status).toBe(200);
    const s = (await pg.query<{ answers: unknown; profile: unknown; pathways: unknown; answered_count: number }>("select * from sessions where is_current")).rows[0];
    const expected = analyze({ answers, checkIns: [] }, CONTENT);
    expect(s.answers).toEqual(answers);
    expect(s.profile).toEqual(JSON.parse(JSON.stringify(expected.profile)));
    expect(s.pathways).toEqual(JSON.parse(JSON.stringify(expected.pathways)));
    expect(s.answered_count).toBe(expected.profile.answeredCount);
  });

  it("logs hunches, swaps, the real-world check, experiments and check-ins; 'Start over' opens a new session", async () => {
    const cookie = await join();
    const events = [
      { type: "answer", questionId: "energyCare", answer: { kind: "energy", value: 5 } },
      { type: "swap", questionId: "flowMoments", in: "writing", out: "fixingTech" },
      { type: "hypothesis", checkpoint: "flow", hypothesisId: "passion:passion.healthWellbeing", reaction: "spotOn" },
      { type: "beat", status: "later" },
      { type: "finish" },
      { type: "finishCta", experimentId: "careVolunteer", clusterId: "healthCare" },
      { type: "checkIn", experimentId: "careVolunteer", energy: 5, ease: 4, wantMore: 5 },
    ].map((e) => ({ ...e, at: at() }));
    expect((await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: { energyCare: { kind: "energy", value: 5 } }, events } }))).status).toBe(200);
    expect(await count("journey_events")).toBe(7);
    const first = (await pg.query<{ id: string; completed_at: string | null }>("select id, completed_at from sessions")).rows[0];
    expect(first.completed_at).not.toBeNull();
    const x = (await pg.query<{ status: string; completed_at: string | null }>("select status, completed_at from experiments")).rows;
    expect(x).toHaveLength(1);
    expect(x[0].status).toBe("completed");

    await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: {}, events: [{ type: "restart", at: at() }] } }));
    const sessions = (await pg.query<{ id: string; is_current: boolean }>("select id, is_current from sessions order by created_at")).rows;
    expect(sessions.map((s) => s.is_current)).toEqual([false, true]);
    const restart = (await pg.query<{ session_id: string }>("select session_id from journey_events where type='restart'")).rows[0];
    expect(restart.session_id).toBe(sessions[1].id);
  });
});

describe("contact details (after Discover)", () => {
  const send = (cookie: string, body: Record<string, unknown>) => contactRoute.POST(req("/api/pilot/contact", { cookie, body }));

  it("needs a first name and WhatsApp or email, and validates both", async () => {
    const cookie = await join();
    const r1 = await send(cookie, { firstName: "Dana", age: 20 });
    expect(r1.status).toBe(400);
    expect((await r1.json()).errors).toEqual(["reach"]);
    expect((await (await send(cookie, { firstName: "  ", phone: "050-1234567", age: 20 })).json()).errors).toEqual(["firstName"]);
    expect((await (await send(cookie, { firstName: "Dana", phone: "call me", age: 20 })).json()).errors).toEqual(["phone"]);
    expect((await (await send(cookie, { firstName: "Dana", email: "dana@", age: 20 })).json()).errors).toEqual(["email"]);
    expect((await send(cookie, { firstName: "Dana", email: "a@b.co", age: 20, notes: "x" })).status).toBe(400);
  });

  it("saves normalized details", async () => {
    const cookie = await join();
    expect((await send(cookie, { firstName: " דנה ", phone: "050-123 4567", age: 21 })).status).toBe(200);
    const p = (await pg.query<Record<string, unknown>>("select first_name, phone, email, age, contact_at from participants")).rows[0];
    expect(p).toMatchObject({ first_name: "דנה", phone: "0501234567", email: null, age: 21 });
    expect(p.contact_at).not.toBeNull();
    expect(await (await statusRoute.GET(req("/api/pilot", { method: "GET", cookie }))).json()).toMatchObject({ contact: true });
  });

  it("under 18: deletes everything stored for them and clears the cookie", async () => {
    const cookie = await join();
    await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: someAnswers(), events: [{ type: "beat", status: "done", at: at() }] } }));
    const res = await send(cookie, { firstName: "Noa", email: "noa@example.com", age: 17 });
    expect(await res.json()).toEqual({ status: "underage" });
    expect(res.headers.get("set-cookie")).toMatch(/ec_pilot=;.*Max-Age=0/i);
    for (const t of ["participants", "sessions", "journey_events"]) expect(await count(t)).toBe(0);
    expect((await pg.query<{ reason: string }>("select reason from deletions")).rows).toEqual([{ reason: "underage" }]);
  });
});

describe("Delete my data", () => {
  it("removes the participant and everything linked, logs only that it happened, and clears the cookie", async () => {
    const cookie = await join();
    const other = await join("198.51.100.1");
    for (const c of [cookie, other])
      await syncRoute.POST(req("/api/pilot/sync", { cookie: c, body: { answers: someAnswers(), events: [{ type: "finishCta", experimentId: "careVolunteer", clusterId: "healthCare", at: at() }] } }));
    await contactRoute.POST(req("/api/pilot/contact", { cookie, body: { firstName: "Dana", email: "dana@example.com", age: 22 } }));

    const res = await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie }));
    expect(await res.json()).toEqual({ status: "ok", deleted: true });
    expect(res.headers.get("set-cookie")).toMatch(/ec_pilot=;.*Max-Age=0/i);
    expect(await count("participants")).toBe(1); // the other participant stays
    const dump = JSON.stringify(await store.exportData());
    expect(dump).not.toContain("dana@example.com");
    expect(await count("sessions")).toBe(1);
    expect(await count("experiments")).toBe(1);
    const del = (await pg.query<Record<string, unknown>>("select * from deletions")).rows;
    expect(del).toHaveLength(1);
    expect(Object.keys(del[0]).sort()).toEqual(["deleted_at", "id", "reason"]);
    expect((await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: {}, events: [] } }))).status).toBe(401);
  });

  it("labels the deletion 'underage' when it comes from the age step", async () => {
    const cookie = await join();
    await meRoute.DELETE(req("/api/pilot/me?reason=underage", { method: "DELETE", cookie }));
    expect((await pg.query<{ reason: string }>("select reason from deletions")).rows).toEqual([{ reason: "underage" }]);
    expect(await count("participants")).toBe(0);
  });

  it("is refused from other websites", async () => {
    const cookie = await join();
    expect((await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie, origin: "https://evil.example" }))).status).toBe(403);
    expect(await count("participants")).toBe(1);
  });
});

describe("retention", () => {
  it("deletes participants older than 12 months, and the job needs the cron secret", async () => {
    await store.createParticipant({ tokenHash: "old", locale: "en", consentVersion: CONSENT_VERSION, now: new Date(Date.now() - 400 * 24 * 3600_000) });
    await join();
    expect((await retentionRoute.GET(new Request(ORIGIN + "/api/cron/retention"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "a-long-cron-secret-value");
    expect((await retentionRoute.GET(new Request(ORIGIN + "/api/cron/retention", { headers: { authorization: "Bearer wrong-secret-value-xx" } }))).status).toBe(401);
    const res = await retentionRoute.GET(new Request(ORIGIN + "/api/cron/retention", { headers: { authorization: "Bearer a-long-cron-secret-value" } }));
    expect(await res.json()).toEqual({ ok: true, deleted: 1, feedbackDeleted: 0 });
    expect(await count("participants")).toBe(1);
    expect((await pg.query<{ reason: string }>("select reason from deletions")).rows).toEqual([{ reason: "retention" }]);
  });
});

describe("admin: sign-in and export", () => {
  const PASSWORD = "correct horse battery staple";
  const enableAdmin = () => {
    vi.stubEnv("ADMIN_PASSWORD", PASSWORD);
    vi.stubEnv("ADMIN_SESSION_SECRET", "x".repeat(40));
  };
  const login = (password: string, ip = "203.0.113.50") => loginRoute.POST(req("/api/admin/login", { body: { password }, ip }));
  const exportAs = (cookie: string | undefined, format: string) => exportRoute.GET(new Request(`${ORIGIN}/api/admin/export?format=${format}`, { headers: cookie ? { cookie } : {} }));

  it("is off until a strong password and session secret are configured", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "short");
    vi.stubEnv("ADMIN_SESSION_SECRET", "x".repeat(40));
    expect((await login("short")).status).toBe(503);
  });

  it("rejects wrong passwords and rate-limits guessing", async () => {
    enableAdmin();
    for (let i = 0; i < 5; i++) expect((await login("guess" + i)).status).toBe(401);
    expect((await login(PASSWORD)).status).toBe(429);
  });

  it("export needs a valid, unexpired admin session", async () => {
    enableAdmin();
    expect((await exportAs(undefined, "csv")).status).toBe(401);
    expect((await exportAs("ec_admin=v1.99999999999999.forged", "csv")).status).toBe(401);
    const { createAdminSession } = await import("@/services/pilot/server/auth");
    const expired = createAdminSession(process.env, Date.now() - 9 * 3600_000);
    expect((await exportAs(`ec_admin=${expired}`, "json")).status).toBe(401);
  });

  it("exports one CSV row per session (formula-safe) and full JSON without token hashes", async () => {
    enableAdmin();
    const cookie = await join();
    await syncRoute.POST(
      req("/api/pilot/sync", {
        cookie,
        body: {
          answers: someAnswers(),
          events: [
            { type: "hypothesis", checkpoint: "flow", hypothesisId: "passion:passion.healthWellbeing", reaction: "notMe", at: at() },
            { type: "swap", questionId: "flowMoments", in: "writing", out: "fixingTech", at: at() },
            { type: "beat", status: "skipped", at: at() },
          ],
        },
      }),
    );
    await contactRoute.POST(req("/api/pilot/contact", { cookie, body: { firstName: "=HYPERLINK(evil)", email: "dana@example.com", age: 23 } }));

    const res = await login(PASSWORD);
    expect(res.status).toBe(200);
    const sc = res.headers.get("set-cookie")!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=strict/i);
    const admin = cookieOf(res);

    const csvRes = await exportAs(admin, "csv");
    expect(csvRes.headers.get("content-type")).toMatch(/text\/csv/);
    const csv = await csvRes.text();
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('"first_name"');
    expect(lines[1]).toContain(`"'=HYPERLINK(evil)"`);
    expect(lines[1]).toContain("dana@example.com");
    expect(lines[1]).toContain("notMe (passion:passion.healthWellbeing)");
    expect(lines[1]).toContain('"skipped"');

    const json = await (await exportAs(admin, "json")).json();
    expect(json.participants).toHaveLength(1);
    expect(json.participants[0].tokenHash).toBeUndefined();
    expect(JSON.stringify(json)).not.toMatch(/token_?hash/i);
    expect(json.summary).toMatchObject({ participants: 1, withContact: 1, swaps: 1, reactions: { notMe: 1 }, beats: { skipped: 1 } });
  });

  it("CSV always has the header row, and the columns match the exported rows", async () => {
    enableAdmin();
    const admin = cookieOf(await login(PASSWORD));
    const empty = await (await exportAs(admin, "csv")).text();
    expect(empty.replace(/^\uFEFF/, "")).toBe(SESSION_COLUMNS.map((c) => `"${c}"`).join(",") + "\r\n");
    await join();
    expect(Object.keys(sessionRows(await store.exportData())[0])).toEqual([...SESSION_COLUMNS]);
  });

  it("CSV quoting handles quotes, commas, newlines and formula prefixes", () => {
    expect(toCsv([{ a: 'say "hi", ok\nbye', b: "+972", c: "@x", d: 5 }])).toBe('﻿"a","b","c","d"\r\n"say ""hi"", ok\nbye","\'+972","\'@x","5"\r\n');
  });
});

describe("pilot feedback", () => {
  const send = (body: Record<string, unknown>, init: { cookie?: string; ip?: string; origin?: string } = {}) =>
    feedbackRoute.POST(req("/api/pilot/feedback", { body, ...init }));
  const rows = async () => (await pg.query<Record<string, unknown>>("select * from pilot_feedback order by created_at")).rows;

  it("is refused while the pilot is off", async () => {
    setPilotStoreForTests(null);
    expect((await send({ locale: "he", clarityRating: "close" })).status).toBe(503);
  });

  it("anonymous ('Continue privately'): stored with no participant or session", async () => {
    const res = await send({ locale: "he", clarityRating: "spotOn", whatWorked: "  השאלות היו ברורות  " });
    expect(await res.json()).toEqual({ status: "ok", linked: false });
    const [f] = await rows();
    expect(f).toMatchObject({ locale: "he", clarity_rating: "spotOn", what_worked: "השאלות היו ברורות", what_missed: null, one_change: null, free_note: null, participant_id: null, session_id: null });
  });

  it("pilot participants: linked to the participant and their current session", async () => {
    const cookie = await join();
    const res = await send({ locale: "en", whatMissed: "The tradeoffs", oneChange: "Shorter chapter 3" }, { cookie });
    expect(await res.json()).toEqual({ status: "ok", linked: true });
    const [f] = await rows();
    const p = (await pg.query<{ id: string }>("select id from participants")).rows[0];
    const s = (await pg.query<{ id: string }>("select id from sessions where is_current")).rows[0];
    expect(f).toMatchObject({ participant_id: p.id, session_id: s.id, locale: "en", clarity_rating: null, what_missed: "The tradeoffs", one_change: "Shorter chapter 3" });
  });

  it("needs a rating or at least one non-empty answer", async () => {
    for (const body of [{ locale: "he" }, { locale: "he", whatWorked: "   ", whatMissed: "\n\t", oneChange: "" }, { locale: "he", clarityRating: null, freeNote: "\u202e" }]) {
      const res = await send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).errors).toEqual(["empty"]);
    }
    expect(await rows()).toEqual([]);
  });

  it("validates: rating scale, 2,000 characters per field, known fields and locales only, body size", async () => {
    const tooLong = await send({ locale: "he", whatWorked: "א".repeat(2001) });
    expect(tooLong.status).toBe(400);
    expect((await tooLong.json()).errors).toEqual(["tooLong"]);
    expect((await send({ locale: "he", whatWorked: "א".repeat(2000) })).status).toBe(200);
    for (const body of [
      { locale: "he", clarityRating: "5" },
      { locale: "fr", clarityRating: "close" },
      { locale: "he", clarityRating: "close", participantId: "00000000-0000-0000-0000-000000000000" },
      { locale: "he", clarityRating: "close", sessionId: "x" },
      { locale: "he", whatWorked: 42 },
      { clarityRating: "close" },
    ])
      expect((await send(body)).status, JSON.stringify(body)).toBe(400);
    expect((await feedbackRoute.POST(req("/api/pilot/feedback", { raw: "x".repeat(25_000) }))).status).toBe(413);
    expect(await rows()).toHaveLength(1);
  });

  it("cleans text: keeps line breaks and Hebrew, removes control and bidi-override characters", async () => {
    await send({ locale: "he", freeNote: "שורה ראשונה\r\n\r\n\r\n\r\nשורה\u0007 שנייה \u202eהפוך\u202c 👩‍💻" });
    expect((await rows())[0].free_note).toBe("שורה ראשונה\n\nשורה שנייה הפוך 👩‍💻");
  });

  it("rejects other websites and limits bursts per IP or participant", async () => {
    expect((await send({ locale: "he", clarityRating: "close" }, { origin: "https://evil.example" })).status).toBe(403);
    for (let i = 0; i < 8; i++) expect((await send({ locale: "he", clarityRating: "close" }, { ip: "192.0.2.9" })).status).toBe(200);
    expect((await send({ locale: "he", clarityRating: "close" }, { ip: "192.0.2.9" })).status).toBe(429);
    expect((await send({ locale: "he", clarityRating: "close" }, { ip: "192.0.2.10" })).status).toBe(200);
  });

  it("'Delete my data' deletes the participant's feedback; anonymous feedback stays", async () => {
    const cookie = await join();
    await send({ locale: "he", whatWorked: "MINE" }, { cookie });
    await send({ locale: "he", whatWorked: "SOMEONE ELSE" });
    await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie }));
    expect((await rows()).map((r) => r.what_worked)).toEqual(["SOMEONE ELSE"]);
  });

  it("'Start over' keeps feedback but links new feedback to the new session", async () => {
    const cookie = await join();
    await send({ locale: "he", clarityRating: "close" }, { cookie });
    await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: {}, events: [{ type: "restart", at: at() }] } }));
    await send({ locale: "he", clarityRating: "spotOn" }, { cookie });
    const fb = await rows();
    expect(fb).toHaveLength(2);
    expect(fb[0].session_id).not.toBe(fb[1].session_id);
  });

  it("retention deletes feedback older than 12 months, linked or not", async () => {
    const old = new Date(Date.now() - 400 * 24 * 3600_000);
    await send({ locale: "he", whatWorked: "old anonymous" });
    await send({ locale: "he", whatWorked: "new anonymous" });
    await pg.query("update pilot_feedback set created_at = $1 where what_worked = 'old anonymous'", [old.toISOString()]);
    expect(await store.purgeOlderThan(new Date(Date.now() - 365 * 24 * 3600_000))).toEqual({ participants: 0, feedback: 1 });
    expect((await rows()).map((r) => r.what_worked)).toEqual(["new anonymous"]);
  });

  it("the database itself refuses empty feedback, unknown ratings and oversized text", async () => {
    await expect(pg.query("insert into pilot_feedback (locale) values ('he')")).rejects.toThrow(/not_empty/);
    await expect(pg.query("insert into pilot_feedback (locale, clarity_rating) values ('he', 'great')")).rejects.toThrow(/rating/);
    await expect(pg.query("insert into pilot_feedback (locale, what_worked) values ('he', repeat('x', 2001))")).rejects.toThrow(/lengths/);
    const { rows: r } = await pg.query<{ locale: string }>("insert into pilot_feedback (clarity_rating) values ('close') returning locale");
    expect(r[0].locale).toBe("he");
  });

  it("admin export: feedback CSV (formula-safe) and feedback in JSON with the summary", async () => {
    vi.stubEnv("ADMIN_PASSWORD", "correct horse battery staple");
    vi.stubEnv("ADMIN_SESSION_SECRET", "x".repeat(40));
    const cookie = await join();
    await contactRoute.POST(req("/api/pilot/contact", { cookie, body: { firstName: "Dana", email: "dana@example.com", age: 23 } }));
    await send({ locale: "en", clarityRating: "notMe", whatMissed: '=cmd("x"), with "quotes"\nand a line' }, { cookie });
    await send({ locale: "he", clarityRating: "spotOn" });
    const admin = cookieOf(await loginRoute.POST(req("/api/admin/login", { body: { password: "correct horse battery staple" } })));
    const get = (q: string, c?: string) => exportRoute.GET(new Request(`${ORIGIN}/api/admin/export?${q}`, { headers: c ? { cookie: c } : {} }));

    expect((await get("format=csv&dataset=feedback")).status).toBe(401);
    const res = await get("format=csv&dataset=feedback", admin);
    expect(res.headers.get("content-disposition")).toMatch(/pilot-feedback-\d{4}-\d{2}-\d{2}\.csv/);
    const csv = (await res.text()).replace(/^\uFEFF/, "");
    expect(csv.startsWith(FEEDBACK_COLUMNS.map((c) => `"${c}"`).join(",") + "\r\n")).toBe(true);
    expect(csv).toContain(`"'=cmd(""x""), with ""quotes""\nand a line"`);
    expect(csv).toContain('"Dana"');
    expect(csv.trim().split("\r\n")).toHaveLength(3);

    const json = await (await get("format=json", admin)).json();
    expect(json.feedback).toHaveLength(2);
    expect(json.summary).toMatchObject({ feedback: 2, feedbackLinked: 1, feedbackRatings: { spotOn: 1, close: 0, notMe: 1 } });
    // The sessions CSV is unchanged.
    expect(((await (await get("format=csv", admin)).text()).replace(/^\uFEFF/, "")).startsWith('"participant_id"')).toBe(true);
    expect(Object.keys(feedbackRows(await store.exportData())[0])).toEqual([...FEEDBACK_COLUMNS]);
  });
});

describe("admin: saved advisor conversations, read log, and clean removal", () => {
  const DAY = 24 * 3600_000;
  const LINKED = ["participant_devices", "restore_tokens", "advisor_conversations", "advisor_messages"];
  const enableAdmin = () => {
    vi.stubEnv("ADMIN_PASSWORD", "correct horse battery staple");
    vi.stubEnv("ADMIN_SESSION_SECRET", "x".repeat(40));
  };
  const adminCookie = async () => cookieOf(await loginRoute.POST(req("/api/admin/login", { body: { password: "correct horse battery staple" } })));
  const get = (q: string, c?: string) => exportRoute.GET(new Request(`${ORIGIN}/api/admin/export?${q}`, { headers: c ? { cookie: c } : {} }));
  /** Counts rows in each linked table that belong to this participant. */
  const linkedRows = async (participantId: string) =>
    Object.fromEntries(
      await Promise.all(
        LINKED.map(async (t) => {
          const where = t === "advisor_messages" ? "conversation_id in (select id from advisor_conversations where participant_id = $1)" : "participant_id = $1";
          const { rows } = await pg.query<{ n: number }>(`select count(*)::int as n from ${t} where ${where}`, [participantId]);
          return [t, rows[0].n];
        }),
      ),
    );

  /** A participant with everything T1–T4 adds: a second device, a restore link, an archived and an open conversation. */
  async function seed(tag: string, now = new Date()) {
    const { participantId } = await store.createParticipant({ tokenHash: `${tag}-device-1`, locale: "he", consentVersion: CONSENT_VERSION, now });
    await store.addDevice(participantId, `${tag}-device-2`, now);
    await store.createRestoreToken(participantId, `${tag}-restore`, 1000 * DAY, now);
    await store.setAdvisorConsent(participantId, true, ADVISOR_CONSENT_VERSION, now);
    const first = await store.startConversation(participantId, "he", now);
    await store.appendMessages(
      participantId,
      first.id,
      [
        { role: "user", text: `${tag}: first question`, experimentId: null },
        { role: "advisor", text: "=SUM(A1) a reply", experimentId: "careVolunteer" },
      ],
      6,
      now,
    );
    const second = await store.startConversation(participantId, "he", now); // archives the first
    await store.appendMessages(participantId, second.id, [{ role: "user", text: `${tag}: another question`, experimentId: null }], 6, now);
    return participantId;
  }

  it("deleting a participant removes their devices, restore links, conversations and messages, and nobody else's", async () => {
    const gone = await seed("gone");
    const kept = await seed("kept");
    await store.logAdminRead({ action: "participant", participantId: gone, rowCount: 3 });
    expect(await linkedRows(gone)).toEqual({ participant_devices: 2, restore_tokens: 1, advisor_conversations: 2, advisor_messages: 3 });

    await store.deleteParticipant(gone, "user");
    expect(await linkedRows(gone)).toEqual({ participant_devices: 0, restore_tokens: 0, advisor_conversations: 0, advisor_messages: 0 });
    expect(await linkedRows(kept)).toEqual({ participant_devices: 2, restore_tokens: 1, advisor_conversations: 2, advisor_messages: 3 });
    for (const t of LINKED) expect(await count(t)).toBeGreaterThan(0);
    // The read log keeps only that a read happened; the link to the deleted participant is cleared.
    expect((await pg.query("select participant_id, row_count from admin_reads")).rows).toEqual([{ participant_id: null, row_count: 3 }]);
    expect(JSON.stringify(await store.exportData())).not.toContain("gone:");
  });

  it("deleting from the browser (Delete my data) removes the same rows", async () => {
    const cookie = await join();
    const { rows } = await pg.query<{ id: string }>("select id from participants");
    const id = rows[0].id;
    await store.createRestoreToken(id, "browser-restore", RESTORE_TOKEN_TTL_MS);
    await store.setAdvisorConsent(id, true, ADVISOR_CONSENT_VERSION);
    const c = await store.startConversation(id, "en");
    await store.appendMessages(id, c.id, [{ role: "user", text: "hello", experimentId: null }], 6);
    expect((await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie }))).status).toBe(200);
    for (const t of [...LINKED, "participants"]) expect(await count(t)).toBe(0);
  });

  it("the 12-month retention job removes the same rows for old participants only, and old read-log rows", async () => {
    vi.stubEnv("CRON_SECRET", "a-long-cron-secret-value");
    const old = await seed("old", new Date(Date.now() - 400 * DAY));
    const recent = await seed("recent");
    await store.logAdminRead({ action: "dashboard", rowCount: 1 });
    await pg.query("update admin_reads set at = $1", [new Date(Date.now() - 400 * DAY).toISOString()]);
    await store.logAdminRead({ action: "dashboard", rowCount: 2 });

    const res = await retentionRoute.GET(new Request(ORIGIN + "/api/cron/retention", { headers: { authorization: "Bearer a-long-cron-secret-value" } }));
    expect(await res.json()).toEqual({ ok: true, deleted: 1, feedbackDeleted: 0 });
    expect(await linkedRows(old)).toEqual({ participant_devices: 0, restore_tokens: 0, advisor_conversations: 0, advisor_messages: 0 });
    expect(await linkedRows(recent)).toEqual({ participant_devices: 2, restore_tokens: 1, advisor_conversations: 2, advisor_messages: 3 });
    expect(await count("advisor_messages")).toBe(3);
    expect((await pg.query("select row_count from admin_reads")).rows).toEqual([{ row_count: 2 }]);
  });

  it("exports saved messages as CSV (formula-safe) and JSON, without any token hashes", async () => {
    enableAdmin();
    const id = await seed("dana");
    await pg.query("update participants set first_name = '+Dana' where id = $1", [id]);
    const admin = await adminCookie();

    expect((await get("format=csv&dataset=advisor")).status).toBe(401);
    const res = await get("format=csv&dataset=advisor", admin);
    expect(res.headers.get("content-disposition")).toMatch(/pilot-advisor-\d{4}-\d{2}-\d{2}\.csv/);
    const lines = (await res.text())
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n");
    expect(lines[0]).toBe(ADVISOR_COLUMNS.map((c) => `"${c}"`).join(","));
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain('"dana: first question"');
    expect(lines[2]).toContain(`"'=SUM(A1) a reply"`);
    expect(lines[2]).toContain('"careVolunteer"');
    expect(lines[1]).toContain(`"'+Dana"`);
    expect(lines[3]).toContain('"dana: another question"');
    expect(Object.keys(advisorRows(await store.exportData())[0])).toEqual([...ADVISOR_COLUMNS]);

    const json = await (await get("format=json", admin)).json();
    expect(json.advisorConversations).toHaveLength(2);
    expect(json.advisorMessages.map((m: { text: string }) => m.text)).toEqual(["dana: first question", "=SUM(A1) a reply", "dana: another question"]);
    expect(json.summary.advisor).toEqual({ consented: 1, declined: 0, conversations: 2, openConversations: 1, participantsWithConversations: 1, messages: 3, userMessages: 2 });
    const dump = JSON.stringify(json);
    expect(dump).not.toMatch(/token_?hash/i);
    expect(dump).not.toContain("dana-device-1");
    expect(dump).not.toContain("dana-restore");

    // An empty advisor CSV still has its header row.
    await store.deleteParticipant(id, "user");
    expect((await (await get("format=csv&dataset=advisor", admin)).text()).replace(/^\uFEFF/, "")).toBe(ADVISOR_COLUMNS.map((c) => `"${c}"`).join(",") + "\r\n");
  });

  it("logs each export and participant view: what kind and how many rows, never the content", async () => {
    enableAdmin();
    const id = await seed("logged");
    const admin = await adminCookie();
    await get("format=csv&dataset=advisor", admin);
    await get("format=csv", admin);
    await get("format=json", admin);
    const detail = await store.participantDetail(id);
    await store.logAdminRead({ action: "participant", participantId: id, rowCount: 3 });

    const log = (await pg.query<Record<string, unknown>>("select * from admin_reads order by id")).rows;
    expect(log.map(({ action, detail, row_count }) => ({ action, detail, row_count }))).toEqual([
      { action: "export", detail: "csv:advisor", row_count: 3 },
      { action: "export", detail: "csv:sessions", row_count: 1 },
      { action: "export", detail: "json:all", row_count: 1 },
      { action: "participant", detail: null, row_count: 3 },
    ]);
    expect(Object.keys(log[0]).sort()).toEqual(["action", "at", "detail", "id", "participant_id", "row_count"]);
    expect(JSON.stringify(log)).not.toContain("question");
    // The database itself refuses free text in the log.
    await expect(pg.query("insert into admin_reads (action, detail) values ('export', 'logged: first question')")).rejects.toThrow(/detail/);
    await expect(pg.query("insert into admin_reads (action) values ('read everything')")).rejects.toThrow(/action/);
    expect((await pg.query("select relrowsecurity from pg_class where relname = 'admin_reads'")).rows).toEqual([{ relrowsecurity: true }]);

    // The participant page's data: messages in order, device and link counts, and no hashes.
    expect(detail!.conversations.map((c) => c.messages.map((m) => m.text))).toEqual([["logged: another question"], ["logged: first question", "=SUM(A1) a reply"]]);
    expect(detail!.devices.count).toBe(2);
    expect(detail!.restoreLinks).toEqual({ count: 1, used: 0 });
    expect(JSON.stringify(detail)).not.toMatch(/tokenHash|logged-device|logged-restore/);
    expect(await store.participantDetail("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("dashboard counts come from the same summary as the export", async () => {
    await seed("a");
    const declined = await seed("b");
    await store.setAdvisorConsent(declined, false, ADVISOR_CONSENT_VERSION);
    expect(summary(await store.exportData(), 0).advisor).toMatchObject({ consented: 1, declined: 1, conversations: 4, openConversations: 2, messages: 6 });
  });
});

describe("secrets stay on the server", () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  const src = walk(path.join(__dirname, "..", "src")).filter((f) => /\.(ts|tsx)$/.test(f));

  it("database, admin and cron secrets are never exposed through NEXT_PUBLIC_ variables", () => {
    for (const f of src) expect(fs.readFileSync(f, "utf8"), f).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(DATABASE|SUPABASE|ADMIN|SECRET|CRON|PASSWORD)/);
  });

  it("every pilot server module is marked server-only, and no client component imports them or the DB driver", () => {
    for (const f of src.filter((f) => f.includes(`${path.sep}pilot${path.sep}server${path.sep}`) && !f.endsWith("schema.ts")))
      expect(fs.readFileSync(f, "utf8"), f).toMatch(/^import "server-only";/m);
    for (const f of src) {
      const text = fs.readFileSync(f, "utf8");
      if (!text.startsWith('"use client"')) continue;
      expect(text, f).not.toMatch(/pilot\/server|from "postgres"|drizzle-orm/);
    }
  });
});

describe("advisor chat consent (asked once, in the chat)", () => {
  const consentReq = (init: { method?: string; body?: unknown; cookie?: string; origin?: string | null } = {}) => req("/api/pilot/advisor/consent", init);
  const read = async (cookie: string) => (await (await advisorConsentRoute.GET(consentReq({ method: "GET", cookie }))).json()) as { consent: string; version: string };
  const answer = (cookie: string, body: unknown, origin?: string) => advisorConsentRoute.POST(consentReq({ cookie, body, origin }));
  const row = async () => (await pg.query<Record<string, unknown>>(`SELECT advisor_consent_version, advisor_consent_at, advisor_consent_declined_at FROM participants`)).rows[0];

  it("needs the participant cookie, and the pilot to be on", async () => {
    expect((await advisorConsentRoute.GET(consentReq({ method: "GET" }))).status).toBe(401);
    expect((await answer("ec_pilot=not-a-real-token-at-all-123", { accept: true, version: ADVISOR_CONSENT_VERSION })).status).toBe(401);
    setPilotStoreForTests(null);
    expect((await advisorConsentRoute.GET(consentReq({ method: "GET" }))).status).toBe(503);
  });

  it("starts pending for every participant, including those who joined before chats could be saved", async () => {
    const cookie = await join();
    expect(await read(cookie)).toEqual({ status: "ok", consent: "pending", version: ADVISOR_CONSENT_VERSION });
  });

  it("a yes is stored with its wording version and time", async () => {
    const cookie = await join();
    const res = await answer(cookie, { accept: true, version: ADVISOR_CONSENT_VERSION });
    expect(res.status).toBe(200);
    expect((await read(cookie)).consent).toBe("accepted");
    const r = await row();
    expect(r.advisor_consent_version).toBe(ADVISOR_CONSENT_VERSION);
    expect(r.advisor_consent_at).toBeTruthy();
    expect(r.advisor_consent_declined_at).toBeNull();
  });

  it("a no is stored too, so the question is not asked again; a later yes replaces it", async () => {
    const cookie = await join();
    await answer(cookie, { accept: false, version: ADVISOR_CONSENT_VERSION });
    expect((await read(cookie)).consent).toBe("declined");
    expect((await row()).advisor_consent_version).toBeNull();
    await answer(cookie, { accept: true, version: ADVISOR_CONSENT_VERSION });
    expect((await read(cookie)).consent).toBe("accepted");
    expect((await row()).advisor_consent_declined_at).toBeNull();
  });

  it("a yes to an older wording is asked again", async () => {
    const cookie = await join();
    await pg.query(`UPDATE participants SET advisor_consent_version = 'older', advisor_consent_at = now()`);
    expect((await read(cookie)).consent).toBe("pending");
  });

  it("accepts only the current version, a boolean and nothing else; refuses other websites", async () => {
    const cookie = await join();
    for (const body of [{ accept: true }, { accept: true, version: "older" }, { accept: "yes", version: ADVISOR_CONSENT_VERSION }, { accept: true, version: ADVISOR_CONSENT_VERSION, note: "x" }]) {
      expect((await answer(cookie, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await answer(cookie, { accept: true, version: ADVISOR_CONSENT_VERSION }, "https://evil.test")).status).toBe(403);
    expect((await read(cookie)).consent).toBe("pending");
  });
});

describe("saved advisor conversations (only with a yes to saving)", () => {
  const consent = (cookie: string, accept = true) =>
    advisorConsentRoute.POST(req("/api/pilot/advisor/consent", { cookie, body: { accept, version: ADVISOR_CONSENT_VERSION } }));
  const getOpen = async (cookie?: string) => conversationsRoute.GET(req("/api/pilot/advisor/conversations", { method: "GET", cookie }));
  const startNew = (cookie?: string, origin?: string) => conversationsRoute.POST(req("/api/pilot/advisor/conversations", { cookie, body: { locale: "he" }, origin }));
  const save = (id: string, messages: unknown[], cookie?: string, origin?: string) =>
    messagesRoute.POST(req(`/api/pilot/advisor/conversations/${id}/messages`, { cookie, body: { messages }, origin }), { params: Promise.resolve({ id }) });
  const exchange = (n: number) => [
    { role: "user", text: `question ${n}` },
    { role: "advisor", text: `answer ${n}` },
  ];
  async function consenting() {
    const cookie = await join();
    await consent(cookie);
    return cookie;
  }
  const newConversation = async (cookie: string) => ((await (await startNew(cookie)).json()) as { id: string }).id;

  it("without a yes to the current wording, nothing is read or written", async () => {
    expect((await getOpen()).status).toBe(401);
    const pending = await join();
    expect((await getOpen(pending)).status).toBe(403);
    expect(await (await startNew(pending)).json()).toMatchObject({ reason: "noConsent" });
    const declined = await join("203.0.113.8");
    await consent(declined, false);
    expect((await startNew(declined)).status).toBe(403);

    // A yes to an older wording no longer counts.
    const older = await consenting();
    const id = await newConversation(older);
    await pg.query(`UPDATE participants SET advisor_consent_version = 'older'`);
    expect((await save(id, exchange(1), older)).status).toBe(403);
    expect((await getOpen(older)).status).toBe(403);
    expect(await count("advisor_messages")).toBe(0);
  });

  it("saves messages after the same PII filter as the chat: emails, phones and the first name are replaced", async () => {
    const cookie = await consenting();
    await contactRoute.POST(req("/api/pilot/contact", { cookie, body: { firstName: "Dana", email: "dana@example.com", age: 24 } }));
    expect(await (await getOpen(cookie)).json()).toEqual({ status: "ok", conversation: null });
    const id = await newConversation(cookie);
    const res = await save(
      id,
      [
        { role: "user", text: "אני דנה? I'm Dana, dana@example.com or +972 50-123-4567\u202e" },
        { role: "advisor", text: "**Try** this, Dana", experimentId: "tinyApp" },
      ],
      cookie,
    );
    expect(await res.json()).toEqual({ status: "ok", userTurns: 1 });
    const rows = (await pg.query<{ role: string; text: string; suggested_experiment_id: string | null }>(`SELECT role, text, suggested_experiment_id FROM advisor_messages ORDER BY id`)).rows;
    expect(rows[0].text).toBe("אני דנה? I'm [name], [email] or [phone]");
    expect(rows[0].suggested_experiment_id).toBeNull();
    expect(rows[1]).toEqual({ role: "advisor", text: "Try this, [name]", suggested_experiment_id: "tinyApp" });
    for (const r of rows) expect(r.text).not.toMatch(/dana@|123-4567|Dana/);

    const open = (await (await getOpen(cookie)).json()) as { conversation: { id: string; userTurns: number; messages: unknown[] } };
    expect(open.conversation).toEqual({
      id,
      userTurns: 1,
      messages: [
        { role: "user", text: "אני דנה? I'm [name], [email] or [phone]", experimentId: null },
        { role: "advisor", text: "Try this, [name]", experimentId: "tinyApp" },
      ],
    });
  });

  it("enforces the 6-message cap per conversation; a new conversation starts the count again and keeps the old one archived", async () => {
    const cookie = await consenting();
    const first = await newConversation(cookie);
    for (let n = 1; n <= 6; n++) expect((await save(first, exchange(n), cookie)).status, `turn ${n}`).toBe(200);
    const over = await save(first, exchange(7), cookie);
    expect(over.status).toBe(409);
    expect(await over.json()).toMatchObject({ reason: "turnLimit" });
    expect(await count("advisor_messages")).toBe(12);

    const second = await newConversation(cookie);
    expect(second).not.toBe(first);
    expect((await save(first, exchange(8), cookie)).status).toBe(404); // archived: no more messages
    expect(await (await save(second, exchange(1), cookie)).json()).toEqual({ status: "ok", userTurns: 1 });
    const convs = (await pg.query<{ id: string; archived: boolean; user_turns: number }>(`SELECT id, archived_at IS NOT NULL AS archived, user_turns FROM advisor_conversations ORDER BY created_at`)).rows;
    expect(convs).toEqual([
      { id: first, archived: true, user_turns: 6 },
      { id: second, archived: false, user_turns: 1 },
    ]);
    expect(await count("advisor_messages")).toBe(14);
  });

  it("a batch that would pass the cap is refused whole", async () => {
    const cookie = await consenting();
    const id = await newConversation(cookie);
    expect((await save(id, [1, 2, 3, 4, 5].flatMap(exchange), cookie)).status).toBe(200);
    expect((await save(id, [6, 7].flatMap(exchange), cookie)).status).toBe(409);
    expect(await count("advisor_messages")).toBe(10);
  });

  it("only the participant's own open conversation can be written to", async () => {
    const mine = await consenting();
    const theirs = await join("203.0.113.9");
    await consent(theirs);
    const theirId = await newConversation(theirs);
    expect((await save(theirId, exchange(1), mine)).status).toBe(404);
    expect((await save("not-a-uuid", exchange(1), mine)).status).toBe(404);
    expect((await save("00000000-0000-4000-8000-000000000000", exchange(1), mine)).status).toBe(404);
    expect(await count("advisor_messages")).toBe(0);
  });

  it("validates messages and refuses other websites", async () => {
    const cookie = await consenting();
    const id = await newConversation(cookie);
    const bad = [
      [],
      [{ role: "system", text: "x" }],
      [{ role: "user", text: "   " }],
      [{ role: "user", text: "x".repeat(501) }],
      [{ role: "user", text: "hi", experimentId: "tinyApp" }],
      [{ role: "advisor", text: "hi", experimentId: "notAnExperiment" }],
      [{ role: "user", text: "hi", name: "Dana" }],
      Array.from({ length: 13 }, () => ({ role: "advisor", text: "x" })),
    ];
    for (const messages of bad) expect((await save(id, messages, cookie)).status, JSON.stringify(messages).slice(0, 60)).toBe(400);
    expect((await save(id, exchange(1), cookie, "https://evil.test")).status).toBe(403);
    expect((await startNew(cookie, "https://evil.test")).status).toBe(403);
    expect(await count("advisor_messages")).toBe(0);
  });

  it("'Delete my data' deletes saved conversations too", async () => {
    const cookie = await consenting();
    const id = await newConversation(cookie);
    await save(id, exchange(1), cookie);
    await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie }));
    expect(await count("advisor_conversations")).toBe(0);
    expect(await count("advisor_messages")).toBe(0);
  });
});

describe("magic-link restore", () => {
  type Mail = { to: string; locale: string; link: string };
  let mails: Mail[];
  beforeEach(() => {
    mails = [];
    setRestoreMailerForTests(async (m) => void mails.push(m));
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Element Compass <hello@app.test>");
    vi.stubEnv("APP_URL", "https://app.test/");
  });
  afterEach(() => setRestoreMailerForTests(undefined));

  const ask = (email: string, init: { ip?: string; origin?: string; locale?: string; extra?: Record<string, unknown> } = {}) =>
    restoreRequestRoute.POST(req("/api/pilot/restore/request", { body: { email, locale: init.locale ?? "he", ...init.extra }, ip: init.ip, origin: init.origin }));
  const verify = (t: unknown, init: { ip?: string; origin?: string } = {}) => restoreVerifyRoute.POST(req("/api/pilot/restore/verify", { body: { t }, ip: init.ip, origin: init.origin }));
  const tokenOf = (m: Mail) => new URL(m.link).hash.replace("#t=", "");
  async function participantWithEmail(email = "dana@example.com", ip = "203.0.113.20") {
    const cookie = await join(ip);
    await contactRoute.POST(req("/api/pilot/contact", { cookie, body: { firstName: "Dana", email, age: 24 } }));
    return cookie;
  }

  it("is off without email sending and a public APP_URL", async () => {
    vi.stubEnv("APP_URL", "");
    expect((await ask("dana@example.com")).status).toBe(503);
    vi.stubEnv("APP_URL", "https://app.test");
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await ask("dana@example.com")).status).toBe(503);
  });

  it("answers the same whether or not the address is in the pilot; only a known one gets a link", async () => {
    await participantWithEmail();
    const known = await ask("  Dana@Example.com ");
    const unknown = await ask("nobody@example.com", { ip: "203.0.113.21" });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(await known.json()).toEqual(await unknown.json());
    expect(known.headers.get("set-cookie")).toBeNull();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "dana@example.com", locale: "he" });
    expect(mails[0].link).toMatch(/^https:\/\/app\.test\/he\/restore#t=[A-Za-z0-9_-]{43}$/);
    expect(await count("restore_tokens")).toBe(1);
  });

  it("stores only the token's hash, valid for 15 minutes", async () => {
    await participantWithEmail();
    await ask("dana@example.com", { locale: "en" });
    const token = tokenOf(mails[0]);
    expect(mails[0].link.startsWith("https://app.test/en/restore#t=")).toBe(true);
    const rows = (await pg.query<{ token_hash: string; ttl: number }>(`SELECT token_hash, extract(epoch from expires_at - created_at)::int AS ttl FROM restore_tokens`)).rows;
    expect(rows).toEqual([{ token_hash: hashToken(token), ttl: RESTORE_TOKEN_TTL_MS / 1000 }]);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("validates the request and refuses other websites", async () => {
    expect((await ask("not-an-email")).status).toBe(400);
    expect((await ask("dana@example.com", { extra: { name: "Dana" } })).status).toBe(400);
    expect((await ask("dana@example.com", { locale: "fr" })).status).toBe(400);
    expect((await ask("dana@example.com", { origin: "https://evil.test" })).status).toBe(403);
  });

  it("limits requests per address (whatever the IP) and per IP (whatever the address)", async () => {
    for (let i = 0; i < 3; i++) expect((await ask("someone@example.com", { ip: `198.51.100.${i}` })).status).toBe(200);
    expect((await ask("someone@example.com", { ip: "198.51.100.99" })).status).toBe(429);
    for (let i = 0; i < 10; i++) expect((await ask(`person${i}@example.com`, { ip: "192.0.2.50" })).status).toBe(200);
    expect((await ask("another@example.com", { ip: "192.0.2.50" })).status).toBe(429);
  });

  it("happy path: confirming signs this device in as another device of the same participant, and returns their data", async () => {
    const original = await participantWithEmail();
    const events = [
      { type: "hypothesis", checkpoint: "flow", hypothesisId: "passion:passion.healthWellbeing", reaction: "spotOn" },
      { type: "beat", status: "done" },
      { type: "finishCta", experimentId: "careVolunteer", clusterId: "healthCare" },
      { type: "checkIn", experimentId: "careVolunteer", energy: 5, ease: 4, wantMore: 3 },
    ].map((e) => ({ ...e, at: at() }));
    const answers = someAnswers();
    await syncRoute.POST(req("/api/pilot/sync", { cookie: original, body: { answers, events, regionId: "il" } }));
    await ask("dana@example.com");

    const res = await verify(tokenOf(mails[0]), { ip: "203.0.113.30" });
    expect(res.status).toBe(200);
    const fresh = cookieOf(res);
    expect(fresh).toMatch(/^ec_pilot=/);
    expect(fresh).not.toBe(original);
    expect(await count("participant_devices")).toBe(2);
    expect(await count("participants")).toBe(1);

    // Both devices are signed in as the same participant.
    for (const cookie of [original, fresh]) expect(await (await statusRoute.GET(req("/api/pilot", { method: "GET", cookie }))).json()).toMatchObject({ joined: true, contact: true });

    const snap = (await (await syncRoute.GET(req("/api/pilot/sync", { method: "GET", cookie: fresh }))).json()) as { snapshot: Record<string, unknown> };
    expect(snap.snapshot).toMatchObject({
      answers,
      regionId: "il",
      experiments: [{ experimentId: "careVolunteer", clusterId: "healthCare", status: "completed" }],
      checkIns: [{ experimentId: "careVolunteer", energy: 5, ease: 4, wantMore: 3 }],
      hypotheses: [{ checkpoint: "flow", id: "passion:passion.healthWellbeing", reaction: "spotOn" }],
      beat: "done",
      contact: true,
    });
    expect(JSON.stringify(snap)).not.toMatch(/Dana|example\.com|note/);
  });

  it("a link works only once", async () => {
    await participantWithEmail();
    await ask("dana@example.com");
    const token = tokenOf(mails[0]);
    expect((await verify(token)).status).toBe(200);
    const again = await verify(token, { ip: "203.0.113.31" });
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ reason: "invalidLink" });
    expect(again.headers.get("set-cookie")).toBeNull();
    expect(await count("participant_devices")).toBe(2);
  });

  it("an expired link is refused, with the same answer as an unknown one", async () => {
    await participantWithEmail();
    await ask("dana@example.com");
    await pg.query(`UPDATE restore_tokens SET created_at = now() - interval '20 minutes', expires_at = now() - interval '5 minutes'`);
    const expired = await verify(tokenOf(mails[0]));
    const unknown = await verify("x".repeat(43), { ip: "203.0.113.32" });
    expect(expired.status).toBe(400);
    expect(await expired.json()).toEqual(await unknown.json());
    expect(await count("participant_devices")).toBe(1);
  });

  it("refuses malformed tokens and other websites, and limits confirmations per IP", async () => {
    expect((await verify("short")).status).toBe(400);
    expect((await verify(42)).status).toBe(400);
    expect((await verify("y".repeat(43), { origin: "https://evil.test" })).status).toBe(403);
    for (let i = 0; i < 20; i++) await verify("z".repeat(43), { ip: "192.0.2.77" });
    expect((await verify("z".repeat(43), { ip: "192.0.2.77" })).status).toBe(429);
  });

  it("the snapshot is only the participant's own, needs the cookie, and holds only the current session", async () => {
    expect((await syncRoute.GET(req("/api/pilot/sync", { method: "GET" }))).status).toBe(401);
    const cookie = await join();
    await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: someAnswers(), events: [{ type: "finishCta", experimentId: "tinyApp", clusterId: "softwareDigital", at: at() }] } }));
    await syncRoute.POST(req("/api/pilot/sync", { cookie, body: { answers: {}, events: [{ type: "restart", at: at() }] } }));
    const snap = (await (await syncRoute.GET(req("/api/pilot/sync", { method: "GET", cookie }))).json()) as { snapshot: { answers: object; experiments: unknown[] } };
    expect(snap.snapshot.answers).toEqual({});
    expect(snap.snapshot.experiments).toEqual([]);
  });

  it("deleting the participant deletes their links and devices", async () => {
    const cookie = await participantWithEmail();
    await ask("dana@example.com");
    await meRoute.DELETE(req("/api/pilot/me", { method: "DELETE", cookie }));
    expect(await count("restore_tokens")).toBe(0);
    expect(await count("participant_devices")).toBe(0);
    expect((await verify(tokenOf(mails[0]))).status).toBe(400);
  });

  it("the email: one link, its expiry and 'ignore if it wasn't you', in the person's language, HTML-escaped", async () => {
    const he = await buildRestoreEmail("he", "https://app.test/he/restore#t=abc");
    expect(he.html).toContain('dir="rtl"');
    expect(he.html).toContain('href="https://app.test/he/restore#t=abc"');
    expect(he.text).toContain("15 דקות");
    const en = await buildRestoreEmail("en", 'https://app.test/en/restore#t="><script>');
    expect(en.html).not.toContain("<script>");
    expect(en.subject).toBe("Your link back to Element Compass");
  });
});
