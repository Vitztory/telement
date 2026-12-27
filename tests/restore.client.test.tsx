// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { loadMessages } from "../messages";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));

import { RestoreView } from "@/components/pilot/RestoreView";
import { RestoreRequest } from "@/components/pilot/RestoreRequest";
import { resetPilotClientForTests } from "@/state/pilotStore";
import { userActions } from "@/state/userStore";
import { profileRepository } from "@/services/storage";
import { ADVISOR_CHAT_KEY } from "@/state/advisorChatStore";
import { snapshotToState, tokenFromHash } from "@/services/pilot/restore";
import type { RestoreSnapshot } from "@/services/pilot/schema";

type Msgs = Awaited<ReturnType<typeof loadMessages>>;
let en: Msgs;
let he: Msgs;
beforeAll(async () => {
  [en, he] = await Promise.all([loadMessages("en"), loadMessages("he")]);
});

const TOKEN = "A".repeat(20) + "b_c-" + "9".repeat(19);
const SNAPSHOT: RestoreSnapshot = {
  answers: { energyCare: { kind: "energy", value: 5 } },
  regionId: "il",
  experiments: [{ experimentId: "careVolunteer", clusterId: "healthCare", status: "completed", startedAt: "2026-12-01T10:00:00.000Z" }],
  checkIns: [{ id: "restored-7", experimentId: "careVolunteer", createdAt: "2026-12-08T10:00:00.000Z", energy: 5, ease: 4, wantMore: 3 }],
  hypotheses: [{ checkpoint: "flow", id: "passion:passion.healthWellbeing", reaction: "spotOn" }],
  beat: "done",
  contact: true,
};

type Req = { url: string; method: string; body: unknown };
let reqs: Req[];
let verifyStatus: number;
beforeEach(() => {
  localStorage.clear();
  reqs = [];
  verifyStatus = 200;
  resetPilotClientForTests({ enabled: true });
  userActions.clearAll();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      reqs.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : undefined });
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
      if (url === "/api/pilot/restore/verify") return verifyStatus === 200 ? json({ status: "ok" }) : json({ status: "invalid", reason: "invalidLink" }, verifyStatus);
      if (url === "/api/pilot/sync") return json({ status: "ok", snapshot: SNAPSHOT });
      if (url === "/api/pilot/restore/request") return json({ status: "ok" });
      return json({ status: "ok" });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function renderWith(ui: ReactNode, locale: "en" | "he" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : he}>
      {ui}
    </NextIntlClientProvider>,
  );
}
const open = (hash: string) => window.history.replaceState(null, "", `/en/restore${hash}`);

describe("restore page (/restore#t=...)", () => {
  it("clears the token from the address bar at once, and uses nothing until the button is pressed", async () => {
    open(`#t=${TOKEN}`);
    renderWith(<RestoreView />);
    const button = await screen.findByRole("button", { name: en.Restore.confirm });
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/en/restore");
    expect(reqs).toEqual([]); // opening the link (as a scanner would) spends nothing
    expect(button).toBeTruthy();
  });

  it("happy path: confirm → verify (POST) → read the server copy → this browser holds the pilot data", async () => {
    localStorage.setItem(ADVISOR_CHAT_KEY, JSON.stringify({ v: 1, localId: "x", messages: [{ role: "user", text: "old" }], suggestion: null, serverId: null, savedCount: 0, updatedAt: "" }));
    open(`#t=${TOKEN}`);
    renderWith(<RestoreView />);
    fireEvent.click(await screen.findByRole("button", { name: en.Restore.confirm }));
    expect(await screen.findByText(en.Restore.done)).toBeTruthy();
    expect(reqs.map((r) => `${r.method} ${r.url}`)).toEqual(["POST /api/pilot/restore/verify", "GET /api/pilot/sync"]);
    expect(reqs[0].body).toEqual({ t: TOKEN });
    const saved = profileRepository.load()!;
    expect(saved.answers).toEqual(SNAPSHOT.answers);
    expect(saved.experiments).toEqual([{ experimentId: "careVolunteer", clusterId: "healthCare", status: "completed", startedAt: "2026-12-01T10:00:00.000Z" }]);
    expect(saved.regionId).toBe("il");
    expect(JSON.parse(localStorage.getItem("element-compass:pilot")!)).toMatchObject({ status: "joined", contact: true });
    expect(localStorage.getItem(ADVISOR_CHAT_KEY)).toBeNull(); // the saved conversation, if any, comes from the server
    expect(screen.getByRole("link", { name: en.Restore.toProfile }).getAttribute("href")).toBe("/profile");
  });

  it("warns before replacing answers or experiments already in this browser", async () => {
    userActions.setAnswer("energyCare", { kind: "energy", value: 2 });
    open(`#t=${TOKEN}`);
    renderWith(<RestoreView />);
    expect(await screen.findByText(en.Restore.replaceWarning)).toBeTruthy();
  });

  it("a used or expired link: explains, offers a new one, and changes nothing here", async () => {
    verifyStatus = 400;
    userActions.setAnswer("energyCare", { kind: "energy", value: 2 });
    open(`#t=${TOKEN}`);
    renderWith(<RestoreView />);
    fireEvent.click(await screen.findByRole("button", { name: en.Restore.confirm }));
    expect(await screen.findByText(en.Restore.invalidLink)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.Pilot.restoreSend })).toBeTruthy(); // a new link can be requested right here
    expect(reqs.map((r) => r.url)).toEqual(["/api/pilot/restore/verify"]);
    expect(profileRepository.load()!.answers).toEqual({ energyCare: { kind: "energy", value: 2 } });
    expect(localStorage.getItem("element-compass:pilot")).toBeNull();
  });

  it("no token in the address (e.g. from the consent screen): offers to email a link, without calling anything", async () => {
    open("");
    renderWith(<RestoreView />);
    expect(await screen.findByRole("heading", { level: 2, name: en.Pilot.restoreTitle })).toBeTruthy();
    expect(screen.getByLabelText(en.Pilot.restoreEmail)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.Restore.confirm })).toBeNull();
    expect(reqs).toEqual([]);
  });

  it("Hebrew: the page and its buttons read naturally, with no slash forms", async () => {
    open(`#t=${TOKEN}`);
    renderWith(<RestoreView />, "he");
    const button = await screen.findByRole("button", { name: he.Restore.confirm });
    expect(button.textContent).toBe("לפתוח את המידע שלי כאן");
    expect(document.body.textContent).not.toMatch(/[\u0590-\u05ff]\/[\u0590-\u05ff]/);
  });
});

describe("'In the pilot on another device?' (send a link)", () => {
  it("sends the address and shows the same message whatever the answer means", async () => {
    renderWith(<RestoreRequest />);
    fireEvent.change(screen.getByLabelText(en.Pilot.restoreEmail), { target: { value: " dana@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: en.Pilot.restoreSend }));
    expect(await screen.findByText(en.Pilot.restoreSent)).toBeTruthy();
    expect(reqs).toEqual([{ url: "/api/pilot/restore/request", method: "POST", body: { email: "dana@example.com", locale: "en" } }]);
    expect((screen.getByLabelText(en.Pilot.restoreEmail) as HTMLInputElement).value).toBe("");
    expect(JSON.stringify({ ...localStorage })).not.toContain("dana@example.com");
  });
});

describe("helpers", () => {
  it("tokenFromHash accepts only a well-formed #t=", () => {
    expect(tokenFromHash(`#t=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash("#t=short")).toBeNull();
    expect(tokenFromHash(`#x=${TOKEN}`)).toBeNull();
    expect(tokenFromHash("")).toBeNull();
  });

  it("snapshotToState rebuilds local state (check-ins without notes, which never left the browser)", () => {
    const s = snapshotToState(SNAPSHOT, new Date("2026-12-20T00:00:00Z"));
    expect(s).toMatchObject({ version: 1, answers: SNAPSHOT.answers, regionId: "il", beat: "done", hypotheses: SNAPSHOT.hypotheses });
    expect(s.checkIns[0]).not.toHaveProperty("note");
  });
});
