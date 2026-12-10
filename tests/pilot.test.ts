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
import { CONSENT_VERSION } from "@/services/pilot/constants";
import { SESSION_COLUMNS, sessionRows, toCsv } from "@/services/pilot/server/export";
import * as statusRoute from "@/app/api/pilot/route";
import * as joinRoute from "@/app/api/pilot/join/route";
import * as syncRoute from "@/app/api/pilot/sync/route";
import * as contactRoute from "@/app/api/pilot/contact/route";
import * as meRoute from "@/app/api/pilot/me/route";
import * as loginRoute from "@/app/api/admin/login/route";
import * as exportRoute from "@/app/api/admin/export/route";
import * as retentionRoute from "@/app/api/cron/retention/route";

// ---------------------------------------------------------------------------
// A real Postgres (PGlite, in memory) with the real migrations, so SQL, constraints and cascades are tested.
// ---------------------------------------------------------------------------

let pg: PGlite;
let store: PilotStore;
const TABLES = ["participants", "sessions", "journey_events", "experiments", "deletions"];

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
    expect(await res.json()).toEqual({ ok: true, deleted: 1 });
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
