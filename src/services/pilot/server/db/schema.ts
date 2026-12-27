import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid, integer } from "drizzle-orm/pg-core";

/**
 * Pilot database (Supabase Postgres). Only pilot participants (18+, opted in) have rows here,
 * plus feedback that anyone chooses to send (linked to a participant only if they joined the pilot).
 * Deleting a participant deletes everything linked to them (ON DELETE CASCADE), feedback included.
 * Not stored anywhere: IP addresses, user agents, check-in notes, or addresses typed into "Email my report".
 */

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const participants = pgTable(
  "participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    locale: text("locale").notNull(),
    regionId: text("region_id"),
    /** Confirmed "I'm 18 or older" at consent. */
    adultConfirmed: boolean("adult_confirmed").notNull(),
    consentVersion: text("consent_version").notNull(),
    consentAt: ts("consent_at").notNull(),
    /** sha256 of the random token in the participant's httpOnly cookie. */
    tokenHash: text("token_hash").notNull(),
    firstName: text("first_name"),
    phone: text("phone"),
    email: text("email"),
    age: smallint("age"),
    contactAt: ts("contact_at"),
    /**
     * Saving the advisor chat needs its own yes, asked once (also of people who joined before it existed).
     * Version and time of the yes; or the time of a no, so the question is not asked again.
     */
    advisorConsentVersion: text("advisor_consent_version"),
    advisorConsentAt: ts("advisor_consent_at"),
    advisorConsentDeclinedAt: ts("advisor_consent_declined_at"),
  },
  (t) => [
    uniqueIndex("participants_token_hash_idx").on(t.tokenHash),
    index("participants_created_at_idx").on(t.createdAt),
    check("participants_advisor_consent_check", sql`${t.advisorConsentAt} IS NULL OR ${t.advisorConsentVersion} IS NOT NULL`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    completedAt: ts("completed_at"),
    isCurrent: boolean("is_current").notNull().default(true),
    stateVersion: integer("state_version").notNull(),
    methodologyVersion: text("methodology_version").notNull(),
    answeredCount: integer("answered_count").notNull().default(0),
    /** Raw answers (validated against the question bank). */
    answers: jsonb("answers").notNull(),
    /** Computed on the server with the same engine as the app: ElementProfile, ProfilePatterns, PathwayResult. */
    profile: jsonb("profile").notNull(),
    patterns: jsonb("patterns").notNull(),
    pathways: jsonb("pathways").notNull(),
  },
  (t) => [index("sessions_participant_idx").on(t.participantId)],
);

export const journeyEvents = pgTable(
  "journey_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    /** When it happened on the device. */
    occurredAt: ts("occurred_at").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
  },
  (t) => [index("journey_events_participant_idx").on(t.participantId), index("journey_events_type_idx").on(t.type)],
);

export const experiments = pgTable(
  "experiments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    experimentId: text("experiment_id").notNull(),
    clusterId: text("cluster_id").notNull(),
    status: text("status").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    completedAt: ts("completed_at"),
  },
  (t) => [uniqueIndex("experiments_participant_experiment_idx").on(t.participantId, t.experimentId)],
);

/** That a deletion happened, and why. No personal data. */
export const deletions = pgTable("deletions", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  deletedAt: ts("deleted_at").notNull().defaultNow(),
  reason: text("reason").notNull(),
});

/**
 * Feedback sent from the feedback card or the "Send pilot feedback" dialog. Every field is optional,
 * but at least one is filled. Linked to the participant and session only if the sender joined the pilot;
 * otherwise both are null and nothing identifies the sender.
 */
export const pilotFeedback = pgTable(
  "pilot_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: ts("created_at").notNull().defaultNow(),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    participantId: uuid("participant_id").references(() => participants.id, { onDelete: "cascade" }),
    locale: text("locale").notNull().default("he"),
    /** Quick rating, same scale as the hunch reactions: spotOn | close | notMe. */
    clarityRating: text("clarity_rating"),
    whatWorked: text("what_worked"),
    whatMissed: text("what_missed"),
    oneChange: text("one_change"),
    freeNote: text("free_note"),
  },
  (t) => [
    index("pilot_feedback_created_at_idx").on(t.createdAt),
    index("pilot_feedback_participant_idx").on(t.participantId),
    check("pilot_feedback_rating_check", sql`${t.clarityRating} IS NULL OR ${t.clarityRating} IN ('spotOn', 'close', 'notMe')`),
    check("pilot_feedback_locale_check", sql`${t.locale} IN ('he', 'en')`),
    check(
      "pilot_feedback_lengths_check",
      sql`coalesce(char_length(${t.whatWorked}), 0) <= 2000 AND coalesce(char_length(${t.whatMissed}), 0) <= 2000 AND coalesce(char_length(${t.oneChange}), 0) <= 2000 AND coalesce(char_length(${t.freeNote}), 0) <= 2000`,
    ),
    check(
      "pilot_feedback_not_empty_check",
      sql`${t.clarityRating} IS NOT NULL OR ${t.whatWorked} IS NOT NULL OR ${t.whatMissed} IS NOT NULL OR ${t.oneChange} IS NOT NULL OR ${t.freeNote} IS NOT NULL`,
    ),
  ],
);

/**
 * Devices signed in as a participant: one row per random cookie token (only its sha256 is kept).
 * Joining adds the first; a magic-link restore adds another, so a second device never signs out the first.
 * Migration 0003 copied every existing participants.token_hash here. That column is still written, for rollback.
 */
export const participantDevices = pgTable(
  "participant_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("participant_devices_token_hash_idx").on(t.tokenHash), index("participant_devices_participant_idx").on(t.participantId)],
);

/**
 * Magic-link restore: single-use, short-lived. Only the sha256 of the token is stored;
 * the token itself travels once, in the link's #t= fragment.
 */
export const restoreTokens = pgTable(
  "restore_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
  },
  (t) => [
    uniqueIndex("restore_tokens_token_hash_idx").on(t.tokenHash),
    index("restore_tokens_participant_idx").on(t.participantId),
    index("restore_tokens_expires_at_idx").on(t.expiresAt),
    check("restore_tokens_expiry_check", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/**
 * Saved advisor conversations (only with the participant's advisor consent). At most one open
 * conversation per participant; "start a new chat" archives it. `userTurns` lets the per-conversation
 * message cap carry over when a conversation is continued. Deleted with the participant (retention: 12 months from joining).
 */
export const advisorConversations = pgTable(
  "advisor_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    archivedAt: ts("archived_at"),
    userTurns: smallint("user_turns").notNull().default(0),
  },
  (t) => [
    index("advisor_conversations_participant_idx").on(t.participantId),
    uniqueIndex("advisor_conversations_one_open_idx").on(t.participantId).where(sql`${t.archivedAt} IS NULL`),
    check("advisor_conversations_locale_check", sql`${t.locale} IN ('he', 'en')`),
    check("advisor_conversations_turns_check", sql`${t.userTurns} >= 0`),
  ],
);

/** One message of a saved conversation. User text is stored only after the email, phone and name redaction. */
export const advisorMessages = pgTable(
  "advisor_messages",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => advisorConversations.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    role: text("role").notNull(),
    text: text("text").notNull(),
    /** A catalog experiment the advisor reply suggested, if any. */
    suggestedExperimentId: text("suggested_experiment_id"),
  },
  (t) => [
    index("advisor_messages_conversation_idx").on(t.conversationId, t.id),
    check("advisor_messages_role_check", sql`${t.role} IN ('user', 'advisor')`),
    check("advisor_messages_text_check", sql`char_length(${t.text}) BETWEEN 1 AND 2000`),
    check("advisor_messages_suggestion_check", sql`${t.suggestedExperimentId} IS NULL OR ${t.role} = 'advisor'`),
  ],
);

/**
 * Admin reads: when the dashboard, a participant's page or an export was opened, and how many rows it showed.
 * Never what was shown (no message text, answers or contact details). The participant link is cleared
 * when that participant is deleted; rows older than the retention period are deleted with everything else.
 */
export const adminReads = pgTable(
  "admin_reads",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: ts("at").notNull().defaultNow(),
    /** dashboard | participant | export */
    action: text("action").notNull(),
    /** A fixed label for exports, e.g. "csv:advisor"; null otherwise. */
    detail: text("detail"),
    participantId: uuid("participant_id").references(() => participants.id, { onDelete: "set null" }),
    rowCount: integer("row_count").notNull().default(0),
  },
  (t) => [
    index("admin_reads_at_idx").on(t.at),
    check("admin_reads_action_check", sql`${t.action} IN ('dashboard', 'participant', 'export')`),
    check("admin_reads_detail_check", sql`${t.detail} IS NULL OR ${t.detail} ~ '^[a-z]{3,4}:[a-z]{1,12}$'`),
    check("admin_reads_rows_check", sql`${t.rowCount} >= 0`),
  ],
);

export const pilotSchema = {
  participants,
  sessions,
  journeyEvents,
  experiments,
  deletions,
  pilotFeedback,
  participantDevices,
  restoreTokens,
  advisorConversations,
  advisorMessages,
  adminReads,
};
