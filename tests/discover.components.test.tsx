// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { analyze, createEmptyState, type Answer, type BeatStatus, type HypothesisReaction, type UserState } from "@/domain";
import { CONTENT, QUESTIONS } from "@/content";
import { loadMessages } from "../messages";

// Navigation and the store are mocked: these tests are about the UI contract only.
const push = vi.fn();
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push }),
}));
const addExperiment = vi.fn();
vi.mock("@/state/userStore", () => ({ userActions: { addExperiment: (...a: unknown[]) => addExperiment(...a) } }));

import { QuestionInput } from "@/components/discover/QuestionInput";
import { HypothesisCheckpoint } from "@/components/discover/HypothesisCheckpoint";
import { RealWorldBeat } from "@/components/discover/RealWorldBeat";
import { FinishClimax } from "@/components/discover/FinishClimax";
import { FogMap } from "@/components/discover/FogMap";

const messages: Record<string, Record<string, unknown>> = {};
beforeAll(async () => {
  messages.en = (await loadMessages("en")) as Record<string, unknown>;
  messages.he = (await loadMessages("he")) as Record<string, unknown>;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function renderIn(locale: "en" | "he", ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <div dir={locale === "he" ? "rtl" : "ltr"} style={{ direction: locale === "he" ? "rtl" : "ltr" }}>
        {ui}
      </div>
    </NextIntlClientProvider>,
  );
}

const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;
function Controlled({ id, onAnswer }: { id: string; onAnswer?: (a: Answer | undefined) => void }) {
  const [answer, setAnswer] = useState<Answer | undefined>();
  return (
    <QuestionInput
      question={q(id)}
      answer={answer}
      onChange={(a) => {
        setAnswer(a);
        onAnswer?.(a);
      }}
    />
  );
}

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

describe("multi-select swaps instead of blocking", () => {
  it("swaps out the oldest pick at the limit, never disables options, and announces the swap", () => {
    let last: Answer | undefined;
    renderIn("en", <Controlled id="flowMoments" onAnswer={(a) => (last = a)} />);
    const boxes = screen.getAllByRole("checkbox");
    for (const i of [0, 1, 2]) fireEvent.click(boxes[i]);
    expect(boxes.filter((b) => b.getAttribute("aria-checked") === "true")).toHaveLength(3);
    for (const b of boxes) expect((b as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(boxes[3]);
    const after = screen.getAllByRole("checkbox");
    expect(after[0]).toBe(boxes[0]); // same element: swapping never remounts (keeps focus)
    const opts = q("flowMoments").kind === "multi" ? (q("flowMoments") as Extract<ReturnType<typeof q>, { kind: "multi" }>).options : [];
    expect(last).toEqual({ kind: "multi", optionIds: [opts[1].id, opts[2].id, opts[3].id] });
    expect(boxes[0].getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("status").textContent).toMatch(/^Swapped: .+ is in, .+ is out\.$/);
  });

  it("number keys follow the same swap rule", () => {
    let last: Answer | undefined;
    renderIn("he", <Controlled id="compliments" onAnswer={(a) => (last = a)} />); // up to 2
    const ids = (q("compliments") as Extract<ReturnType<typeof q>, { kind: "multi" }>).options.map((o) => o.id);
    for (const k of ["1", "2", "3"]) act(() => void fireEvent.keyDown(window, { key: k }));
    expect(last).toEqual({ kind: "multi", optionIds: [ids[1], ids[2]] });
    expect(screen.getByRole("status").textContent).toContain("החלפה:");
  });
});

describe("trade-off cards", () => {
  const swipe = (deck: HTMLElement, dx: number) => {
    fireEvent.pointerDown(deck, { pointerType: "touch", pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.pointerMove(deck, { pointerType: "touch", pointerId: 1, clientX: 200 + dx / 2, clientY: 102 });
    fireEvent.pointerMove(deck, { pointerType: "touch", pointerId: 1, clientX: 200 + dx, clientY: 102 });
    fireEvent.pointerUp(deck, { pointerType: "touch", pointerId: 1, clientX: 200 + dx, clientY: 102 });
  };

  it("swiping toward a card picks it strongly, mirrored for RTL", () => {
    let last: Answer | undefined;
    const r1 = renderIn("en", <Controlled id="peopleVsThings" onAnswer={(a) => (last = a)} />);
    swipe(screen.getByTestId("tradeoff-deck"), -90); // left = toward the first card in LTR
    expect(last).toEqual({ kind: "tradeoff", lean: -2 });
    r1.unmount();

    renderIn("he", <Controlled id="peopleVsThings" onAnswer={(a) => (last = a)} />);
    swipe(screen.getByTestId("tradeoff-deck"), -90); // left = toward the second card in RTL
    expect(last).toEqual({ kind: "tradeoff", lean: 2 });
  });

  it("a short drag does nothing, and taps and the keyboard still work", () => {
    let last: Answer | undefined;
    renderIn("en", <Controlled id="peopleVsThings" onAnswer={(a) => (last = a)} />);
    swipe(screen.getByTestId("tradeoff-deck"), -20);
    expect(last).toBeUndefined();
    const sides = within(screen.getByTestId("tradeoff-deck")).getAllByRole("button");
    // A real tap: pointer down/up on the card, then the click.
    fireEvent.pointerDown(sides[1], { pointerType: "touch", pointerId: 2, clientX: 300, clientY: 100 });
    fireEvent.pointerUp(sides[1], { pointerType: "touch", pointerId: 2, clientX: 300, clientY: 100 });
    fireEvent.click(sides[1]);
    expect(last).toEqual({ kind: "tradeoff", lean: 2 });
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(5);
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowLeft" });
    expect(last).toEqual({ kind: "tradeoff", lean: 1 });
  });
});

describe("Hypothesis Machine checkpoint", () => {
  const hypothesis = { id: "pair:aptitude.verbal+passion.artsCulture", kind: "pair" as const, dimensions: ["aptitude.verbal", "passion.artsCulture"] as const };

  function Host({ onReact }: { onReact: (r: HypothesisReaction) => void }) {
    const [reaction, setReaction] = useState<HypothesisReaction>();
    return (
      <HypothesisCheckpoint
        hypothesis={{ ...hypothesis, dimensions: [...hypothesis.dimensions] }}
        reaction={reaction}
        index={1}
        total={3}
        onReact={(r) => {
          setReaction(r);
          onReact(r);
        }}
      />
    );
  }

  it("names both dimensions and offers three reactions as a labelled radio group", () => {
    renderIn("en", <Host onReact={() => {}} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Arts & culture|Words/);
    const group = screen.getByRole("radiogroup", { name: "Does that fit?" });
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Spot on", "Close", "Not me"]);
    expect(screen.getByText("The compass has a hunch · 2 of 3")).toBeTruthy();
  });

  it("arrow keys follow reading direction and give polite feedback", () => {
    const onReact = vi.fn();
    renderIn("he", <Host onReact={onReact} />);
    const group = screen.getByRole("radiogroup");
    fireEvent.keyDown(group, { key: "ArrowLeft" }); // forward in RTL
    expect(onReact).toHaveBeenLastCalledWith("spotOn");
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(onReact).toHaveBeenLastCalledWith("close");
    expect(within(group).getByRole("radio", { name: "קרוב" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("הבנתי, נמשיך לבדוק.");
  });
});

describe("real-world beat", () => {
  it("each choice is one tap, and it says only the choice is saved, for pilot participants", () => {
    const onChoose = vi.fn<(s: BeatStatus) => void>();
    renderIn("en", <RealWorldBeat onChoose={onChoose} />);
    fireEvent.click(screen.getByRole("button", { name: "I did it" }));
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onChoose.mock.calls.map((c) => c[0])).toEqual(["done", "later", "skipped"]);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText(/Only the button you pick is saved, and only if you joined the pilot/)).toBeTruthy();
  });
});

describe("live fog map", () => {
  const bands = (el: HTMLElement) => [...el.querySelectorAll("[data-quadrant]")].map((g) => g.getAttribute("data-band"));

  it("starts fogged, clears with answers, and never shows a number", () => {
    const empty = analyze(createEmptyState(), CONTENT);
    const r = renderIn("en", <FogMap analysis={empty} />);
    expect(bands(r.container)).toEqual(["veiled", "veiled", "veiled", "veiled"]);
    r.unmount();

    const full = analyze({ ...createEmptyState(), answers: fullAnswers() }, CONTENT);
    const r2 = renderIn("he", <FogMap analysis={full} />);
    expect(bands(r2.container)).toContain("clear");
    expect(r2.container.textContent).not.toMatch(/\d/);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("המפה שלך");
  });

  it("the finish reveal lifts all the fog", () => {
    vi.useFakeTimers();
    const a = analyze({ ...createEmptyState(), answers: fullAnswers() }, CONTENT);
    const r = renderIn("en", <FogMap analysis={a} variant="hero" reveal />);
    act(() => void vi.advanceTimersByTime(400));
    expect(bands(r.container)).toEqual(["clear", "clear", "clear", "clear"]);
  });
});

describe("finish: one primary action", () => {
  it("offers exactly one primary button that starts the suggested experiment", () => {
    const state = { ...createEmptyState(), answers: fullAnswers() };
    const a = analyze(state, CONTENT);
    renderIn("en", <FinishClimax analysis={a} state={state} onBack={() => {}} onRestart={() => {}} />);
    const primary = document.querySelectorAll("[data-primary-cta]");
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toMatch(/^Start a (1|2)-week experiment/);
    fireEvent.click(primary[0]);
    expect(addExperiment).toHaveBeenCalledTimes(1);
    expect(addExperiment.mock.calls[0][1]).toBe(a.pathways.core[0].clusterId);
    expect(push).toHaveBeenCalledWith("/experiments");
  });

  it("leaves out what the person marked 'not me' from the headline", () => {
    const state0 = { ...createEmptyState(), answers: fullAnswers() };
    const a = analyze(state0, CONTENT);
    const topP = a.patterns.topPassions[0].dimension;
    const state = { ...state0, hypotheses: [{ checkpoint: "flow" as const, id: `passion:${topP}`, reaction: "notMe" as const }] };
    const { container } = renderIn("en", <FinishClimax analysis={a} state={state} onBack={() => {}} onRestart={() => {}} />);
    const names = [...container.querySelectorAll("p strong")].map((n) => n.textContent);
    expect(names).not.toContain((messages.en.dimensions as Record<string, Record<string, Record<string, string>>>).passion[topP.split(".")[1]].name);
  });

  it("falls back to pathways when there is no meeting point to test yet", () => {
    const state = createEmptyState();
    renderIn("he", <FinishClimax analysis={analyze(state, CONTENT)} state={state} onBack={() => {}} onRestart={() => {}} />);
    const primary = document.querySelectorAll("[data-primary-cta]");
    expect(primary).toHaveLength(1);
    expect(primary[0].getAttribute("href")).toBe("/pathways");
  });
});
