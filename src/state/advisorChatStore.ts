"use client";

import { ADVISOR_MAX_TURNS, type AdvisorMessage, type SavedConversation } from "@/services/advisor/schema";

/**
 * The Element Advisor chat on this device.
 *
 * - Everyone: the conversation is kept in this browser (localStorage), so coming back shows it again
 *   with a choice to continue it or start a new one. "Clear all data" removes it.
 * - Pilot participants who said yes to saving (current ADVISOR_CONSENT_VERSION): the same messages
 *   are also saved on our server, so they can be restored later. The server checks that yes on every call.
 * Neither ever touches the answers, the map or the chosen experiments.
 */

export const ADVISOR_CHAT_KEY = "element-compass:advisor:chat";

export type StoredChat = {
  v: 1;
  /** Random per conversation on this device, so late server replies can't land in a newer chat. */
  localId: string;
  messages: AdvisorMessage[];
  /** The last experiment the advisor suggested (one of ours), or null... */
  suggestion: string | null;
  /** ...and the index in `messages` of the reply that suggested it. */
  suggestionIndex: number | null;
  /** The saved conversation's id on our server, once there is one. */
  serverId: string | null;
  /** How many of `messages` are already on the server. */
  savedCount: number;
  updatedAt: string;
};

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

export const emptyChat = (): StoredChat => ({
  v: 1,
  localId: newId(),
  messages: [],
  suggestion: null,
  suggestionIndex: null,
  serverId: null,
  savedCount: 0,
  updatedAt: new Date().toISOString(),
});

const isMessage = (m: unknown): m is AdvisorMessage =>
  Boolean(m) && typeof m === "object" && ((m as AdvisorMessage).role === "user" || (m as AdvisorMessage).role === "advisor") && typeof (m as AdvisorMessage).text === "string";

export function loadChat(): StoredChat {
  try {
    const raw = window.localStorage.getItem(ADVISOR_CHAT_KEY);
    const c = raw ? (JSON.parse(raw) as Partial<StoredChat>) : null;
    if (!c || c.v !== 1 || !Array.isArray(c.messages)) return emptyChat();
    const messages = c.messages.filter(isMessage).slice(0, ADVISOR_MAX_TURNS * 2);
    return {
      v: 1,
      localId: typeof c.localId === "string" ? c.localId : newId(),
      messages,
      suggestion: typeof c.suggestion === "string" ? c.suggestion : null,
      suggestionIndex: typeof c.suggestionIndex === "number" && c.suggestionIndex < messages.length ? c.suggestionIndex : null,
      serverId: typeof c.serverId === "string" ? c.serverId : null,
      savedCount: Math.min(Math.max(0, Number(c.savedCount) || 0), messages.length),
      updatedAt: typeof c.updatedAt === "string" ? c.updatedAt : new Date().toISOString(),
    };
  } catch {
    return emptyChat();
  }
}

export function saveChat(chat: StoredChat) {
  try {
    if (!chat.messages.length && !chat.serverId) window.localStorage.removeItem(ADVISOR_CHAT_KEY);
    else window.localStorage.setItem(ADVISOR_CHAT_KEY, JSON.stringify(chat));
  } catch {
    // Private mode or storage full: the chat still works for this visit.
  }
}

export function clearChat() {
  try {
    window.localStorage.removeItem(ADVISOR_CHAT_KEY);
  } catch {}
}

// ---------------------------------------------------------------------------
// Server copy (pilot participants with a yes to saving only)
// ---------------------------------------------------------------------------

async function call(url: string, init?: RequestInit): Promise<{ ok: boolean; code: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init, headers: init?.body ? { "content-type": "application/json" } : undefined });
    return { ok: res.ok, code: res.status, data: ((await res.json().catch(() => ({}))) as Record<string, unknown>) ?? {} };
  } catch {
    return { ok: false, code: 0, data: {} };
  }
}

/** The open conversation saved on our server, if any (null on any failure: this device's copy is used). */
export async function fetchSavedConversation(): Promise<SavedConversation | null> {
  const r = await call("/api/pilot/advisor/conversations");
  const c = r.ok ? (r.data.conversation as SavedConversation | null | undefined) : null;
  return c && typeof c.id === "string" && Array.isArray(c.messages) ? c : null;
}

/** Archives the saved open conversation and opens an empty one. */
export async function startSavedConversation(locale: string): Promise<string | null> {
  const r = await call("/api/pilot/advisor/conversations", { method: "POST", body: JSON.stringify({ locale: locale === "en" ? "en" : "he" }) });
  return r.ok && typeof r.data.id === "string" ? r.data.id : null;
}

/**
 * Sends the messages not yet on the server. Returns the new server state for this chat, or null to try
 * again later. A conversation that is gone or full on the server is not retried forever.
 */
export async function pushUnsaved(chat: StoredChat, locale: string): Promise<{ serverId: string | null; savedCount: number } | null> {
  if (chat.savedCount >= chat.messages.length) return { serverId: chat.serverId, savedCount: chat.savedCount };
  let serverId = chat.serverId;
  let from = chat.savedCount;
  if (!serverId) {
    serverId = await startSavedConversation(locale);
    if (!serverId) return null;
    from = 0;
  }
  const messages = chat.messages.slice(from).map((m, i) => ({
    role: m.role,
    text: m.text,
    ...(m.role === "advisor" && from + i === chat.suggestionIndex && chat.suggestion ? { experimentId: chat.suggestion } : {}),
  }));
  const r = await call(`/api/pilot/advisor/conversations/${serverId}/messages`, { method: "POST", body: JSON.stringify({ messages }) });
  if (r.ok) return { serverId, savedCount: chat.messages.length };
  if (r.code === 404) return { serverId: null, savedCount: 0 }; // archived or deleted elsewhere: start over next time
  if (r.code === 409 || r.code === 400) return { serverId, savedCount: chat.messages.length }; // full or refused: don't retry
  return null;
}

/** A saved conversation, in this device's shape. */
export function fromSaved(saved: SavedConversation, base: StoredChat = emptyChat()): StoredChat {
  const messages = saved.messages.slice(0, ADVISOR_MAX_TURNS * 2).map((m) => ({ role: m.role, text: m.text }));
  let suggestionIndex: number | null = null;
  messages.forEach((_, i) => {
    if (saved.messages[i].role === "advisor" && saved.messages[i].experimentId) suggestionIndex = i;
  });
  const suggestion = suggestionIndex === null ? null : saved.messages[suggestionIndex].experimentId;
  return { ...base, messages, suggestion, suggestionIndex, serverId: saved.id, savedCount: messages.length, updatedAt: new Date().toISOString() };
}
