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
