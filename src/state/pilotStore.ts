"use client";

import { useEffect, useSyncExternalStore } from "react";
import { profileRepository } from "@/services/storage";
import { ADVISOR_CONSENT_VERSION, CONSENT_VERSION, SYNC_MAX_EVENTS, type FeedbackRating } from "@/services/pilot/constants";
import type { JourneyEvent, TimedJourneyEvent } from "@/services/pilot/events";
import type { AdvisorConsentStatus, PilotStatusResponse, RestoreSnapshot } from "@/services/pilot/schema";

/**
 * The pilot, as seen from the browser.
 * - `choice` is what the person picked on this device: joined the pilot, or kept everything private.
 * - Only after "joined" do journey events and the answers snapshot go to our server (see /privacy).
 * - Nothing is ever sent before that choice, and "private" sends nothing at all.
 */

export type PilotChoice = { status: "joined" | "private"; consentVersion?: string; contact?: boolean };
export type PilotView = { enabled: boolean | null; choice: PilotChoice | null };

const CHOICE_KEY = "element-compass:pilot";
const QUEUE_KEY = "element-compass:pilot:queue";
/** This browser's copy of the answer to "save the advisor chat?" (the server holds the real one). */
const ADVISOR_CONSENT_KEY = "element-compass:pilot:advisorConsent";
const SYNC_DELAY_MS = 1500;
const BATCH = 100;

let enabled: boolean | null = null; // null until the server answered
let choice: PilotChoice | null | undefined;
let view: PilotView = { enabled: null, choice: null };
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
  }
  return choice;
}
function setChoice(next: PilotChoice | null) {
  choice = next;
  writeJson(CHOICE_KEY, next);
  if (!next || next.status !== "joined") {
    writeJson(QUEUE_KEY, null);
    writeJson(ADVISOR_CONSENT_KEY, null);
  }
  publish();
}
function publish() {
  const c = getChoice();
  if (view.enabled !== enabled || view.choice !== c) view = { enabled, choice: c };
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
const getSnapshot = () => {
  getChoice();
  if (view.choice !== choice || view.enabled !== enabled) view = { enabled, choice: getChoice() };
  return view;
};
const SERVER_VIEW: PilotView = { enabled: null, choice: null };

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

export type AdvisorConsentResult = AdvisorConsentStatus | "unavailable";
type CachedAdvisorConsent = { status: "accepted" | "declined"; version: string };

function cachedAdvisorConsent(): AdvisorConsentStatus | null {
  const c = readJson<CachedAdvisorConsent>(ADVISOR_CONSENT_KEY);
  if (c?.status === "declined") return "declined";
  if (c?.status === "accepted" && c.version === ADVISOR_CONSENT_VERSION) return "accepted";
  return null;
}
function cacheAdvisorConsent(status: AdvisorConsentStatus) {
  writeJson(ADVISOR_CONSENT_KEY, status === "pending" ? null : { status, version: ADVISOR_CONSENT_VERSION });
}

export const pilotActions = {
  /** Explicit opt-in. Only called from the consent screen with both boxes ticked. */
  async join(locale: string): Promise<boolean> {
    const regionId = profileRepository.load()?.regionId;
    const r = await post("/api/pilot/join", { consent: true, adult: true, consentVersion: CONSENT_VERSION, locale, ...(regionId ? { regionId } : {}) }).catch(() => null);
    if (!r?.ok) return false;
    enabled = true;
    setChoice({ status: "joined", consentVersion: CONSENT_VERSION, contact: false });
    await syncNow(); // answers given before joining (if any) are part of this session
    return true;
  },
  /**
   * Has this pilot participant answered "save the advisor chat?" Only for joined browsers; others
   * get "unavailable" and are never asked. A stored answer on this device saves a request.
   */
  async advisorConsent(): Promise<AdvisorConsentResult> {
    if (getChoice()?.status !== "joined") return "unavailable";
    const cached = cachedAdvisorConsent();
    if (cached) return cached;
    const r = await fetch("/api/pilot/advisor/consent", { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, code: res.status, data: (await res.json().catch(() => ({}))) as { consent?: AdvisorConsentStatus } }))
      .catch(() => null);
    if (r?.code === 401) setChoice(null);
    const consent = r?.ok ? r.data.consent : undefined;
    if (consent !== "pending" && consent !== "accepted" && consent !== "declined") return "unavailable";
    cacheAdvisorConsent(consent);
    return consent;
  },
  /** Records the answer on the server; on success this device remembers it, so the question doesn't return. */
  async setAdvisorConsent(accept: boolean): Promise<boolean> {
    const r = await post("/api/pilot/advisor/consent", { accept, version: ADVISOR_CONSENT_VERSION }).catch(() => null);
    if (r?.code === 401) setChoice(null);
    if (!r?.ok) return false;
    cacheAdvisorConsent(accept ? "accepted" : "declined");
    return true;
  },
  /**
   * "Send me a link" on a device that isn't signed in. The server answers the same whether or not the
   * address is on file, so "ok" only means "if it's ours, a link is on its way".
   */
  async requestRestore(email: string, locale: string): Promise<"ok" | "invalidEmail" | "rateLimited" | "unavailable" | "error"> {
    const r = await post("/api/pilot/restore/request", { email, locale: locale === "en" ? "en" : "he" }).catch(() => null);
    if (!r) return "error";
    if (r.ok) return "ok";
    if (r.code === 429) return "rateLimited";
    if (r.code === 503) return "unavailable";
    if (r.code === 400) return "invalidEmail";
    return "error";
  },
  /**
   * Confirms a restore link on this device (the person pressed the button), then reads the server copy.
   * On success this browser is a pilot participant again; the caller puts `snapshot` into local state.
   */
  async confirmRestore(token: string): Promise<{ status: "ok"; snapshot: RestoreSnapshot } | { status: "invalidLink" | "rateLimited" | "error" }> {
    const r = await post("/api/pilot/restore/verify", { t: token }).catch(() => null);
    if (!r) return { status: "error" };
    if (r.code === 429) return { status: "rateLimited" };
    if (r.code === 400) return { status: "invalidLink" };
    if (!r.ok) return { status: "error" };
    const s = await fetch("/api/pilot/sync", { cache: "no-store" })
      .then(async (res) => (res.ok ? ((await res.json()) as { snapshot?: RestoreSnapshot }).snapshot : undefined))
      .catch(() => undefined);
    if (!s) return { status: "error" };
    enabled = true;
    writeJson(ADVISOR_CONSENT_KEY, null);
    writeJson(QUEUE_KEY, null);
    setChoice({ status: "joined", consentVersion: CONSENT_VERSION, contact: s.contact });
    return { status: "ok", snapshot: s };
  },
  continuePrivately() {
    setChoice({ status: "private" });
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
export function resetPilotClientForTests(next: { enabled?: boolean | null } = {}) {
  if (timer) clearTimeout(timer);
  timer = undefined;
  inFlight = false;
  enabled = next.enabled ?? null;
  statusRequested = next.enabled !== undefined;
  choice = undefined;
  view = { enabled: null, choice: null };
}
