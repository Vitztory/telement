import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { pilotSchema } from "@/services/pilot/server/db/schema";
import { PilotStore, type PilotDb } from "@/services/pilot/server/store";
import { hashToken } from "@/services/pilot/server/auth";

// Migration 0003 on a database that already holds a participant from before it (PGlite, in memory).

const DIR = path.join(__dirname, "..", "drizzle");
const MIGRATIONS = fs.readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const NEW_TABLES = ["participant_devices", "restore_tokens", "advisor_conversations", "advisor_messages"];

let pg: PGlite;
let store: PilotStore;
const LEGACY_TOKEN = "legacy-cookie-token";
let legacyId: string;

async function apply(file: string) {
  for (const stmt of fs.readFileSync(path.join(DIR, file), "utf8").split("--> statement-breakpoint")) if (stmt.trim()) await pg.exec(stmt);
}
const rows = async <T,>(q: string, params: unknown[] = []) => (await pg.query<T>(q, params)).rows;

beforeAll(async () => {
  pg = new PGlite();
  expect(MIGRATIONS).toContain("0003_advisor_persistence.sql");
  for (const f of MIGRATIONS.filter((f) => f < "0003")) await apply(f);
  // A participant who joined before 0003, written the old way.
  const [p] = await rows<{ id: string }>(
    `INSERT INTO participants (locale, adult_confirmed, consent_version, consent_at, token_hash, created_at, last_seen_at)
     VALUES ('he', true, '2026-12-20', now(), $1, now() - interval '30 days', now() - interval '2 days') RETURNING id`,
    [hashToken(LEGACY_TOKEN)],
  );
  legacyId = p.id;
  for (const f of MIGRATIONS.filter((f) => f >= "0003")) await apply(f);
  store = new PilotStore(drizzle(pg, { schema: pilotSchema }) as unknown as PilotDb);
});
afterAll(async () => {
  await pg.close();
});

describe("migration 0003: advisor persistence", () => {
  it("copies each existing cookie token hash into participant_devices, keeping its dates", async () => {
    const devices = await rows<{ participant_id: string; token_hash: string; same_created: boolean; same_seen: boolean }>(
      `SELECT d.participant_id, d.token_hash, d.created_at = p.created_at AS same_created, d.last_seen_at = p.last_seen_at AS same_seen
       FROM participant_devices d JOIN participants p ON p.id = d.participant_id`,
    );
    expect(devices).toEqual([{ participant_id: legacyId, token_hash: hashToken(LEGACY_TOKEN), same_created: true, same_seen: true }]);
  });

  it("the copy is safe to run twice", async () => {
    await pg.exec(`INSERT INTO participant_devices (participant_id, token_hash, created_at, last_seen_at)
      SELECT id, token_hash, created_at, last_seen_at FROM participants ON CONFLICT (token_hash) DO NOTHING`);
    expect((await rows<{ n: number }>(`SELECT count(*)::int AS n FROM participant_devices`))[0].n).toBe(1);
  });

  it("an existing participant is still recognized by their old cookie", async () => {
    expect((await store.participantByTokenHash(hashToken(LEGACY_TOKEN)))?.id).toBe(legacyId);
    expect(await store.participantByTokenHash(hashToken("someone-else"))).toBeNull();
  });

  it("joining now also records the device, so the new lookup finds them", async () => {
    const { participantId } = await store.createParticipant({ tokenHash: hashToken("new-token"), locale: "en", consentVersion: "2026-12-20" });
    const d = await rows<{ participant_id: string }>(`SELECT participant_id FROM participant_devices WHERE token_hash = $1`, [hashToken("new-token")]);
    expect(d).toEqual([{ participant_id: participantId }]);
    expect((await store.participantByTokenHash(hashToken("new-token")))?.id).toBe(participantId);
    await store.deleteParticipant(participantId, "user");
  });

  it("turns on row-level security, with no policies, on every new table", async () => {
    const rls = await rows<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class WHERE relname = ANY($1) ORDER BY relname`,
      [NEW_TABLES],
    );
    expect(rls).toHaveLength(NEW_TABLES.length);
    for (const r of rls) expect(r.relrowsecurity, r.relname).toBe(true);
    expect(await rows(`SELECT * FROM pg_policies WHERE tablename = ANY($1)`, [NEW_TABLES])).toEqual([]);
  });

  it("allows one open conversation per participant, any number of archived ones", async () => {
    const open = `INSERT INTO advisor_conversations (participant_id, locale) VALUES ($1, 'he') RETURNING id`;
    const [c1] = await rows<{ id: string }>(open, [legacyId]);
    await expect(pg.query(open, [legacyId])).rejects.toThrow();
    await pg.query(`UPDATE advisor_conversations SET archived_at = now() WHERE id = $1`, [c1.id]);
    await rows(open, [legacyId]);
    expect((await rows<{ n: number }>(`SELECT count(*)::int AS n FROM advisor_conversations WHERE participant_id = $1`, [legacyId]))[0].n).toBe(2);
  });

  it("checks message role, length and that only advisor replies carry a suggested experiment", async () => {
    const [c] = await rows<{ id: string }>(`SELECT id FROM advisor_conversations WHERE archived_at IS NULL AND participant_id = $1`, [legacyId]);
    const insert = (role: string, text: string, exp: string | null = null) =>
      pg.query(`INSERT INTO advisor_messages (conversation_id, role, text, suggested_experiment_id) VALUES ($1, $2, $3, $4)`, [c.id, role, text, exp]);
    await insert("user", "שאלה קצרה");
    await insert("advisor", "תשובה קצרה", "tinyApp");
    await expect(insert("system", "x")).rejects.toThrow();
    await expect(insert("user", "")).rejects.toThrow();
    await expect(insert("user", "x".repeat(2001))).rejects.toThrow();
    await expect(insert("user", "x", "tinyApp")).rejects.toThrow();
  });

  it("checks restore token expiry and advisor consent fields", async () => {
    await expect(
      pg.query(`INSERT INTO restore_tokens (participant_id, token_hash, expires_at) VALUES ($1, 'h1', now() - interval '1 minute')`, [legacyId]),
    ).rejects.toThrow();
    await pg.query(`INSERT INTO restore_tokens (participant_id, token_hash, expires_at) VALUES ($1, 'h2', now() + interval '15 minutes')`, [legacyId]);
    await expect(pg.query(`UPDATE participants SET advisor_consent_at = now() WHERE id = $1`, [legacyId])).rejects.toThrow();
    await pg.query(`UPDATE participants SET advisor_consent_at = now(), advisor_consent_version = 'v1' WHERE id = $1`, [legacyId]);
  });

  it("deleting a participant (user request or the 12-month retention job) removes their devices, tokens, chats and messages", async () => {
    await store.purgeOlderThan(new Date(Date.now() - 7 * 24 * 3600_000));
    for (const t of ["participants", ...NEW_TABLES]) expect((await rows<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`))[0].n, t).toBe(0);
  });
});
