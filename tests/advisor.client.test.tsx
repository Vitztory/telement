// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { loadMessages } from "../messages";
import { analyze, createEmptyState, type Answer, type UserState } from "@/domain";
import { CONTENT, QUESTIONS } from "@/content";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));

import { AdvisorChat } from "@/components/discover/AdvisorChat";
import { userActions } from "@/state/userStore";
import { resetPilotClientForTests } from "@/state/pilotStore";
import { ADVISOR_CHAT_KEY } from "@/state/advisorChatStore";
import { CONSENT_VERSION } from "@/services/pilot/constants";
import { profileRepository } from "@/services/storage";

type Msgs = Awaited<ReturnType<typeof loadMessages>>;
let en: Msgs;
let he: Msgs;
beforeAll(async () => {
  [en, he] = await Promise.all([loadMessages("en"), loadMessages("he")]);
});

const fullAnswers = () => {
  const answers: UserState["answers"] = {};
  QUESTIONS.forEach((x, i) => {
    if (x.kind === "single" || x.kind === "context") answers[x.id] = { kind: x.kind, optionId: x.options[0].id } as Answer;
    else if (x.kind === "multi") answers[x.id] = { kind: "multi", optionIds: x.options.slice(0, x.maxSelect).map((o) => o.id) };
    else if (x.kind === "energy") answers[x.id] = { kind: "energy", value: i % 2 ? 5 : 2 };
    else if (x.kind === "belief") answers[x.id] = { kind: "belief", value: 4 };
    else answers[x.id] = { kind: "tradeoff", lean: -2 };
  });
  return answers;
};

type Call = { url: string; body: { locale: string; adult: boolean; messages: { role: string; text: string }[]; context: Record<string, unknown> } };
let calls: Call[];
let respond: (c: Call) => { status: number; body: unknown };
beforeEach(() => {
  localStorage.clear();
  calls = [];
  respond = (c) => ({ status: 200, body: { status: "ok", reply: `Reply ${c.body.messages.filter((m) => m.role === "user").length}`, experimentId: null } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const c: Call = { url, body: JSON.parse(String(init.body)) };
      calls.push(c);
      const r = respond(c);
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }),
  );
  resetPilotClientForTests({ enabled: false });
  userActions.clearAll();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const state = { ...createEmptyState(), answers: fullAnswers() };
function renderChat(locale: "en" | "he" = "en", s: UserState = state) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : he}>
      <AdvisorChat analysis={analyze(s, CONTENT)} state={s} />
    </NextIntlClientProvider>,
  );
}
const log = () => screen.getByRole("log");

describe("AdvisorChat", () => {
  it("opens with a local reflection and sends nothing until 18+ is confirmed", () => {
    renderChat();
    expect(screen.getByRole("heading", { name: en.Advisor.title })).toBeTruthy();
    expect(within(log()).getAllByRole("listitem")).toHaveLength(1);
    expect(log().textContent).toMatch(/meeting point between/);
    const chip = screen.getByRole("button", { name: en.Advisor.chips.accurate });
    expect((chip as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText(en.Advisor.inputLabel) as HTMLTextAreaElement).disabled).toBe(true);
    fireEvent.click(chip);
    expect(calls).toHaveLength(0);
    expect(screen.getByText(en.Advisor.piiReminder)).toBeTruthy();
    expect(screen.getByText(en.Advisor.adultNote)).toBeTruthy();
  });

  it("quick reply → sends IDs-only context + history (opening first), shows the reply, counts turns, hides chips", async () => {
    renderChat();
    fireEvent.click(screen.getByLabelText(en.Advisor.adult));
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.chips.surprising }));
    await screen.findByText("Reply 1");
    expect(calls).toHaveLength(1);
    const { url, body } = calls[0];
    expect(url).toBe("/api/pilot/advisor");
    expect(body.adult).toBe(true);
    expect(body.locale).toBe("en");
    expect(body.messages.map((m) => m.role)).toEqual(["advisor", "user"]);
    expect(body.messages[1].text).toBe(en.Advisor.chips.surprising);
    expect(Object.keys(body.context).sort()).toEqual(["adjacentPathways", "corePathways", "hunches", "selectedExperiments", "suggestedExperiments", "topAptitudes", "topPassions"]);
    expect(JSON.stringify(body)).not.toMatch(/firstName|phone|email/);
    expect(screen.getByLabelText("1 of 6 messages used")).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.Advisor.chips.accurate })).toBeNull();
  });

  it("free text: Enter sends, stops after 6 messages with a closing line", async () => {
    renderChat();
    fireEvent.click(screen.getByLabelText(en.Advisor.adult));
    const input = screen.getByLabelText(en.Advisor.inputLabel);
    for (let i = 1; i <= 6; i++) {
      fireEvent.change(input, { target: { value: `message ${i}` } });
      fireEvent.keyDown(input, { key: "Enter" });
      await screen.findByText(`Reply ${i}`);
    }
    expect(calls).toHaveLength(6);
    expect(calls[5].body.messages.filter((m) => m.role === "user")).toHaveLength(6);
    expect(screen.getByText(en.Advisor.limitReached)).toBeTruthy();
    expect(screen.queryByLabelText(en.Advisor.inputLabel)).toBeNull();
  });

  it("adopts the suggested experiment into the plan", async () => {
    respond = (c) => ({ status: 200, body: { status: "ok", reply: "Try this one.", experimentId: (c.body.context.suggestedExperiments as string[])[0] } });
    renderChat();
    fireEvent.click(screen.getByLabelText(en.Advisor.adult));
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.chips.accurate }));
    fireEvent.click(await screen.findByRole("button", { name: /^Add to my plan: .+ \((7|14) days\)$/ }));
    const exp = (calls[0].body.context.suggestedExperiments as string[])[0];
    expect(profileRepository.load()?.experiments.some((e) => e.experimentId === exp && e.status === "active")).toBe(true);
  });

  it("shows a friendly error and keeps the text when sending fails; shows fallback replies like normal ones", async () => {
    respond = () => ({ status: 429, body: { status: "rateLimited" } });
    renderChat();
    fireEvent.click(screen.getByLabelText(en.Advisor.adult));
    const input = screen.getByLabelText(en.Advisor.inputLabel) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.send }));
    await screen.findByText(en.Advisor.errors.rateLimited);
    expect(input.value).toBe("hello");
    expect(within(log()).getAllByRole("listitem")).toHaveLength(1);

    respond = () => ({ status: 200, body: { status: "fallback", reply: "Built-in step.", experimentId: null } });
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.send }));
    await screen.findByText("Built-in step.");
  });

  it("Hebrew: RTL-friendly copy, gender-neutral chips and the in-chat privacy reminder", () => {
    renderChat("he");
    expect(screen.getByRole("heading", { name: he.Advisor.title })).toBeTruthy();
    expect(he.Advisor.title).toBe("שיחה עם יועץ האלמנט");
    for (const c of ["accurate", "surprising", "noTime"] as const) expect(screen.getByRole("button", { name: he.Advisor.chips[c] })).toBeTruthy();
    expect(screen.getByText(he.Advisor.piiReminder)).toBeTruthy();
    expect(screen.getByText(he.Advisor.notice, { exact: false })).toBeTruthy();
    // Bubbles use dir="auto" so mixed Hebrew/English text renders in the right direction.
    expect(log().querySelector("p")?.getAttribute("dir")).toBe("auto");
  });
});

describe("AdvisorChat: asking pilot participants once whether to save the chat", () => {
  type Req = { url: string; method: string; body: unknown };
  let reqs: Req[];
  let serverConsent: "pending" | "accepted" | "declined";
  let failWrites: boolean;

  beforeEach(() => {
    reqs = [];
    serverConsent = "pending";
    failWrites = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const method = init.method ?? "GET";
        const body = init.body ? JSON.parse(String(init.body)) : undefined;
        reqs.push({ url, method, body });
        const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
        if (url === "/api/pilot/advisor/consent" && method === "GET") return json({ status: "ok", consent: serverConsent });
        if (url === "/api/pilot/advisor/consent") {
          if (failWrites) return json({ status: "error" }, 500);
          serverConsent = (body as { accept: boolean }).accept ? "accepted" : "declined";
          return json({ status: "ok", consent: serverConsent });
        }
        return json({ status: "ok", reply: "Reply", experimentId: null });
      }),
    );
  });

  const joinThisBrowser = () => {
    localStorage.setItem("element-compass:pilot", JSON.stringify({ status: "joined", consentVersion: CONSENT_VERSION, contact: false }));
    resetPilotClientForTests({ enabled: true });
  };
  const consentCalls = () => reqs.filter((r) => r.url === "/api/pilot/advisor/consent");

  it("is never shown, or asked, outside the pilot", async () => {
    resetPilotClientForTests({ enabled: true });
    renderChat();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("button", { name: en.Advisor.saveYes })).toBeNull();
    expect(consentCalls()).toEqual([]);
    expect(screen.getByText(en.Advisor.notice, { exact: false })).toBeTruthy();
  });

  it("asks a pending participant, with two equal choices, without blocking the chat", async () => {
    joinThisBrowser();
    renderChat();
    const group = await screen.findByRole("group", { name: en.Advisor.saveTitle });
    within(group).getByRole("button", { name: en.Advisor.saveYes });
    within(group).getByRole("button", { name: en.Advisor.saveNo });
    expect(within(group).getByText(en.Advisor.saveNote)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: en.Advisor.adult }));
    expect((screen.getByRole("textbox", { name: en.Advisor.inputLabel }) as HTMLTextAreaElement).disabled).toBe(false);
  });

  it("'Save the conversation': stores a yes, confirms it, switches the notice, and never asks again", async () => {
    joinThisBrowser();
    const plan = { ...state, experiments: [{ experimentId: "tinyApp", clusterId: "softwareDigital", status: "active" as const, startedAt: new Date().toISOString() }] };
    const before = JSON.stringify({ answers: plan.answers, experiments: plan.experiments });
    renderChat("en", plan);
    fireEvent.click(await screen.findByRole("button", { name: en.Advisor.saveYes }));
    const done = await screen.findByText(en.Advisor.saveAccepted);
    expect(document.activeElement).toBe(done.closest("p"));
    expect(screen.queryByRole("group", { name: en.Advisor.saveTitle })).toBeNull();
    expect(screen.getByText(en.Advisor.noticeSaved, { exact: false })).toBeTruthy();
    expect(consentCalls().find((r) => r.method === "POST")?.body).toEqual({ accept: true, version: expect.any(String) });
    expect(JSON.stringify({ answers: plan.answers, experiments: plan.experiments })).toBe(before);

    cleanup();
    reqs = [];
    renderChat();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("group", { name: en.Advisor.saveTitle })).toBeNull();
    expect(consentCalls()).toEqual([]); // remembered on this device
  });

  it("'Continue without saving': stores a no; the card doesn't return, here or on a fresh device", async () => {
    joinThisBrowser();
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: en.Advisor.saveNo }));
    expect(await screen.findByText(en.Advisor.saveDeclined)).toBeTruthy();
    expect(screen.getByText(en.Advisor.notice, { exact: false })).toBeTruthy();

    cleanup();
    localStorage.removeItem("element-compass:pilot:advisorConsent"); // another device: the server remembers
    joinThisBrowser();
    renderChat();
    await new Promise((r) => setTimeout(r, 0));
    await Promise.resolve();
    expect(consentCalls().filter((r) => r.method === "GET").length).toBeGreaterThan(0);
    expect(screen.queryByRole("group", { name: en.Advisor.saveTitle })).toBeNull();
  });

  it("keeps the card and explains when the answer couldn't be saved", async () => {
    joinThisBrowser();
    failWrites = true;
    renderChat();
    fireEvent.click(await screen.findByRole("button", { name: en.Advisor.saveYes }));
    expect(await screen.findByText(en.Advisor.saveError)).toBeTruthy();
    expect(screen.getByRole("group", { name: en.Advisor.saveTitle })).toBeTruthy();
    expect(localStorage.getItem("element-compass:pilot:advisorConsent")).toBeNull();
  });

  it("Hebrew: the card reads naturally, with no slash forms", async () => {
    joinThisBrowser();
    renderChat("he");
    const group = await screen.findByRole("group", { name: he.Advisor.saveTitle });
    within(group).getByRole("button", { name: "לשמור את השיחה" });
    within(group).getByRole("button", { name: "להמשיך בלי לשמור" });
    expect(group.textContent).not.toMatch(/[\u0590-\u05ff]\/[\u0590-\u05ff]/);
  });
});

describe("AdvisorChat: coming back to a conversation, and saving it for those who said yes", () => {
  type Req = { url: string; method: string; body: Record<string, unknown> | undefined };
  type Msg = { role: string; text: string; experimentId?: string | null };
  let reqs: Req[];
  let consentState: "pending" | "accepted" | "declined";
  let server: { id: string; userTurns: number; messages: Msg[] } | null;
  let nextId: number;
  let suggest: string | null;

  beforeEach(() => {
    reqs = [];
    consentState = "accepted";
    server = null;
    nextId = 1;
    suggest = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const method = init.method ?? "GET";
        const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
        reqs.push({ url, method, body });
        const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
        if (url === "/api/pilot/advisor") {
          const turns = (body!.messages as Msg[]).filter((m) => m.role === "user").length;
          return json({ status: "ok", reply: `Reply ${turns}`, experimentId: suggest });
        }
        if (url === "/api/pilot/advisor/consent") return json({ status: "ok", consent: consentState });
        if (url === "/api/pilot/advisor/conversations" && method === "GET") return json({ status: "ok", conversation: server });
        if (url === "/api/pilot/advisor/conversations") {
          server = { id: `00000000-0000-4000-8000-00000000000${nextId++}`, userTurns: 0, messages: [] };
          return json({ status: "ok", id: server.id });
        }
        const m = url.match(/^\/api\/pilot\/advisor\/conversations\/([^/]+)\/messages$/);
        if (m && server && m[1] === server.id) {
          const msgs = body!.messages as Msg[];
          server.messages.push(...msgs.map((x) => ({ experimentId: null, ...x })));
          server.userTurns += msgs.filter((x) => x.role === "user").length;
          return json({ status: "ok", userTurns: server.userTurns });
        }
        return json({ status: "invalid" }, 404);
      }),
    );
  });

  const joinThisBrowser = () => {
    localStorage.setItem("element-compass:pilot", JSON.stringify({ status: "joined", consentVersion: CONSENT_VERSION, contact: false }));
    resetPilotClientForTests({ enabled: true });
  };
  const serverCalls = () => reqs.filter((r) => r.url.startsWith("/api/pilot/advisor/conversations"));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  async function sendMessages(n: number, from = 1) {
    const adult = screen.getByLabelText(en.Advisor.adult) as HTMLInputElement;
    if (!adult.checked) fireEvent.click(adult);
    const input = screen.getByLabelText(en.Advisor.inputLabel);
    for (let i = from; i < from + n; i++) {
      fireEvent.change(input, { target: { value: `message ${i}` } });
      fireEvent.keyDown(input, { key: "Enter" });
      await screen.findByText(`Reply ${i}`);
    }
  }
  const plan = {
    ...state,
    experiments: [{ experimentId: "tinyApp", clusterId: "softwareDigital", status: "active" as const, startedAt: "2026-12-01T00:00:00.000Z" }],
  };

  it("same browser, outside the pilot: the chat is kept here, and coming back offers to continue it; the count carries on", async () => {
    resetPilotClientForTests({ enabled: false });
    renderChat("en", plan);
    await sendMessages(2);
    expect(JSON.parse(localStorage.getItem(ADVISOR_CHAT_KEY)!).messages).toHaveLength(4);
    cleanup();

    renderChat("en", plan);
    const group = screen.getByRole("group", { name: en.Advisor.resumeTitle });
    expect(group.textContent).toContain("It has 2 of 6 messages");
    expect(screen.queryByRole("log")).toBeNull(); // nothing shown until a choice is made
    fireEvent.click(within(group).getByRole("button", { name: en.Advisor.resumeContinue }));
    expect(screen.getByText("Reply 2")).toBeTruthy();
    expect(screen.getByLabelText("2 of 6 messages used")).toBeTruthy();
    await sendMessages(4, 3);
    expect(screen.getByText(en.Advisor.limitReached)).toBeTruthy(); // the cap counts the earlier messages
    expect(serverCalls()).toEqual([]); // never sent to be saved
  });

  it("'Start a new conversation' clears only the chat: the count starts again, answers and experiments stay", async () => {
    resetPilotClientForTests({ enabled: false });
    renderChat("en", plan);
    await sendMessages(6);
    expect(screen.getByText(en.Advisor.limitReached)).toBeTruthy();
    const before = JSON.stringify(profileRepository.load());
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.newChat }));
    expect(screen.getByText(en.Advisor.newChatDone)).toBeTruthy();
    expect(screen.getByLabelText("0 of 6 messages used")).toBeTruthy();
    expect(screen.queryByText("Reply 1")).toBeNull();
    expect(localStorage.getItem(ADVISOR_CHAT_KEY)).toBeNull();
    expect(JSON.stringify(profileRepository.load())).toBe(before);

    // From the "continue or start new" card, too.
    await sendMessages(1);
    cleanup();
    renderChat("en", plan);
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.newChat }));
    expect(screen.getByRole("log")).toBeTruthy();
    expect(screen.queryByText("Reply 1")).toBeNull();
  });

  it("pilot participants without a yes to saving: nothing is sent to be saved", async () => {
    for (const c of ["pending", "declined"] as const) {
      consentState = c;
      localStorage.clear();
      joinThisBrowser();
      renderChat();
      await flush();
      await sendMessages(1);
      await flush();
      expect(serverCalls(), c).toEqual([]);
      cleanup();
    }
  });

  it("with a yes: each exchange is saved (with its suggested experiment), after the reply arrives", async () => {
    joinThisBrowser();
    suggest = "tinyApp";
    renderChat();
    await flush();
    await sendMessages(1);
    await waitForCalls(2);
    expect(serverCalls().map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET /api/pilot/advisor/conversations",
      "POST /api/pilot/advisor/conversations",
      `POST /api/pilot/advisor/conversations/${server!.id}/messages`,
    ]);
    expect(server!.messages).toEqual([
      { role: "user", text: "message 1", experimentId: null },
      { role: "advisor", text: "Reply 1", experimentId: "tinyApp" },
    ]);
    suggest = null;
    await sendMessages(1, 2);
    await waitForCalls(3);
    expect(server!.messages.slice(2)).toEqual([
      { role: "user", text: "message 2", experimentId: null },
      { role: "advisor", text: "Reply 2", experimentId: null },
    ]);
  });

  it("with a yes: a conversation saved on our server (e.g. from another device) is offered to continue", async () => {
    server = { id: "00000000-0000-4000-8000-0000000000aa", userTurns: 1, messages: [{ role: "user", text: "earlier question" }, { role: "advisor", text: "earlier answer", experimentId: "tinyApp" }] };
    joinThisBrowser();
    renderChat();
    const group = await screen.findByRole("group", { name: en.Advisor.resumeTitle });
    fireEvent.click(within(group).getByRole("button", { name: en.Advisor.resumeContinue }));
    expect(screen.getByText("earlier answer")).toBeTruthy();
    expect(screen.getByLabelText("1 of 6 messages used")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(ADVISOR_CHAT_KEY)!)).toMatchObject({ serverId: server.id, savedCount: 2, suggestion: "tinyApp" });
  });

  it("with a yes: 'Start a new conversation' also starts a new one on our server (the old one is archived there)", async () => {
    joinThisBrowser();
    renderChat();
    await flush();
    await sendMessages(1);
    await waitForCalls(2);
    const first = server!.id;
    fireEvent.click(screen.getByRole("button", { name: en.Advisor.newChat }));
    await flush();
    expect(server!.id).not.toBe(first);
    expect(server!.messages).toEqual([]);
  });

  it("'Clear all data' removes the chat from this browser", async () => {
    resetPilotClientForTests({ enabled: false });
    renderChat();
    await sendMessages(1);
    expect(localStorage.getItem(ADVISOR_CHAT_KEY)).not.toBeNull();
    userActions.clearAll();
    expect(localStorage.getItem(ADVISOR_CHAT_KEY)).toBeNull();
  });

  async function waitForCalls(posts: number) {
    for (let i = 0; i < 50 && serverCalls().filter((r) => r.method === "POST").length < posts; i++) await flush();
    await flush();
  }
});
