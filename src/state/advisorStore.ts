"use client";

import type { AdvisorMessage } from "@/services/advisor/schema";

/**
 * The Element Advisor chat in this browser (localStorage), so it can be continued later on this device.
 * Pilot participants whose consent covers chats also have it on our server; there the server copy wins.
 * "Start a new chat" and "Clear everything" remove it; the map and the plan are never touched here.
 */
export const ADVISOR_KEY = "element-compass:advisor";

export type SavedChat = {
  v: 1;
  /** The opening reflection the person saw (the map may have changed since). */
  opening: string;
  /** Everything after the opening. */
  messages: AdvisorMessage[];
  suggestion: string | null;
  updatedAt: string;
};

export function loadLocalChat(): SavedChat | null {
  try {
    const raw = window.localStorage.getItem(ADVISOR_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as SavedChat;
    const ok =
      c?.v === 1 &&
      typeof c.opening === "string" &&
      Array.isArray(c.messages) &&
      c.messages.every((m) => (m.role === "user" || m.role === "advisor") && typeof m.text === "string");
    return ok ? c : null;
  } catch {
    return null;
  }
}

export function saveLocalChat(chat: Omit<SavedChat, "v" | "updatedAt">) {
  try {
    window.localStorage.setItem(ADVISOR_KEY, JSON.stringify({ v: 1, ...chat, updatedAt: new Date().toISOString() } satisfies SavedChat));
  } catch {
    // Private mode or storage full: the chat simply isn't kept.
  }
}

export function clearLocalChat() {
  try {
    window.localStorage.removeItem(ADVISOR_KEY);
  } catch {
    /* ignore */
  }
}
