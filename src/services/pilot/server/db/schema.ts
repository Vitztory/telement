import { bigint, boolean, index, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid, integer } from "drizzle-orm/pg-core";

/**
 * Pilot database (Supabase Postgres). Only pilot participants (18+, opted in) have rows here.
 * Deleting a participant deletes everything linked to them (ON DELETE CASCADE).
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

export const pilotSchema = { participants, sessions, journeyEvents, experiments, deletions };
