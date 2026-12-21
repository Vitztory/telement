// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { loadMessages } from "../messages";
import { CONSENT_VERSION } from "@/services/pilot/constants";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));

import { PilotConsent } from "@/components/pilot/PilotConsent";
import { PilotContact } from "@/components/pilot/PilotContact";
import { RestoreScreen } from "@/components/pilot/RestoreScreen";
import { profileRepository } from "@/services/storage";
import { logPilotEvent, pilotActions, resetPilotClientForTests, syncNow, usePilot } from "@/state/pilotStore";
import { userActions } from "@/state/userStore";

let messages: Record<string, unknown>;
beforeAll(async () => {
  messages = (await loadMessages("en")) as Record<string, unknown>;
});

type Call = { url: string; method: string; body?: Record<string, unknown> };
let calls: Call[];
let respond: (c: Call) => { status: number; body: unknown };
beforeEach(() => {
  localStorage.clear();
  calls = [];
  respond = () => ({ status: 200, body: { status: "ok" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const c: Call = { url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(c);
      const r = respond(c);
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }),
  );
  resetPilotClientForTests({ enabled: true });
  userActions.clearAll();
  calls = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ui = (node: ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {node}
    </NextIntlClientProvider>,
  );
const syncCalls = () => calls.filter((c) => c.url === "/api/pilot/sync");
const joinNow = async () => {
  await act(() => pilotActions.join("en"));
  calls = [];
};

describe("nothing leaves the browser without opting in", () => {
  it("before choosing, and after 'Continue privately', events are not queued or sent", async () => {
    userActions.setAnswer("energyCare", { kind: "energy", value: 4 });
    pilotActions.continuePrivately();
    userActions.setAnswer("energyCare", { kind: "energy", value: 5 });
    logPilotEvent({ type: "finish" });
    await syncNow();
    expect(calls).toEqual([]);
    expect(localStorage.getItem("element-compass:pilot:queue")).toBeNull();
  });

  it("Join stays disabled until both boxes are ticked; 'Continue privately' sends nothing", async () => {
    ui(<PilotConsent />);
    const join = screen.getByRole("button", { name: "Join the pilot" }) as HTMLButtonElement;
    expect(join.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("I'm 18 or older"));
    expect(join.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/I agree that my data is saved/));
    expect(join.disabled).toBe(false);
    expect(screen.getByRole("link", { name: "The full privacy page" }).getAttribute("href")).toBe("/privacy");
    fireEvent.click(screen.getByRole("button", { name: "Continue privately" }));
    expect(calls).toEqual([]);
    expect(JSON.parse(localStorage.getItem("element-compass:pilot")!)).toEqual({ status: "private" });
  });

  it("joining sends explicit consent, then the answers given so far", async () => {
    userActions.setAnswer("energyCare", { kind: "energy", value: 4 });
    ui(<PilotConsent />);
    fireEvent.click(screen.getByLabelText("I'm 18 or older"));
    fireEvent.click(screen.getByLabelText(/I agree that my data is saved/));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Join the pilot" })));
    await waitFor(() => expect(syncCalls()).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: "/api/pilot/join", method: "POST", body: { consent: true, adult: true, consentVersion: CONSENT_VERSION, locale: "en" } });
    expect(syncCalls()[0].body).toMatchObject({ answers: { energyCare: { kind: "energy", value: 4 } }, events: [] });
  });

  it("shows an error and stays undecided when joining fails", async () => {
    respond = () => ({ status: 503, body: { status: "disabled" } });
    ui(<PilotConsent />);
    fireEvent.click(screen.getByLabelText("I'm 18 or older"));
    fireEvent.click(screen.getByLabelText(/I agree that my data is saved/));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Join the pilot" })));
    expect(await screen.findByText(/Couldn't join right now/)).toBeTruthy();
    expect(localStorage.getItem("element-compass:pilot")).toBeNull();
  });
});

describe("pilot participants: journey events", () => {
  it("batches events after a short pause; check-in notes are never sent", async () => {
    await joinNow();
    vi.useFakeTimers();
    userActions.setAnswer("energyCare", { kind: "energy", value: 5 });
    userActions.setHypothesisReaction("flow", "passion:passion.healthWellbeing", "spotOn");
    userActions.setBeat("later");
    userActions.addExperiment("careVolunteer", "healthCare");
    userActions.addCheckIn({ experimentId: "careVolunteer", energy: 5, ease: 4, wantMore: 3, note: "PRIVATE NOTE" });
    expect(syncCalls()).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600);
    });
    expect(syncCalls()).toHaveLength(1);
    const body = syncCalls()[0].body!;
    expect((body.events as { type: string }[]).map((e) => e.type)).toEqual(["answer", "hypothesis", "beat", "experiment", "checkIn"]);
    expect(JSON.stringify(body)).not.toContain("PRIVATE NOTE");
    expect(localStorage.getItem("element-compass:pilot:queue")).toBeNull();
  });

  it("'Start over' and 'Clear this device' log a restart (a new session on the server)", async () => {
    await joinNow();
    userActions.resetAnswers();
    userActions.clearAll();
    await act(() => syncNow());
    expect((syncCalls()[0].body!.events as { type: string }[]).map((e) => e.type)).toEqual(["restart", "restart"]);
  });

  it("if the server no longer knows this device, it asks for consent again", async () => {
    await joinNow();
    respond = () => ({ status: 401, body: { status: "notJoined" } });
    logPilotEvent({ type: "finish" });
    await act(() => syncNow());
    expect(localStorage.getItem("element-compass:pilot")).toBeNull();
  });

  it("reconciles with the server on load: a deleted participant is asked again", async () => {
    localStorage.setItem("element-compass:pilot", JSON.stringify({ status: "joined", consentVersion: CONSENT_VERSION, contact: true }));
    resetPilotClientForTests();
    respond = (c) => (c.url === "/api/pilot" ? { status: 200, body: { enabled: true, joined: false, contact: false } } : { status: 200, body: {} });
    let seen: ReturnType<typeof usePilot> | null = null;
    function Probe() {
      seen = usePilot();
      return null;
    }
    ui(<Probe />);
    await waitFor(() => expect(seen?.enabled).toBe(true));
    expect(seen!.choice).toBeNull();
  });

  it("an old consent version counts as not decided", () => {
    localStorage.setItem("element-compass:pilot", JSON.stringify({ status: "joined", consentVersion: "2020-01-01" }));
    resetPilotClientForTests({ enabled: true });
    logPilotEvent({ type: "finish" });
    expect(localStorage.getItem("element-compass:pilot:queue")).toBeNull();
  });
});

describe("contact details and deletion", () => {
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("asks for a first name, age and WhatsApp or email before sending anything", async () => {
    await joinNow();
    const onDone = vi.fn();
    ui(<PilotContact onDone={onDone} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save and see my results" })));
    expect(screen.getByText("Please add your first name.")).toBeTruthy();
    expect(screen.getByText(/Add a WhatsApp number or an email/)).toBeTruthy();
    expect(screen.getByLabelText("First name").getAttribute("aria-invalid")).toBe("true");
    expect(calls).toEqual([]);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("saves valid details and marks contact as done", async () => {
    await joinNow();
    const onDone = vi.fn();
    ui(<PilotContact onDone={onDone} />);
    fill("First name", "Dana");
    fill("Age", "21");
    fill("WhatsApp number", "050-1234567");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save and see my results" })));
    expect(calls[0]).toMatchObject({ url: "/api/pilot/contact", body: { firstName: "Dana", phone: "050-1234567", email: "", age: 21 } });
    expect(onDone).toHaveBeenCalledWith("saved");
    expect(JSON.parse(localStorage.getItem("element-compass:pilot")!).contact).toBe(true);
  });

  it("shows server-side validation errors", async () => {
    await joinNow();
    respond = () => ({ status: 400, body: { status: "invalid", errors: ["email"] } });
    ui(<PilotContact onDone={vi.fn()} />);
    fill("First name", "Dana");
    fill("Age", "21");
    fill("Email", "dana@x");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save and see my results" })));
    expect(screen.getByText("That email address doesn't look right.")).toBeTruthy();
  });

  it("under 18: never sends the details, deletes the server data and continues privately", async () => {
    await joinNow();
    const onDone = vi.fn();
    ui(<PilotContact onDone={onDone} />);
    fill("First name", "Noa");
    fill("Age", "16");
    fill("Email", "noa@example.com");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save and see my results" })));
    expect(calls).toEqual([{ url: "/api/pilot/me?reason=underage", method: "DELETE", body: undefined }]);
    expect(onDone).toHaveBeenCalledWith("underage");
    expect(JSON.parse(localStorage.getItem("element-compass:pilot")!)).toEqual({ status: "private" });
  });

  it("'Leave the pilot' deletes server data after confirming", async () => {
    await joinNow();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onDone = vi.fn();
    ui(<PilotContact onDone={onDone} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave the pilot and see my results" })));
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(["DELETE /api/pilot/me"]);
    expect(onDone).toHaveBeenCalledWith("left");
    logPilotEvent({ type: "finish" });
    expect(localStorage.getItem("element-compass:pilot:queue")).toBeNull();
  });
});

describe("Discover gate", () => {
  it("asks once before Discover while the pilot runs, and not at all when it's off or already decided", async () => {
    const { DiscoverFlow } = await import("@/components/discover/DiscoverFlow");
    const r = ui(<DiscoverFlow />);
    expect(screen.getByRole("heading", { name: "Want to help us test Element Compass?" })).toBeTruthy();
    act(() => pilotActions.continuePrivately());
    expect(screen.queryByRole("heading", { name: "Want to help us test Element Compass?" })).toBeNull();
    r.unmount();

    localStorage.removeItem("element-compass:pilot");
    resetPilotClientForTests({ enabled: false });
    ui(<DiscoverFlow />);
    expect(screen.queryByRole("heading", { name: "Want to help us test Element Compass?" })).toBeNull();
  });
});

describe("pilot feedback form", () => {
  const send = () => screen.getByRole("button", { name: "Send feedback" });

  it("asks for at least a rating or one answer before sending", async () => {
    const { FeedbackForm } = await import("@/components/pilot/FeedbackForm");
    ui(<FeedbackForm />);
    expect(screen.getByRole("heading", { name: /How's it going so far/ })).toBeTruthy();
    await act(async () => fireEvent.click(send()));
    expect(screen.getByText("Pick a rating or write something in one of the fields.")).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("sends the rating and answers, then shows the thank-you instead of the form (no double send)", async () => {
    const { FeedbackForm } = await import("@/components/pilot/FeedbackForm");
    let release: () => void = () => {};
    respond = () => ({ status: 200, body: { status: "ok", linked: false } });
    const gate = new Promise<void>((r) => (release = r));
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => (await gate, realFetch(url, init))));
    ui(<FeedbackForm />);
    const pill = screen.getByRole("button", { name: "In the right direction" });
    fireEvent.click(pill);
    expect(pill.getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByLabelText("Where did the questions or suggestions miss you?"), { target: { value: "  The tradeoffs  " } });
    fireEvent.click(send());
    fireEvent.click(screen.getByRole("button", { name: "Sending…" }));
    await act(async () => release());
    expect(await screen.findByText("Thanks! Your feedback is saved and will help us improve the pilot.")).toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: "/api/pilot/feedback", method: "POST", body: { locale: "en", clarityRating: "close", whatWorked: "", whatMissed: "  The tradeoffs  ", oneChange: "", freeNote: "" } });
    expect(screen.queryByRole("button", { name: "Send feedback" })).toBeNull();
  });

  it("a second tap on the same pill clears the rating", async () => {
    const { FeedbackForm } = await import("@/components/pilot/FeedbackForm");
    ui(<FeedbackForm />);
    const pill = screen.getByRole("button", { name: "Spot on" });
    fireEvent.click(pill);
    fireEvent.click(pill);
    expect(pill.getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps the answers and explains when sending fails", async () => {
    const { FeedbackForm } = await import("@/components/pilot/FeedbackForm");
    respond = () => ({ status: 429, body: { status: "rateLimited" } });
    ui(<FeedbackForm />);
    fireEvent.change(screen.getByLabelText("What felt clearest or most accurate?"), { target: { value: "Chapter 1" } });
    await act(async () => fireEvent.click(send()));
    expect(screen.getByText(/try again in a few minutes/)).toBeTruthy();
    expect((screen.getByLabelText("What felt clearest or most accurate?") as HTMLTextAreaElement).value).toBe("Chapter 1");
  });

  it("tells pilot participants it's linked to their data, and everyone else that it's anonymous", async () => {
    const { FeedbackForm } = await import("@/components/pilot/FeedbackForm");
    const r = ui(<FeedbackForm />);
    expect(screen.getByText(/without anything that identifies you/)).toBeTruthy();
    r.unmount();
    await joinNow();
    ui(<FeedbackForm />);
    expect(screen.getByText(/linked to your pilot data/)).toBeTruthy();
  });

  it("the footer link opens it in a dialog, and nothing shows while the pilot is off", async () => {
    const { FeedbackTrigger } = await import("@/components/pilot/FeedbackDialog");
    const r = ui(<FeedbackTrigger />);
    fireEvent.click(screen.getByRole("button", { name: "Send pilot feedback" }));
    const dialog = await screen.findByRole("dialog", { name: "Pilot feedback", hidden: true });
    expect(dialog.querySelector("form")).toBeTruthy();
    r.unmount();
    resetPilotClientForTests({ enabled: false });
    ui(<FeedbackTrigger />);
    expect(screen.queryByRole("button", { name: "Send pilot feedback" })).toBeNull();
  });
});

describe("feedback copy", () => {
  it("uses the agreed Hebrew wording", async () => {
    const he = (await loadMessages("he")) as { Feedback: Record<string, unknown> & { questions: Record<string, string>; ratings: Record<string, string> } };
    const f = he.Feedback;
    expect(f.title).toBe("איך החוויה עד כאן? נשמח לפידבק קצר");
    expect(f.subtitle).toBe("המשוב עוזר לנו לדייק את הכלי עבור משתתפות ומשתתפים נוספים בפיילוט.");
    expect(f.ratings).toEqual({ spotOn: "מדויק מאוד", close: "בכיוון", notMe: "פחות פגש אותי" });
    expect(f.questions).toEqual({
      whatWorked: "מה היה הכי ברור או מדויק בתהליך?",
      whatMissed: "איפה הרגשתם שהשאלות או ההצעות פחות פגשו אתכם?",
      oneChange: "אם אפשר היה לשנות דבר אחד — מה זה היה?",
    });
    expect(f.submit).toBe("שליחת פידבק");
    expect(f.thanks).toBe("תודה! הפידבק נשמר ויעזור לנו לשפר את הפיילוט.");
    expect(f.trigger).toBe("שליחת פידבק לפיילוט");
  });

  it("Hebrew feedback copy avoids gendered singular forms and slash forms", async () => {
    const he = (await loadMessages("he")) as { Feedback: unknown };
    const text = JSON.stringify(he.Feedback);
    for (const bad of [/(^|[\s"])אתה[\s,.?!]/, /תוכל/, /הרגשת[\s?,.]/, /כתבת[\s?,.]/, /שלך/, /\/ת/, /\/י/, /\/ה/])
      expect(text, String(bad)).not.toMatch(bad);
  });
});

describe("updated consent (advisor chats are now saved)", () => {
  it("participants who joined under the older text are asked once, with a note; re-joining keeps them the same participant", async () => {
    localStorage.setItem("element-compass:pilot", JSON.stringify({ status: "joined", consentVersion: "2026-12-10", contact: true }));
    resetPilotClientForTests({ enabled: true });
    respond = (c) => (c.url === "/api/pilot/join" ? { status: 200, body: { status: "ok", reconsented: true, contact: true } } : { status: 200, body: { status: "ok" } });
    ui(<PilotConsent />);
    const pilot = messages.Pilot as Record<string, string>;
    expect(screen.getByText(pilot.reconsentNote)).toBeTruthy();
    expect(screen.getByText(pilot.storeAdvisor)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("I'm 18 or older"));
    fireEvent.click(screen.getByLabelText(/I agree that my data is saved/));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Join the pilot" })));
    await waitFor(() => expect(JSON.parse(localStorage.getItem("element-compass:pilot")!)).toEqual({ status: "joined", consentVersion: CONSENT_VERSION, contact: true }));
    expect(calls[0]).toMatchObject({ url: "/api/pilot/join", body: { consentVersion: CONSENT_VERSION } });
  });
});

describe("restore on another device", () => {
  const restore = (m: Record<string, unknown>) => m.Restore as Record<string, string> & { errors: Record<string, string> };
  const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-ab";

  it("the consent screen offers a sign-in link (collapsed) when the server can send one", async () => {
    resetPilotClientForTests({ enabled: true, restore: true });
    ui(<PilotConsent />);
    const R = restore(messages);
    const toggle = screen.getByRole("button", { name: R.requestToggle });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.change(screen.getByLabelText(R.emailLabel), { target: { value: "dana@example.com" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: R.send })));
    await screen.findByText(R.sent.replace("{minutes}", "15"));
    expect(calls.at(-1)).toMatchObject({ url: "/api/pilot/restore/request", method: "POST", body: { email: "dana@example.com", locale: "en" } });
  });

  it("the link page reads the token from the fragment, removes it, and sends nothing until the button is pressed", async () => {
    window.history.replaceState(null, "", "/en/restore#t=" + TOKEN);
    respond = (c) =>
      c.url === "/api/pilot/restore"
        ? { status: 200, body: { status: "ok", data: { answers: { energyCare: { kind: "energy", value: 5 } }, hypotheses: [], experiments: [{ experimentId: "careVolunteer", clusterId: "healthCare", status: "active", startedAt: "2026-12-01T10:00:00.000Z" }], contact: true, consentVersion: CONSENT_VERSION } } }
        : { status: 200, body: { status: "ok" } };
    ui(<RestoreScreen />);
    const R = restore(messages);
    await waitFor(() => expect(window.location.hash).toBe(""));
    expect(calls).toEqual([]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: R.continue })));
    await screen.findByText(R.done);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(["POST /api/pilot/restore/verify", "GET /api/pilot/restore"]);
    expect(calls[0].body).toEqual({ token: TOKEN });
    expect(profileRepository.load()?.answers).toEqual({ energyCare: { kind: "energy", value: 5 } });
    expect(profileRepository.load()?.experiments.map((e) => e.experimentId)).toEqual(["careVolunteer"]);
    expect(JSON.parse(localStorage.getItem("element-compass:pilot")!)).toMatchObject({ status: "joined", consentVersion: CONSENT_VERSION, contact: true });
    expect(document.activeElement?.tagName).toBe("H1");
  });

  it("a used or expired link explains it and offers a new one", async () => {
    window.history.replaceState(null, "", "/en/restore#t=" + TOKEN);
    respond = () => ({ status: 400, body: { status: "invalid", reason: "expired" } });
    ui(<RestoreScreen />);
    const R = restore(messages);
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: R.continue })));
    await screen.findByText(R.expired);
    expect(screen.getByLabelText(R.emailLabel)).toBeTruthy();
    expect(profileRepository.load()?.answers ?? {}).toEqual({});
  });

  it("without a token, says so and offers a new link", async () => {
    window.history.replaceState(null, "", "/en/restore");
    ui(<RestoreScreen />);
    await screen.findByText(restore(messages).missing);
    expect(screen.queryByRole("button", { name: restore(messages).continue })).toBeNull();
  });
});

