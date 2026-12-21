"use client";

import { useEffect, useSyncExternalStore } from "react";
import { profileRepository } from "@/services/storage";
import type { ExperimentEntry, HypothesisRecord, BeatStatus, AnswerMap } from "@/domain";
import { CONSENT_VERSION, SYNC_MAX_EVENTS, type FeedbackRating } from "@/services/pilot/constants";
import type { JourneyEvent, TimedJourneyEvent } from "@/services/pilot/events";
import type { PilotStatusResponse } from "@/services/pilot/schema";

/**
 * The pilot, as seen from the browser.
 * - `choice` is what the person picked on this device: joined the pilot, or kept everything private.
 * - Only after "joined" do journey events and the answers snapshot go to our server (see /privacy).
 * - Nothing is ever sent before that choice, and "private" sends nothing at all.
 */

export type PilotChoice = { status: "joined" | "private"; consentVersion?: string; contact?: boolean };
/**
 * restore: the server can email sign-in links; reconsent: this device joined under an older consent text and is
 * being asked again (PilotConsent shows a short note).
 */
export type PilotView = { enabled: boolean | null; choice: PilotChoice | null; restore: boolean; reconsent: boolean };

const CHOICE_KEY = "element-compass:pilot";
const QUEUE_KEY = "element-compass:pilot:queue";
const SYNC_DELAY_MS = 1500;
const BATCH = 100;

let enabled: boolean | null = null; // null until the server answered
let choice: PilotChoice | null | undefined;
let restore = false;
let reconsent = false;
let view: PilotView = { enabled: null, choice: null, restore: false, reconsent: false };
let statusRequested = false;
const listeners = new Set<() => void>();

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or storage full: the pilot simply does not sync.
  }
}

function getChoice(): PilotChoice | null {
  if (choice === undefined) {
    const c = readJson<PilotChoice>(CHOICE_KEY);
    // A joined choice under an older consent text must be asked again.
    choice = c && (c.status === "private" || (c.status === "joined" && c.consentVersion === CONSENT_VERSION)) ? c : null;
    reconsent = Boolean(c && c.status === "joined" && c.consentVersion !== CONSENT_VERSION);
  }
  return choice;
}
function setChoice(next: PilotChoice | null) {
  choice = next;
  writeJson(CHOICE_KEY, next);
  if (!next || next.status !== "joined") writeJson(QUEUE_KEY, null);
  publish();
}
function currentView(): PilotView {
  const c = getChoice();
  const r = reconsent && c === null;
  if (view.enabled !== enabled || view.choice !== c || view.restore !== restore || view.reconsent !== r) view = { enabled, choice: c, restore, reconsent: r };
  return view;
}
function publish() {
  currentView();
  listeners.forEach((l) => l());
}

const isJoined = () => enabled === true && getChoice()?.status === "joined";

async function loadStatus() {
  if (statusRequested) return;
  statusRequested = true;
  try {
    const res = await fetch("/api/pilot", { cache: "no-store" });
    const s = (await res.json()) as PilotStatusResponse;
    enabled = Boolean(s.enabled);
    restore = Boolean(s.enabled && s.restore);
    const c = getChoice();
    if (enabled && c?.status === "joined") {
      // The server no longer knows this device (deleted, expired, cookie cleared): ask again.
      if (!s.joined) setChoice(null);
      else if (Boolean(s.contact) !== Boolean(c.contact)) setChoice({ ...c, contact: s.contact });
    }
  } catch {
    enabled = false;
  }
  publish();
  if (isJoined()) scheduleSync();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void loadStatus();
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CHOICE_KEY) return;
    choice = undefined;
    publish();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
const getSnapshot = () => currentView();
const SERVER_VIEW: PilotView = { enabled: null, choice: null, restore: false, reconsent: false };

export function usePilot(): PilotView {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_VIEW);
}

// ---------------------------------------------------------------------------
// Journey events and sync
// ---------------------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight = false;

/** Records a journey event, only for pilot participants. Everyone else: a no-op, nothing is kept. */
export function logPilotEvent(event: JourneyEvent) {
  if (typeof window === "undefined" || getChoice()?.status !== "joined") return;
  const queue = readJson<TimedJourneyEvent[]>(QUEUE_KEY) ?? [];
  queue.push({ ...event, at: new Date().toISOString() } as TimedJourneyEvent);
  writeJson(QUEUE_KEY, queue.slice(-SYNC_MAX_EVENTS * 2));
  scheduleSync();
}

function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), SYNC_DELAY_MS);
}

/** Sends the latest answers and queued events. `keepalive` lets it finish while the page closes. */
export async function syncNow(keepalive = false): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = undefined;
  if (!isJoined() || (inFlight && !keepalive)) return;
  const queue = readJson<TimedJourneyEvent[]>(QUEUE_KEY) ?? [];
  const events = queue.slice(0, BATCH);
  const state = profileRepository.load();
  const body = JSON.stringify({ answers: state?.answers ?? {}, events, ...(state?.regionId ? { regionId: state.regionId } : {}) });
  inFlight = true;
  try {
    const res = await fetch("/api/pilot/sync", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive });
    if (res.ok || res.status === 400 || res.status === 413) {
      // Sent (or rejected as invalid, which retrying would not fix): drop this batch.
      const rest = (readJson<TimedJourneyEvent[]>(QUEUE_KEY) ?? []).slice(events.length);
      writeJson(QUEUE_KEY, rest.length ? rest : null);
      if (res.ok && rest.length) scheduleSync();
    } else if (res.status === 401) {
      setChoice(null);
    }
    // 429 / 5xx: keep the queue; the next event retries.
  } catch {
    // Offline: keep the queue.
  } finally {
    inFlight = false;
  }
}

/** Mount once: flushes pending events when the tab is hidden or closed. */
export function usePilotSync() {
  usePilot();
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && timer) void syncNow(true);
    };
    const onHide = () => {
      if (timer) void syncNow(true);
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function post(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {}
  return { ok: res.ok, code: res.status, data };
}

export type ContactInput = { firstName: string; phone: string; email: string; age: number };
export type ContactResult = { status: "ok" } | { status: "invalid"; errors: string[] } | { status: "underage" } | { status: "error" };

export type FeedbackDraft = { clarityRating: FeedbackRating | null; whatWorked: string; whatMissed: string; oneChange: string; freeNote?: string };
export type FeedbackResult = "ok" | "empty" | "tooLong" | "rateLimited" | "error";
export type RestoreRequestResult = "ok" | "invalid" | "rateLimited" | "error";
export type RestoreVerifyResult = "ok" | "expired" | "rateLimited" | "error";
/** What GET /api/pilot/restore returns (see PilotStore.restoreData). */
export type RestoredData = {
  answers: AnswerMap;
  hypotheses: HypothesisRecord[];
  beat?: BeatStatus;
  experiments: ExperimentEntry[];
  regionId?: string;
  contact: boolean;
  consentVersion: string;
};

/** Set by the user store, so restoring can write the map into this browser without a circular import. */
let applyRestored: ((d: RestoredData) => void) | null = null;
export function onRestoredData(fn: (d: RestoredData) => void) {
  applyRestored = fn;
}

export const pilotActions = {
  /** Explicit opt-in. Only called from the consent screen with both boxes ticked. */
  async join(locale: string): Promise<boolean> {
    const regionId = profileRepository.load()?.regionId;
    const r = await post("/api/pilot/join", { consent: true, adult: true, consentVersion: CONSENT_VERSION, locale, ...(regionId ? { regionId } : {}) }).catch(() => null);
    if (!r?.ok) return false;
    enabled = true;
    // Re-consent keeps the same participant (and their contact details, if any).
    setChoice({ status: "joined", consentVersion: CONSENT_VERSION, contact: r.data.reconsented ? Boolean(r.data.contact) : false });
    reconsent = false;
    await syncNow(); // answers given before joining (if any) are part of this session
    return true;
  },
  continuePrivately() {
    reconsent = false;
    setChoice({ status: "private" });
  },
  /** "Email me a sign-in link". The server answers the same way whether or not the address is in the pilot. */
  async requestRestore(email: string, locale: string): Promise<RestoreRequestResult> {
    const r = await post("/api/pilot/restore/request", { email: email.trim(), locale: locale === "en" ? "en" : "he" }).catch(() => null);
    if (!r) return "error";
    if (r.ok) return "ok";
    if (r.code === 400) return "invalid";
    if (r.code === 429) return "rateLimited";
    return "error";
  },
  /**
   * Uses a sign-in link on this device, then loads the saved map and plan into this browser
   * (replacing what is here). The advisor chat is loaded by the chat itself.
   */
  async verifyRestore(token: string): Promise<RestoreVerifyResult> {
    const r = await post("/api/pilot/restore/verify", { token }).catch(() => null);
    if (!r) return "error";
    if (r.code === 429) return "rateLimited";
    if (!r.ok) return r.code === 400 ? "expired" : "error";
    const d = await fetch("/api/pilot/restore", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ data: RestoredData }>) : null))
      .catch(() => null);
    if (!d?.data) return "error";
    applyRestored?.(d.data);
    enabled = true;
    // An older consent stays older: the consent screen asks again before anything else is sent.
    setChoice({ status: "joined", consentVersion: d.data.consentVersion, contact: d.data.contact });
    choice = undefined;
    publish();
    return "ok";
  },
  async saveContact(input: ContactInput): Promise<ContactResult> {
    const r = await post("/api/pilot/contact", input).catch(() => null);
    if (!r) return { status: "error" };
    if (r.data.status === "underage") {
      setChoice({ status: "private" });
      return { status: "underage" };
    }
    if (r.code === 400 && Array.isArray(r.data.errors)) return { status: "invalid", errors: r.data.errors as string[] };
    if (!r.ok) return { status: "error" };
    const c = getChoice();
    if (c) setChoice({ ...c, contact: true });
    return { status: "ok" };
  },
  /**
   * Sends pilot feedback. Anyone can send it; the server links it to the pilot data only if this
   * browser joined (it reads the httpOnly cookie, so nothing about the participant is sent from here).
   */
  async sendFeedback(locale: string, draft: FeedbackDraft): Promise<FeedbackResult> {
    const body = { locale: locale === "en" ? "en" : "he", clarityRating: draft.clarityRating, whatWorked: draft.whatWorked, whatMissed: draft.whatMissed, oneChange: draft.oneChange, freeNote: draft.freeNote ?? "" };
    const r = await post("/api/pilot/feedback", body).catch(() => null);
    if (!r) return "error";
    if (r.ok) return "ok";
    if (r.code === 429) return "rateLimited";
    const errors = Array.isArray(r.data.errors) ? (r.data.errors as string[]) : [];
    if (errors.includes("tooLong")) return "tooLong";
    if (errors.includes("empty")) return "empty";
    return "error";
  },
  /** Deletes everything our server holds for this device, then continues privately. Local data stays. */
  async deleteServerData(reason?: "underage"): Promise<boolean> {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const r = await post(reason ? `/api/pilot/me?reason=${reason}` : "/api/pilot/me", undefined, "DELETE").catch(() => null);
    if (!r?.ok) return false;
    setChoice({ status: "private" });
    return true;
  },
};

/** For tests only. */
export function resetPilotClientForTests(next: { enabled?: boolean | null; restore?: boolean } = {}) {
  if (timer) clearTimeout(timer);
  timer = undefined;
  inFlight = false;
  enabled = next.enabled ?? null;
  statusRequested = next.enabled !== undefined;
  choice = undefined;
  restore = next.restore ?? false;
  reconsent = false;
  view = { enabled: null, choice: null, restore: false, reconsent: false };
}
