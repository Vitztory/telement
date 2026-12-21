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
  },
  (t) => [uniqueIndex("participants_token_hash_idx").on(t.tokenHash), index("participants_created_at_idx").on(t.createdAt)],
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
 * Element Advisor chats, stored only for pilot participants who accepted the consent text that covers
 * them (see ADVISOR_STORAGE_SINCE). At most one "active" conversation per participant; "Start a new chat"
 * archives it. Deleted with the participant.
 */
export const advisorConversations = pgTable(
  "advisor_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    locale: text("locale").notNull(),
    status: text("status").notNull().default("active"),
    turnCount: smallint("turn_count").notNull().default(0),
    suggestedExperimentId: text("suggested_experiment_id"),
    promptVersion: text("prompt_version").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("advisor_conversations_participant_idx").on(t.participantId),
    uniqueIndex("advisor_conversations_one_active_idx").on(t.participantId).where(sql`${t.status} = 'active'`),
    check("advisor_conversations_status_check", sql`${t.status} IN ('active', 'archived')`),
    check("advisor_conversations_locale_check", sql`${t.locale} IN ('he', 'en')`),
    check("advisor_conversations_turns_check", sql`${t.turnCount} BETWEEN 0 AND 6`),
  ],
);

/** One row per chat message. `text` is what Gemini received: emails, phone numbers and the first name already removed. */
export const advisorMessages = pgTable(
  "advisor_messages",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => advisorConversations.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    text: text("text").notNull(),
    experimentId: text("experiment_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("advisor_messages_conversation_idx").on(t.conversationId),
    index("advisor_messages_participant_idx").on(t.participantId),
    check("advisor_messages_role_check", sql`${t.role} IN ('user', 'advisor')`),
    check("advisor_messages_text_check", sql`char_length(${t.text}) BETWEEN 1 AND 900`),
  ],
);

/** Extra devices a participant signed in on with a restore link (the first device uses participants.token_hash). */
export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    /** sha256 of the random token in that device's httpOnly cookie. */
    tokenHash: text("token_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("device_tokens_token_hash_idx").on(t.tokenHash), index("device_tokens_participant_idx").on(t.participantId)],
);

/** One-time sign-in links ("restore on another device"). Only the token's hash is stored; valid for 15 minutes, single use. */
export const restoreTokens = pgTable(
  "restore_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("restore_tokens_token_hash_idx").on(t.tokenHash), index("restore_tokens_participant_idx").on(t.participantId)],
);

export const pilotSchema = { participants, sessions, journeyEvents, experiments, deletions, pilotFeedback, advisorConversations, advisorMessages, deviceTokens, restoreTokens };
