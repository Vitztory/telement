import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { analyze, USER_STATE_VERSION, type AnswerMap } from "@/domain";
import { CONTENT } from "@/content";
import type { TimedJourneyEvent } from "../events";
import type { AdvisorConsentStatus, ContactInput, FeedbackInput, RestoreSnapshot } from "../schema";
import type { SavedAdvisorMessage, SavedConversation } from "@/services/advisor/schema";
import { adminReads, advisorConversations, advisorMessages, deletions, restoreTokens, experiments, journeyEvents, participantDevices, participants, pilotFeedback, pilotSchema, sessions } from "./db/schema";

export type PilotDb = PgDatabase<PgQueryResultHKT, typeof pilotSchema>;
export type Participant = typeof participants.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Feedback = typeof pilotFeedback.$inferSelect;
export type AdminRead = { action: "dashboard" | "participant" | "export"; detail?: string; participantId?: string; rowCount: number };

/** Bump when scoring or matching rules change, so stored profiles can be told apart. */
export const METHODOLOGY_VERSION = "2026-12";

/** The profile is always recomputed here with the app's own engine; values sent by the browser are never trusted. */
function computed(answers: AnswerMap) {
  const a = analyze({ answers, checkIns: [] }, CONTENT);
  return { profile: a.profile, patterns: a.patterns, pathways: a.pathways, answeredCount: a.profile.answeredCount };
}

function withoutTokenHash(p: Participant): Omit<Participant, "tokenHash"> {
  const copy: Partial<Participant> = { ...p };
  delete copy.tokenHash;
  return copy as Omit<Participant, "tokenHash">;
}

export class PilotStore {
  constructor(private db: PilotDb) {}

  async createParticipant(input: { tokenHash: string; locale: string; regionId?: string; consentVersion: string; now?: Date }) {
    const now = input.now ?? new Date();
    return this.db.transaction(async (tx) => {
      const [p] = await tx
        .insert(participants)
        .values({ tokenHash: input.tokenHash, locale: input.locale, regionId: input.regionId ?? null, adultConfirmed: true, consentVersion: input.consentVersion, consentAt: now, createdAt: now, lastSeenAt: now })
        .returning({ id: participants.id });
      await tx.insert(participantDevices).values({ participantId: p.id, tokenHash: input.tokenHash, createdAt: now, lastSeenAt: now });
      const [s] = await tx.insert(sessions).values(this.emptySession(p.id, now)).returning({ id: sessions.id });
      return { participantId: p.id, sessionId: s.id };
    });
  }

  private emptySession(participantId: string, now: Date) {
    const c = computed({});
    return { participantId, createdAt: now, updatedAt: now, stateVersion: USER_STATE_VERSION, methodologyVersion: METHODOLOGY_VERSION, answers: {}, ...c };
  }

  /** The participant signed in on the device whose cookie token hashes to `tokenHash` (see participant_devices). */
  async participantByTokenHash(tokenHash: string): Promise<Participant | null> {
    const [row] = await this.db
      .select({ p: participants })
      .from(participantDevices)
      .innerJoin(participants, eq(participants.id, participantDevices.participantId))
      .where(eq(participantDevices.tokenHash, tokenHash))
      .limit(1);
    return row?.p ?? null;
  }

  /** Where this participant stands on saving advisor chats (see ADVISOR_CONSENT_VERSION). */
  advisorConsentStatus(p: Pick<Participant, "advisorConsentVersion" | "advisorConsentDeclinedAt">, current: string): AdvisorConsentStatus {
    if (p.advisorConsentVersion === current) return "accepted";
    if (p.advisorConsentDeclinedAt) return "declined";
    return "pending";
  }

  /** Records a yes (with its wording version) or a no. Each replaces the other, so only the latest answer stands. */
  async setAdvisorConsent(participantId: string, accept: boolean, version: string, now = new Date()) {
    await this.db
      .update(participants)
      .set(
        accept
          ? { advisorConsentVersion: version, advisorConsentAt: now, advisorConsentDeclinedAt: null }
          : { advisorConsentVersion: null, advisorConsentAt: null, advisorConsentDeclinedAt: now },
      )
      .where(eq(participants.id, participantId));
  }

  /** The participant's open (not archived) advisor conversation, with its messages in order. */
  async openConversation(participantId: string): Promise<SavedConversation | null> {
    const [c] = await this.db
      .select({ id: advisorConversations.id, userTurns: advisorConversations.userTurns })
      .from(advisorConversations)
      .where(and(eq(advisorConversations.participantId, participantId), isNull(advisorConversations.archivedAt)))
      .limit(1);
    if (!c) return null;
    const rows = await this.db
      .select({ role: advisorMessages.role, text: advisorMessages.text, experimentId: advisorMessages.suggestedExperimentId })
      .from(advisorMessages)
      .where(eq(advisorMessages.conversationId, c.id))
      .orderBy(asc(advisorMessages.id));
    return { id: c.id, userTurns: c.userTurns, messages: rows as SavedAdvisorMessage[] };
  }

  /** "Start a new chat": archives the open conversation (kept, with its messages) and opens an empty one. */
  async startConversation(participantId: string, locale: string, now = new Date()): Promise<{ id: string }> {
    return this.db.transaction(async (tx) => {
      await tx
        .update(advisorConversations)
        .set({ archivedAt: now, updatedAt: now })
        .where(and(eq(advisorConversations.participantId, participantId), isNull(advisorConversations.archivedAt)));
      const [c] = await tx.insert(advisorConversations).values({ participantId, locale, createdAt: now, updatedAt: now }).returning({ id: advisorConversations.id });
      return { id: c.id };
    });
  }

  /**
   * Appends messages to the participant's open conversation. The conversation row is locked, so two
   * tabs can't both slip past the cap: if the new user messages would take it past `maxTurns`, nothing is saved.
   */
  async appendMessages(
    participantId: string,
    conversationId: string,
    messages: SavedAdvisorMessage[],
    maxTurns: number,
    now = new Date(),
  ): Promise<{ status: "ok"; userTurns: number } | { status: "notFound" } | { status: "turnLimit" }> {
    return this.db.transaction(async (tx) => {
      const [c] = await tx
        .select({ userTurns: advisorConversations.userTurns })
        .from(advisorConversations)
        .where(and(eq(advisorConversations.id, conversationId), eq(advisorConversations.participantId, participantId), isNull(advisorConversations.archivedAt)))
        .for("update");
      if (!c) return { status: "notFound" as const };
      const userTurns = c.userTurns + messages.filter((m) => m.role === "user").length;
      if (userTurns > maxTurns) return { status: "turnLimit" as const };
      await tx.insert(advisorMessages).values(
        messages.map((m) => ({ conversationId, role: m.role, text: m.text, suggestedExperimentId: m.role === "advisor" ? m.experimentId : null, createdAt: now })),
      );
      await tx.update(advisorConversations).set({ userTurns, updatedAt: now }).where(eq(advisorConversations.id, conversationId));
      return { status: "ok" as const, userTurns };
    });
  }

  // -------------------------------------------------------------------------
  // Magic-link restore
  // -------------------------------------------------------------------------

  /** The participant who left this contact email (stored lowercased); the most recently active one if several did. */
  async participantForRestoreEmail(email: string): Promise<{ id: string } | null> {
    const [p] = await this.db
      .select({ id: participants.id })
      .from(participants)
      .where(eq(participants.email, email.trim().toLowerCase()))
      .orderBy(desc(participants.lastSeenAt))
      .limit(1);
    return p ?? null;
  }

  /** Stores the hash of a new single-use link token, and clears links that have expired. */
  async createRestoreToken(participantId: string, tokenHash: string, ttlMs: number, now = new Date()) {
    await this.db.delete(restoreTokens).where(lt(restoreTokens.expiresAt, now));
    await this.db.insert(restoreTokens).values({ participantId, tokenHash, createdAt: now, expiresAt: new Date(now.getTime() + ttlMs) });
  }

  /** Uses a link token: only once, and only before it expires (one atomic update). Returns whose it was. */
  async consumeRestoreToken(tokenHash: string, now = new Date()): Promise<string | null> {
    const [row] = await this.db
      .update(restoreTokens)
      .set({ usedAt: now })
      .where(and(eq(restoreTokens.tokenHash, tokenHash), isNull(restoreTokens.usedAt), gt(restoreTokens.expiresAt, now)))
      .returning({ participantId: restoreTokens.participantId });
    return row?.participantId ?? null;
  }

  /** Signs in another device (its cookie token hash) without signing out the others. */
  async addDevice(participantId: string, tokenHash: string, now = new Date()) {
    await this.db.insert(participantDevices).values({ participantId, tokenHash, createdAt: now, lastSeenAt: now });
    await this.touch(participantId);
  }

  /** The latest server copy of the participant's own data, for a restored device (current session only). */
  async restoreSnapshot(participantId: string): Promise<RestoreSnapshot> {
    const sessionId = await this.currentSessionId(participantId);
    const [[p], [s], xs, evs] = await Promise.all([
      this.db.select({ regionId: participants.regionId, contactAt: participants.contactAt }).from(participants).where(eq(participants.id, participantId)),
      this.db.select({ answers: sessions.answers }).from(sessions).where(eq(sessions.id, sessionId)),
      this.db
        .select({ experimentId: experiments.experimentId, clusterId: experiments.clusterId, status: experiments.status, startedAt: experiments.startedAt })
        .from(experiments)
        .where(and(eq(experiments.participantId, participantId), eq(experiments.sessionId, sessionId)))
        .orderBy(asc(experiments.startedAt)),
      this.db
        .select({ id: journeyEvents.id, type: journeyEvents.type, payload: journeyEvents.payload, occurredAt: journeyEvents.occurredAt })
        .from(journeyEvents)
        .where(and(eq(journeyEvents.sessionId, sessionId), inArray(journeyEvents.type, ["checkIn", "hypothesis", "beat"])))
        .orderBy(asc(journeyEvents.id)),
    ]);
    const checkIns: RestoreSnapshot["checkIns"] = [];
    const hypotheses = new Map<string, RestoreSnapshot["hypotheses"][number]>();
    let beat: RestoreSnapshot["beat"] = null;
    for (const e of evs) {
      const d = e.payload as Record<string, unknown>;
      if (e.type === "checkIn")
        checkIns.push({ id: `restored-${e.id}`, experimentId: String(d.experimentId), createdAt: e.occurredAt.toISOString(), energy: Number(d.energy), ease: Number(d.ease), wantMore: Number(d.wantMore) });
      else if (e.type === "hypothesis") {
        const key = String(d.hypothesisId);
        if (d.reaction) hypotheses.set(key, { checkpoint: String(d.checkpoint), id: key, reaction: d.reaction as "spotOn" | "close" | "notMe" });
        else hypotheses.delete(key);
      } else if (e.type === "beat") beat = d.status as RestoreSnapshot["beat"];
    }
    return {
      answers: (s?.answers as Record<string, unknown>) ?? {},
      regionId: p?.regionId ?? null,
      experiments: xs.map((x) => ({ ...x, status: x.status as RestoreSnapshot["experiments"][number]["status"], startedAt: x.startedAt.toISOString() })),
      checkIns,
      hypotheses: [...hypotheses.values()],
      beat,
      contact: Boolean(p?.contactAt),
    };
  }

  async touch(participantId: string, regionId?: string) {
    await this.db
      .update(participants)
      .set({ lastSeenAt: new Date(), ...(regionId ? { regionId } : {}) })
      .where(eq(participants.id, participantId));
  }

  async currentSessionId(participantId: string): Promise<string> {
    const [s] = await this.db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.participantId, participantId), eq(sessions.isCurrent, true)))
      .orderBy(desc(sessions.createdAt))
      .limit(1);
    if (s) return s.id;
    const [created] = await this.db.insert(sessions).values(this.emptySession(participantId, new Date())).returning({ id: sessions.id });
    return created.id;
  }

  /** "Start over": closes the current session and opens a new, empty one. */
  async restartSession(participantId: string): Promise<string> {
    await this.db.update(sessions).set({ isCurrent: false }).where(and(eq(sessions.participantId, participantId), eq(sessions.isCurrent, true)));
    const [s] = await this.db.insert(sessions).values(this.emptySession(participantId, new Date())).returning({ id: sessions.id });
    return s.id;
  }

  async saveSnapshot(sessionId: string, answers: AnswerMap) {
    await this.db
      .update(sessions)
      .set({ answers, ...computed(answers), updatedAt: new Date() })
      .where(eq(sessions.id, sessionId));
  }

  /**
   * Applies a batch from the browser: events in order (a "restart" opens a new session), then the
   * latest answers snapshot on whichever session is current at the end. Returns that session ID.
   */
  async applySync(participantId: string, answers: AnswerMap, events: TimedJourneyEvent[]): Promise<string> {
    let sessionId = await this.currentSessionId(participantId);
    for (const e of events) {
      if (e.type === "restart") sessionId = await this.restartSession(participantId);
      const { at, ...payload } = e;
      await this.db.insert(journeyEvents).values({ participantId, sessionId, occurredAt: new Date(at), type: e.type, payload });
      if (e.type === "finish") await this.db.update(sessions).set({ completedAt: new Date() }).where(and(eq(sessions.id, sessionId), sql`${sessions.completedAt} is null`));
      if (e.type === "experiment" || e.type === "finishCta") {
        const status = e.type === "experiment" && e.action === "dropped" ? "dropped" : "active";
        await this.db
          .insert(experiments)
          .values({ participantId, sessionId, experimentId: e.experimentId, clusterId: e.clusterId, status, startedAt: new Date(at) })
          .onConflictDoUpdate({ target: [experiments.participantId, experiments.experimentId], set: { status, sessionId, clusterId: e.clusterId } });
      }
      if (e.type === "checkIn")
        await this.db
          .update(experiments)
          .set({ status: "completed", completedAt: new Date(at) })
          .where(and(eq(experiments.participantId, participantId), eq(experiments.experimentId, e.experimentId)));
    }
    await this.saveSnapshot(sessionId, answers);
    await this.touch(participantId);
    return sessionId;
  }

  async setContact(participantId: string, c: ContactInput) {
    await this.db
      .update(participants)
      .set({ firstName: c.firstName, phone: c.phone, email: c.email, age: c.age, contactAt: new Date() })
      .where(eq(participants.id, participantId));
  }

  /** Saves feedback. Linked to a participant and their current session only if they joined the pilot. */
  async addFeedback(input: FeedbackInput, participantId?: string): Promise<string> {
    const sessionId = participantId ? await this.currentSessionId(participantId) : null;
    const [row] = await this.db
      .insert(pilotFeedback)
      .values({ ...input, participantId: participantId ?? null, sessionId })
      .returning({ id: pilotFeedback.id });
    return row.id;
  }

  /**
   * Deletes the participant and, by cascade, every session, event, experiment, feedback, device, restore link and
   * advisor conversation with its messages. Admin-read log rows keep only that a read happened. Logs only that it happened.
   */
  async deleteParticipant(participantId: string, reason: "user" | "underage" | "retention") {
    await this.db.transaction(async (tx) => {
      const gone = await tx.delete(participants).where(eq(participants.id, participantId)).returning({ id: participants.id });
      if (gone.length) await tx.insert(deletions).values({ reason });
    });
  }

  /**
   * Retention: deletes everyone who joined before `cutoff` (their feedback, devices, restore links and
   * advisor conversations go with them), any other feedback older than `cutoff`, and older admin-read log rows. Returns how many of each were deleted.
   */
  async purgeOlderThan(cutoff: Date): Promise<{ participants: number; feedback: number }> {
    return this.db.transaction(async (tx) => {
      const gone = await tx.delete(participants).where(lt(participants.createdAt, cutoff)).returning({ id: participants.id });
      if (gone.length) await tx.insert(deletions).values(gone.map(() => ({ reason: "retention" })));
      const oldFeedback = await tx.delete(pilotFeedback).where(lt(pilotFeedback.createdAt, cutoff)).returning({ id: pilotFeedback.id });
      await tx.delete(adminReads).where(lt(adminReads.at, cutoff));
      return { participants: gone.length, feedback: oldFeedback.length };
    });
  }

  async exportData() {
    const [ps, ss, es, xs, fb, cs, ms] = await Promise.all([
      this.db.select().from(participants).orderBy(asc(participants.createdAt)),
      this.db.select().from(sessions).orderBy(asc(sessions.createdAt)),
      this.db.select().from(journeyEvents).orderBy(asc(journeyEvents.id)),
      this.db.select().from(experiments).orderBy(asc(experiments.startedAt)),
      this.db.select().from(pilotFeedback).orderBy(asc(pilotFeedback.createdAt)),
      this.db.select().from(advisorConversations).orderBy(asc(advisorConversations.createdAt)),
      this.db.select().from(advisorMessages).orderBy(asc(advisorMessages.id)),
    ]);
    // Never export the cookie token hash (devices and restore links aren't exported at all).
    const participantsOut = ps.map(withoutTokenHash);
    return { participants: participantsOut, sessions: ss, events: es, experiments: xs, feedback: fb, advisorConversations: cs, advisorMessages: ms };
  }

  /**
   * Everything about one participant for the admin page: profile (no token hash), sessions, feedback,
   * advisor conversations with their messages, and how many devices and restore links exist (no hashes).
   */
  async participantDetail(participantId: string) {
    const [p] = await this.db.select().from(participants).where(eq(participants.id, participantId));
    if (!p) return null;
    const [ss, fb, cs, [devices], [links]] = await Promise.all([
      this.db.select().from(sessions).where(eq(sessions.participantId, participantId)).orderBy(asc(sessions.createdAt)),
      this.db.select().from(pilotFeedback).where(eq(pilotFeedback.participantId, participantId)).orderBy(asc(pilotFeedback.createdAt)),
      this.db
        .select()
        .from(advisorConversations)
        .where(eq(advisorConversations.participantId, participantId))
        // Newest first; the open one leads if two started at the same moment.
        .orderBy(desc(advisorConversations.createdAt), sql`${advisorConversations.archivedAt} IS NULL DESC`),
      this.db
        .select({ n: sql<number>`count(*)::int`, lastSeenAt: sql<Date | null>`max(${participantDevices.lastSeenAt})` })
        .from(participantDevices)
        .where(eq(participantDevices.participantId, participantId)),
      this.db
        .select({ n: sql<number>`count(*)::int`, used: sql<number>`count(${restoreTokens.usedAt})::int` })
        .from(restoreTokens)
        .where(eq(restoreTokens.participantId, participantId)),
    ]);
    const ms = cs.length
      ? await this.db
          .select()
          .from(advisorMessages)
          .where(
            inArray(
              advisorMessages.conversationId,
              cs.map((c) => c.id),
            ),
          )
          .orderBy(asc(advisorMessages.id))
      : [];
    return {
      participant: withoutTokenHash(p),
      sessions: ss,
      feedback: fb,
      conversations: cs.map((c) => ({ ...c, messages: ms.filter((m) => m.conversationId === c.id) })),
      devices: { count: devices.n, lastSeenAt: devices.lastSeenAt ? new Date(devices.lastSeenAt) : null },
      restoreLinks: { count: links.n, used: links.used },
    };
  }

  /** Records that an admin read happened, never what it showed. */
  async logAdminRead(read: AdminRead) {
    await this.db.insert(adminReads).values({ action: read.action, detail: read.detail ?? null, participantId: read.participantId ?? null, rowCount: read.rowCount });
  }

  async deletionCount(): Promise<number> {
    const [r] = await this.db.select({ n: sql<number>`count(*)::int` }).from(deletions);
    return r.n;
  }
}

// ---------------------------------------------------------------------------
// The one store this server uses: Postgres when DATABASE_URL is set, otherwise none (pilot off).
// ---------------------------------------------------------------------------

let store: PilotStore | null | undefined;
let override: PilotStore | null | undefined;

export async function getPilotStore(): Promise<PilotStore | null> {
  if (override !== undefined) return override;
  if (store !== undefined) return store;
  const url = process.env.DATABASE_URL;
  if (!url) return (store = null);
  const { createPostgresDb } = await import("./db/client");
  store = new PilotStore(createPostgresDb(url));
  return store;
}

/** Tests only: use a given store (e.g. PGlite), or `undefined` to go back to the environment. */
export function setPilotStoreForTests(s: PilotStore | null | undefined) {
  override = s;
}
