import "server-only";
import { and, asc, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { analyze, USER_STATE_VERSION, type AnswerMap } from "@/domain";
import { CONTENT } from "@/content";
import type { TimedJourneyEvent } from "../events";
import type { ContactInput, FeedbackInput } from "../schema";
import { advisorConversations, advisorMessages, deletions, deviceTokens, experiments, journeyEvents, participants, pilotFeedback, pilotSchema, restoreTokens, sessions } from "./db/schema";

export type PilotDb = PgDatabase<PgQueryResultHKT, typeof pilotSchema>;
export type Participant = typeof participants.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Feedback = typeof pilotFeedback.$inferSelect;
export type StoredAdvisorMessage = { role: "user" | "advisor"; text: string; experimentId: string | null };
export type StoredConversation = {
  id: string;
  locale: string;
  turnCount: number;
  suggestedExperimentId: string | null;
  createdAt: Date;
  updatedAt: Date;
  messages: StoredAdvisorMessage[];
};

/** Bump when scoring or matching rules change, so stored profiles can be told apart. */
export const METHODOLOGY_VERSION = "2026-12";

/** The profile is always recomputed here with the app's own engine; values sent by the browser are never trusted. */
function computed(answers: AnswerMap) {
  const a = analyze({ answers, checkIns: [] }, CONTENT);
  return { profile: a.profile, patterns: a.patterns, pathways: a.pathways, answeredCount: a.profile.answeredCount };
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
      const [s] = await tx.insert(sessions).values(this.emptySession(p.id, now)).returning({ id: sessions.id });
      return { participantId: p.id, sessionId: s.id };
    });
  }

  private emptySession(participantId: string, now: Date) {
    const c = computed({});
    return { participantId, createdAt: now, updatedAt: now, stateVersion: USER_STATE_VERSION, methodologyVersion: METHODOLOGY_VERSION, answers: {}, ...c };
  }

  /** The participant behind a cookie token: the device that joined, or a device added with a restore link. */
  async participantByTokenHash(tokenHash: string): Promise<Participant | null> {
    const [p] = await this.db.select().from(participants).where(eq(participants.tokenHash, tokenHash)).limit(1);
    if (p) return p;
    const [d] = await this.db
      .select({ participant: participants, deviceId: deviceTokens.id })
      .from(deviceTokens)
      .innerJoin(participants, eq(participants.id, deviceTokens.participantId))
      .where(eq(deviceTokens.tokenHash, tokenHash))
      .limit(1);
    if (!d) return null;
    await this.db.update(deviceTokens).set({ lastSeenAt: new Date() }).where(eq(deviceTokens.id, d.deviceId));
    return d.participant;
  }

  /** Re-consent: the same participant accepts the current consent text (nothing else changes). */
  async updateConsent(participantId: string, consentVersion: string) {
    await this.db.update(participants).set({ consentVersion, consentAt: new Date(), adultConfirmed: true }).where(eq(participants.id, participantId));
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

  /** Deletes the participant and, by cascade, every session, event, experiment and feedback. Logs only that it happened. */
  async deleteParticipant(participantId: string, reason: "user" | "underage" | "retention") {
    await this.db.transaction(async (tx) => {
      const gone = await tx.delete(participants).where(eq(participants.id, participantId)).returning({ id: participants.id });
      if (gone.length) await tx.insert(deletions).values({ reason });
    });
  }

  /**
   * Retention: deletes everyone who joined before `cutoff` (their feedback goes with them),
   * and any other feedback older than `cutoff`. Returns how many of each were deleted.
   */
  async purgeOlderThan(cutoff: Date, now = new Date()): Promise<{ participants: number; feedback: number }> {
    return this.db.transaction(async (tx) => {
      // Sign-in links that were used or have expired are never needed again.
      await tx.delete(restoreTokens).where(or(lt(restoreTokens.expiresAt, now), sql`${restoreTokens.usedAt} is not null`));
      const gone = await tx.delete(participants).where(lt(participants.createdAt, cutoff)).returning({ id: participants.id });
      if (gone.length) await tx.insert(deletions).values(gone.map(() => ({ reason: "retention" })));
      const oldFeedback = await tx.delete(pilotFeedback).where(lt(pilotFeedback.createdAt, cutoff)).returning({ id: pilotFeedback.id });
      return { participants: gone.length, feedback: oldFeedback.length };
    });
  }

  // -------------------------------------------------------------------------
  // Restore on another device (one-time sign-in links)
  // -------------------------------------------------------------------------

  /** Participants whose saved email matches (case-insensitive), most recently active first. */
  async participantIdsByEmail(email: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: participants.id })
      .from(participants)
      .where(sql`lower(${participants.email}) = ${email.trim().toLowerCase()}`)
      .orderBy(desc(participants.lastSeenAt));
    return rows.map((r) => r.id);
  }

  async createRestoreToken(participantId: string, tokenHash: string, expiresAt: Date) {
    await this.db.insert(restoreTokens).values({ participantId, tokenHash, expiresAt });
  }

  /** Uses a restore token exactly once: unused and not expired. Returns the participant ID, or null. */
  async consumeRestoreToken(tokenHash: string, now = new Date()): Promise<string | null> {
    const [row] = await this.db
      .update(restoreTokens)
      .set({ usedAt: now })
      .where(and(eq(restoreTokens.tokenHash, tokenHash), isNull(restoreTokens.usedAt), gt(restoreTokens.expiresAt, now)))
      .returning({ participantId: restoreTokens.participantId });
    return row?.participantId ?? null;
  }

  async addDeviceToken(participantId: string, tokenHash: string) {
    await this.db.insert(deviceTokens).values({ participantId, tokenHash });
  }

  /**
   * What a restored device needs: the current session's answers, the latest hunch reactions and real-world check
   * (from journey events), the experiments, and whether contact details are on file.
   */
  async restoreData(participantId: string) {
    const sessionId = await this.currentSessionId(participantId);
    const [[session], [participant], events, xs] = await Promise.all([
      this.db.select({ answers: sessions.answers }).from(sessions).where(eq(sessions.id, sessionId)).limit(1),
      this.db.select().from(participants).where(eq(participants.id, participantId)).limit(1),
      this.db
        .select({ type: journeyEvents.type, payload: journeyEvents.payload })
        .from(journeyEvents)
        .where(and(eq(journeyEvents.sessionId, sessionId), or(eq(journeyEvents.type, "hypothesis"), eq(journeyEvents.type, "beat"))))
        .orderBy(asc(journeyEvents.id)),
      this.db.select().from(experiments).where(eq(experiments.participantId, participantId)).orderBy(asc(experiments.startedAt)),
    ]);
    const hypotheses = new Map<string, { checkpoint: string; id: string; reaction: string }>();
    let beat: string | undefined;
    for (const e of events) {
      const pl = e.payload as { checkpoint?: string; hypothesisId?: string; reaction?: string | null; status?: string };
      if (e.type === "beat") beat = pl.status;
      else if (pl.checkpoint && pl.hypothesisId) {
        if (pl.reaction) hypotheses.set(pl.checkpoint, { checkpoint: pl.checkpoint, id: pl.hypothesisId, reaction: pl.reaction });
        else hypotheses.delete(pl.checkpoint);
      }
    }
    return {
      answers: (session?.answers ?? {}) as AnswerMap,
      hypotheses: [...hypotheses.values()],
      beat,
      experiments: xs.map((x) => ({ experimentId: x.experimentId, clusterId: x.clusterId, status: x.status, startedAt: x.startedAt.toISOString() })),
      regionId: participant?.regionId ?? undefined,
      contact: Boolean(participant?.contactAt),
      consentVersion: participant?.consentVersion ?? "",
    };
  }

  // -------------------------------------------------------------------------
  // Element Advisor chats (only for participants whose consent covers them)
  // -------------------------------------------------------------------------

  async activeConversation(participantId: string): Promise<StoredConversation | null> {
    const [c] = await this.db
      .select()
      .from(advisorConversations)
      .where(and(eq(advisorConversations.participantId, participantId), eq(advisorConversations.status, "active")))
      .limit(1);
    if (!c) return null;
    const messages = await this.db
      .select({ role: advisorMessages.role, text: advisorMessages.text, experimentId: advisorMessages.experimentId })
      .from(advisorMessages)
      .where(eq(advisorMessages.conversationId, c.id))
      .orderBy(asc(advisorMessages.id));
    return {
      id: c.id,
      locale: c.locale,
      turnCount: c.turnCount,
      suggestedExperimentId: c.suggestedExperimentId,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      messages: messages as StoredAdvisorMessage[],
    };
  }

  /** "Start a new chat": archives the active conversation (if any). The map, answers and plan are untouched. */
  async archiveActiveConversation(participantId: string) {
    await this.db
      .update(advisorConversations)
      .set({ status: "archived", updatedAt: new Date() })
      .where(and(eq(advisorConversations.participantId, participantId), eq(advisorConversations.status, "active")));
  }

  /**
   * Saves one exchange. Creates the active conversation on first use (with the opening reflection the person saw),
   * then appends the person's message and the reply, and updates the turn count and the latest suggestion.
   */
  async appendAdvisorExchange(input: {
    participantId: string;
    locale: "en" | "he";
    promptVersion: string;
    /** Messages to add, in order (the opening, when the conversation is new, then the user message and the reply). */
    messages: StoredAdvisorMessage[];
    turnCount: number;
    suggestedExperimentId: string | null;
  }): Promise<string> {
    // Looked up before the transaction: a query on `this.db` inside it would wait on the transaction's own connection.
    const sessionId = await this.currentSessionId(input.participantId);
    return this.db.transaction(async (tx) => {
      let [c] = await tx
        .select({ id: advisorConversations.id, suggested: advisorConversations.suggestedExperimentId })
        .from(advisorConversations)
        .where(and(eq(advisorConversations.participantId, input.participantId), eq(advisorConversations.status, "active")))
        .limit(1);
      if (!c) {
        [c] = await tx
          .insert(advisorConversations)
          .values({ participantId: input.participantId, sessionId, locale: input.locale, promptVersion: input.promptVersion })
          .returning({ id: advisorConversations.id, suggested: advisorConversations.suggestedExperimentId });
      }
      await tx.insert(advisorMessages).values(input.messages.map((m) => ({ conversationId: c.id, participantId: input.participantId, ...m })));
      await tx
        .update(advisorConversations)
        .set({ turnCount: input.turnCount, suggestedExperimentId: input.suggestedExperimentId ?? c.suggested, updatedAt: new Date() })
        .where(eq(advisorConversations.id, c.id));
      return c.id;
    });
  }

  /**
   * Everything the admin pages and exports show. One query after another, not all at once: seven queries on a pool of
   * five made postgres.js pipeline the extra ones onto busy connections, and Supabase's transaction pooler (Supavisor)
   * doesn't reliably answer pipelined queries, so the dashboard waited forever. `onTable` reports which table is being
   * read, so a slow or locked table can be named.
   */
  async exportData(onTable?: (table: string) => void) {
    const read = async <T,>(table: string, query: () => Promise<T>): Promise<T> => {
      onTable?.(table);
      return query();
    };
    const ps = await read("participants", () => this.db.select().from(participants).orderBy(asc(participants.createdAt)));
    const ss = await read("sessions", () => this.db.select().from(sessions).orderBy(asc(sessions.createdAt)));
    const es = await read("journey_events", () => this.db.select().from(journeyEvents).orderBy(asc(journeyEvents.id)));
    const xs = await read("experiments", () => this.db.select().from(experiments).orderBy(asc(experiments.startedAt)));
    const fb = await read("pilot_feedback", () => this.db.select().from(pilotFeedback).orderBy(asc(pilotFeedback.createdAt)));
    const cs = await read("advisor_conversations", () => this.db.select().from(advisorConversations).orderBy(asc(advisorConversations.createdAt)));
    const ms = await read("advisor_messages", () => this.db.select().from(advisorMessages).orderBy(asc(advisorMessages.id)));
    // Never export the cookie token hash.
    const participantsOut = ps.map((p) => {
      const copy: Partial<Participant> = { ...p };
      delete copy.tokenHash;
      return copy as Omit<Participant, "tokenHash">;
    });
    // Device and sign-in token hashes are never exported either.
    return { participants: participantsOut, sessions: ss, events: es, experiments: xs, feedback: fb, advisorConversations: cs, advisorMessages: ms };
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
