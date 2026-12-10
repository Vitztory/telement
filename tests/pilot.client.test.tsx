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
