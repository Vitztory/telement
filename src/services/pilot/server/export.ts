import "server-only";
import type { DimensionScore, PathwayResult, ProfilePatterns } from "@/domain";
import type { PilotStore } from "./store";

type Data = Awaited<ReturnType<PilotStore["exportData"]>>;

/** One row per Discover session, joined with the participant and that session's journey events. */
/** CSV columns, in order (kept in sync with `sessionRows`; a test checks it). Used for the header even when there's no data yet. */
export const SESSION_COLUMNS = [
  "participant_id", "first_name", "phone", "email", "age", "locale", "region_id", "consent_version", "consent_at", "contact_at",
  "session_id", "session_started", "session_updated", "completed_at", "is_current", "answered_count",
  "top_aptitudes", "top_passions", "core_pathways", "adjacent_pathways", "hunch_flow", "hunch_scenarios", "hunch_strengths",
  "beat", "swaps", "experiments_added", "finish_cta", "methodology_version", "answers_json",
] as const;

export function sessionRows(data: Data) {
  const people = new Map(data.participants.map((p) => [p.id, p]));
  return data.sessions.map((s) => {
    const p = people.get(s.participantId);
    const events = data.events.filter((e) => e.sessionId === s.id);
    const last = <T,>(type: string, pick: (payload: Record<string, unknown>) => T) => {
      const e = events.filter((x) => x.type === type).at(-1);
      return e ? pick(e.payload as Record<string, unknown>) : "";
    };
    const hunch = (checkpoint: string) => {
      const e = events.filter((x) => x.type === "hypothesis" && (x.payload as { checkpoint: string }).checkpoint === checkpoint).at(-1);
      const pl = e?.payload as { hypothesisId?: string; reaction?: string | null } | undefined;
      return pl?.reaction ? `${pl.reaction} (${pl.hypothesisId})` : "";
    };
    const patterns = s.patterns as ProfilePatterns;
    const pathways = s.pathways as PathwayResult;
    const dims = (xs: DimensionScore[] = []) => xs.map((d) => d.dimension).join(" | ");
    return {
      participant_id: s.participantId,
      first_name: p?.firstName ?? "",
      phone: p?.phone ?? "",
      email: p?.email ?? "",
      age: p?.age ?? "",
      locale: p?.locale ?? "",
      region_id: p?.regionId ?? "",
      consent_version: p?.consentVersion ?? "",
      consent_at: p?.consentAt?.toISOString() ?? "",
      contact_at: p?.contactAt?.toISOString() ?? "",
      session_id: s.id,
      session_started: s.createdAt.toISOString(),
      session_updated: s.updatedAt.toISOString(),
      completed_at: s.completedAt?.toISOString() ?? "",
      is_current: s.isCurrent,
      answered_count: s.answeredCount,
      top_aptitudes: dims(patterns?.topAptitudes),
      top_passions: dims(patterns?.topPassions),
      core_pathways: (pathways?.core ?? []).map((m) => `${m.clusterId}:${m.fit.toFixed(2)}`).join(" | "),
      adjacent_pathways: (pathways?.adjacent ?? []).map((m) => m.clusterId).join(" | "),
      hunch_flow: hunch("flow"),
      hunch_scenarios: hunch("scenarios"),
      hunch_strengths: hunch("strengths"),
      beat: last("beat", (pl) => String(pl.status)),
      swaps: events.filter((e) => e.type === "swap").length,
      experiments_added: events.filter((e) => e.type === "experiment" && (e.payload as { action: string }).action === "added").map((e) => (e.payload as { experimentId: string }).experimentId).join(" | "),
      finish_cta: last("finishCta", (pl) => String(pl.experimentId)),
      methodology_version: s.methodologyVersion,
      answers_json: JSON.stringify(s.answers),
    };
  });
}

/** Feedback CSV columns, in order (kept in sync with `feedbackRows`; a test checks it). */
export const FEEDBACK_COLUMNS = [
  "feedback_id", "created_at", "locale", "clarity_rating", "what_worked", "what_missed", "one_change", "free_note",
  "participant_id", "first_name", "session_id",
] as const;

/** One row per feedback submission, newest first, with the participant's first name when it's linked. */
export function feedbackRows(data: Data) {
  const people = new Map(data.participants.map((p) => [p.id, p]));
  return [...data.feedback]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((f) => ({
      feedback_id: f.id,
      created_at: f.createdAt.toISOString(),
      locale: f.locale,
      clarity_rating: f.clarityRating ?? "",
      what_worked: f.whatWorked ?? "",
      what_missed: f.whatMissed ?? "",
      one_change: f.oneChange ?? "",
      free_note: f.freeNote ?? "",
      participant_id: f.participantId ?? "",
      first_name: (f.participantId && people.get(f.participantId)?.firstName) || "",
      session_id: f.sessionId ?? "",
    }));
}

/** Advisor CSV columns, in order (kept in sync with `advisorRows`; a test checks it). */
export const ADVISOR_COLUMNS = [
  "conversation_id", "participant_id", "first_name", "conversation_locale", "conversation_started", "conversation_updated", "archived_at", "user_turns",
  "message_id", "message_at", "role", "text", "suggested_experiment_id",
] as const;

/**
 * One row per saved advisor message, grouped by conversation (oldest first). Only participants who agreed to
 * save the chat have any; the text was already cleaned of contact details when it was saved.
 */
export function advisorRows(data: Data) {
  const people = new Map(data.participants.map((p) => [p.id, p]));
  const convs = new Map(data.advisorConversations.map((c) => [c.id, c]));
  return data.advisorMessages
    .filter((m) => convs.has(m.conversationId))
    .sort((a, b) => {
      const ca = convs.get(a.conversationId)!;
      const cb = convs.get(b.conversationId)!;
      return ca.createdAt.getTime() - cb.createdAt.getTime() || ca.id.localeCompare(cb.id) || a.id - b.id;
    })
    .map((m) => {
      const c = convs.get(m.conversationId)!;
      return {
        conversation_id: c.id,
        participant_id: c.participantId,
        first_name: people.get(c.participantId)?.firstName ?? "",
        conversation_locale: c.locale,
        conversation_started: c.createdAt.toISOString(),
        conversation_updated: c.updatedAt.toISOString(),
        archived_at: c.archivedAt?.toISOString() ?? "",
        user_turns: c.userTurns,
        message_id: m.id,
        message_at: m.createdAt.toISOString(),
        role: m.role,
        text: m.text,
        suggested_experiment_id: m.suggestedExperimentId ?? "",
      };
    });
}

/** Saved conversations for the dashboard list, newest activity first: counts only, no message text. */
export function conversationList(data: Data) {
  const people = new Map(data.participants.map((p) => [p.id, p]));
  const counts = new Map<string, number>();
  for (const m of data.advisorMessages) counts.set(m.conversationId, (counts.get(m.conversationId) ?? 0) + 1);
  return [...data.advisorConversations]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map((c) => ({
      id: c.id,
      participantId: c.participantId,
      firstName: people.get(c.participantId)?.firstName ?? "",
      locale: c.locale,
      updatedAt: c.updatedAt,
      archived: Boolean(c.archivedAt),
      userTurns: c.userTurns,
      messages: counts.get(c.id) ?? 0,
    }));
}

/**
 * CSV for spreadsheets. Cells are quoted, and any cell starting with = + - @ (or a tab/CR) is prefixed
 * with ' so a spreadsheet never runs it as a formula (CSV injection).
 */
export function toCsv(rows: Record<string, unknown>[], columns?: readonly string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  if (!cols.length) return "";
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return "﻿" + [cols.map(cell).join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}

export function summary(data: Data, deletions: number) {
  const reactions: Record<string, number> = { spotOn: 0, close: 0, notMe: 0 };
  const beats: Record<string, number> = { done: 0, later: 0, skipped: 0 };
  for (const e of data.events) {
    const pl = e.payload as Record<string, unknown>;
    if (e.type === "hypothesis" && typeof pl.reaction === "string") reactions[pl.reaction] = (reactions[pl.reaction] ?? 0) + 1;
    if (e.type === "beat") beats[String(pl.status)] = (beats[String(pl.status)] ?? 0) + 1;
  }
  return {
    participants: data.participants.length,
    withContact: data.participants.filter((p) => p.contactAt).length,
    sessions: data.sessions.length,
    completedSessions: data.sessions.filter((s) => s.completedAt).length,
    events: data.events.length,
    swaps: data.events.filter((e) => e.type === "swap").length,
    experimentsStarted: data.experiments.filter((x) => x.status !== "dropped").length,
    deletions,
    reactions,
    beats,
    advisor: {
      consented: data.participants.filter((p) => p.advisorConsentAt).length,
      declined: data.participants.filter((p) => p.advisorConsentDeclinedAt).length,
      conversations: data.advisorConversations.length,
      openConversations: data.advisorConversations.filter((c) => !c.archivedAt).length,
      participantsWithConversations: new Set(data.advisorConversations.map((c) => c.participantId)).size,
      messages: data.advisorMessages.length,
      userMessages: data.advisorMessages.filter((m) => m.role === "user").length,
    },
    feedback: data.feedback.length,
    feedbackLinked: data.feedback.filter((f) => f.participantId).length,
    feedbackRatings: Object.fromEntries(
      (["spotOn", "close", "notMe"] as const).map((r) => [r, data.feedback.filter((f) => f.clarityRating === r).length]),
    ) as Record<"spotOn" | "close" | "notMe", number>,
  };
}
