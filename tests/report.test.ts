import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { analyze, type AnswerMap, type CheckIn } from "@/domain";
import { CLUSTERS, CONTENT, DIMENSIONS, EXPERIMENTS } from "@/content";
import { buildReportPayload, type ReportPayload } from "@/services/report/payload";
import { ReportPayloadSchema, SendReportRequestSchema, isValidEmail, REPORT_MAX_BYTES } from "@/services/report/schema";
import { escapeHtml, renderReport } from "@/services/report/render";
import { loadMessages } from "../messages";

type EditableMessages = Record<string, unknown> & {
  pathways: Record<string, { name?: string }>;
  Report: Record<string, string>;
};

const answers: AnswerMap = {
  flowMoments: { kind: "multi", optionIds: ["deepTalk", "teachingSomeone"] },
  causes: { kind: "multi", optionIds: ["mentalHealth", "educationAccess"] },
  energyCare: { kind: "energy", value: 5 },
  groupProject: { kind: "single", optionId: "people" },
  teamRole: { kind: "single", optionId: "glue" },
  beliefOneShot: { kind: "belief", value: 5 },
  beliefNotMyThing: { kind: "belief", value: 1 },
  contextStage: { kind: "context", optionId: "gapOrService" },
  contextBudget: { kind: "context", optionId: "free" },
  contextLocation: { kind: "context", optionId: "israel" },
};
const checkIns: CheckIn[] = [{ id: "c", experimentId: "careVolunteer", createdAt: "2026-11-01", energy: 5, ease: 4, wantMore: 5, note: "SECRET NOTE from Dana" }];
const payload = (locale = "he", regionId = "il") => buildReportPayload(analyze({ answers, checkIns }, CONTENT), locale, regionId);

/** Raw IDs that must never leak into what a person reads. */
const RAW_ID_PATTERNS = [
  /aptitude\.|passion\.|attitude\./,
  new RegExp(`\\b(${CLUSTERS.map((c) => c.id).join("|")})\\b`),
  new RegExp(`\\b(${EXPERIMENTS.map((e) => e.id).join("|")})\\b`),
  /\bundefined\b|\{[a-z]+\}/,
];

describe("report payload", () => {
  it("contains only whitelisted IDs and passes the strict schema", () => {
    const p = payload();
    expect(ReportPayloadSchema.safeParse(p).success).toBe(true);
    const json = JSON.stringify(p);
    expect(json).not.toMatch(/SECRET|Dana|note/i);
    expect(p.core.length).toBeGreaterThan(0);
    expect(p.core.every((c) => c.experimentId)).toBe(true);
    expect(JSON.stringify({ email: "a@b.co", report: p }).length).toBeLessThan(REPORT_MAX_BYTES);
  });

  it("rejects free text, unknown IDs and extra fields", () => {
    const p = payload();
    const bad = (mut: (x: ReportPayload & Record<string, unknown>) => void) => {
      const x = structuredClone(p) as ReportPayload & Record<string, unknown>;
      mut(x);
      return ReportPayloadSchema.safeParse(x).success;
    };
    expect(bad((x) => (x.core[0].clusterId = "Buy cheap watches now"))).toBe(false);
    expect(bad((x) => (x.aiReflection = "anything"))).toBe(false);
    expect(bad((x) => ((x.core[0] as Record<string, unknown>).note = "hi"))).toBe(false);
    expect(bad((x) => (x.limitingBeliefs = ["<a href=evil>"]))).toBe(false);
    expect(bad((x) => (x.core = [...x.core, ...x.core]))).toBe(false);
    expect(SendReportRequestSchema.safeParse({ email: "a@b.co", report: p, cc: "x@y.z" }).success).toBe(false);
  });
});

describe("email validation", () => {
  it("accepts one plain address", () => {
    for (const ok of ["dana@example.com", "first.last+tag@sub.domain.co.il", "a_b@x.io"]) expect(isValidEmail(ok), ok).toBe(true);
  });
  it("rejects lists, display names, header injection and junk", () => {
    for (const bad of [
      "a@b.com,c@d.com",
      "a@b.com; c@d.com",
      "Dana <dana@example.com>",
      "dana@example.com\nBcc: victim@x.com",
      "dana@example.com\r\n",
      "not-an-email",
      "a@b",
      "spaces in@example.com",
      `${"a".repeat(250)}@example.com`,
      "",
      42,
    ]) {
      expect(isValidEmail(bad), String(bad)).toBe(false);
    }
  });
});

describe("report rendering", () => {
  for (const locale of ["he", "en"] as const) {
    it(`renders ${locale} HTML + text with the right direction and no raw IDs`, async () => {
      const m = await loadMessages(locale);
      const p = payload(locale);
      const r = renderReport(p, m, { date: "1 December 2026", appUrl: "https://example.org", channel: "email" });
      const dir = locale === "he" ? "rtl" : "ltr";
      expect(r.html).toContain(`<html lang="${locale}" dir="${dir}">`);
      expect(r.html).toContain(`<body dir="${dir}"`);
      expect(r.html).toContain(`text-align:${locale === "he" ? "right" : "left"}`);
      expect(r.subject).toBe(m.Report.subject);
      const name = (m.pathways as Record<string, { name: string }>)[p.core[0].clusterId].name;
      expect(r.text).toContain(name);
      expect(r.html).toContain(escapeHtml(name));
      expect(r.text).toContain(m.Report.verify);
      expect(r.text).toContain(m.Report.aiNote);
      expect(r.text).toContain(m.Report.privacyEmail);
      for (const re of RAW_ID_PATTERNS) {
        expect(r.text, `text leaks ${re}`).not.toMatch(re);
        expect(r.html.replace(/<[^>]+>/g, " "), `html leaks ${re}`).not.toMatch(re);
      }
      expect(r.html).not.toMatch(/<script|onerror=|javascript:/i);
    });
  }

  it("uses the download privacy line for local files", async () => {
    const m = await loadMessages("en");
    const r = renderReport(payload("en", "global"), m, { date: "x", channel: "download" });
    expect(r.text).toContain(m.Report.privacyDownload);
    expect(r.text).not.toContain(m.Report.privacyEmail);
  });

  it("escapes every inserted string", async () => {
    const m = structuredClone(await loadMessages("en")) as EditableMessages;
    m.pathways[payload("en").core[0].clusterId].name = `<img src=x onerror=alert(1)>`;
    m.Report.title = `"quoted" & <b>bold</b>`;
    const r = renderReport(payload("en"), m, { date: "x", channel: "email" });
    expect(r.html).not.toContain("<img src=x");
    expect(r.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(r.html).toContain("&quot;quoted&quot; &amp; &lt;b&gt;bold&lt;/b&gt;");
    expect(escapeHtml(`<>&"'`)).toBe("&lt;&gt;&amp;&quot;&#39;");
  });

  it("never prints a raw ID even if a translation is missing", async () => {
    const m = structuredClone(await loadMessages("en")) as EditableMessages;
    delete m.pathways[payload("en").core[0].clusterId];
    const r = renderReport(payload("en"), m, { date: "x", channel: "email" });
    expect(r.text).not.toMatch(RAW_ID_PATTERNS[1]);
    expect(DIMENSIONS.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// API route (Resend sender mocked: no network)
// ---------------------------------------------------------------------------

const senderMock = vi.hoisted(() => ({ sendReportEmail: vi.fn() }));
vi.mock("@/services/report/server/sender", () => senderMock);

describe("POST /api/send-report", () => {
  let ipCounter = 0;
  const call = async (body: unknown, ip = `10.1.0.${++ipCounter}`, raw = false) => {
    const { POST } = await import("@/app/api/send-report/route");
    return POST(new Request("http://x/api/send-report", { method: "POST", body: raw ? (body as string) : JSON.stringify(body), headers: { "x-forwarded-for": ip } }));
  };
  const good = () => ({ email: "  tester@example.com ", report: payload() });

  beforeEach(async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Element Compass <report@example.org>");
    senderMock.sendReportEmail.mockReset().mockResolvedValue({ ok: true });
    const { perIpLimiter, perRecipientLimiter, globalLimiter } = await import("@/services/report/server/limits");
    perIpLimiter.reset();
    perRecipientLimiter.reset();
    globalLimiter.reset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reports 'unavailable' (and GET enabled=false) when email isn't configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await (await call(good())).json()).toEqual({ status: "unavailable" });
    const { GET } = await import("@/app/api/send-report/route");
    expect(await (await GET()).json()).toEqual({ enabled: false });
    expect(senderMock.sendReportEmail).not.toHaveBeenCalled();
  });

  it("sends one templated email to the trimmed address", async () => {
    const res = await call(good());
    expect(await res.json()).toEqual({ status: "sent" });
    expect(senderMock.sendReportEmail).toHaveBeenCalledTimes(1);
    const [msg] = senderMock.sendReportEmail.mock.calls[0];
    expect(msg.to).toBe("tester@example.com");
    expect(msg.html).toContain('dir="rtl"');
    expect(msg.text.length).toBeGreaterThan(100);
    expect(Object.keys(msg).sort()).toEqual(["html", "subject", "text", "to"]);
  });

  it("rejects invalid emails, bad JSON, unknown fields and oversized payloads", async () => {
    expect((await call({ ...good(), email: "a@b.com,c@d.com" })).status).toBe(400);
    expect((await call({ ...good(), email: "x@y.com\nBcc: z@w.com" })).status).toBe(400);
    expect((await call("{oops", undefined, true)).status).toBe(400);
    expect((await call({ ...good(), message: "Buy now" })).status).toBe(400);
    expect((await call("x".repeat(REPORT_MAX_BYTES + 1), undefined, true)).status).toBe(413);
    expect(senderMock.sendReportEmail).not.toHaveBeenCalled();
  });

  it("silently drops honeypot submissions", async () => {
    const res = await call({ ...good(), website: "http://spam.example" });
    expect(await res.json()).toEqual({ status: "sent" });
    expect(senderMock.sendReportEmail).not.toHaveBeenCalled();
  });

  it("rate-limits per IP (3 per 10 minutes)", async () => {
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await call(good(), "203.0.113.7")).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    expect(senderMock.sendReportEmail).toHaveBeenCalledTimes(3);
  });

  it("enforces a global hourly cap across all IPs", async () => {
    const results = [];
    for (let i = 0; i < 52; i++) results.push((await call({ ...good(), email: `tester${i}@example.com` }, `198.51.100.${i}`)).status);
    expect(results.filter((s) => s === 200)).toHaveLength(50);
    expect(results.slice(50)).toEqual([429, 429]);
  });

  it("rate-limits per recipient (3 per 24 hours), whatever the IP and however the address is written", async () => {
    const statuses = [];
    for (const [i, email] of ["a.person@example.com", "A.Person@Example.com", " a.person@example.com ", "a.person@example.com"].entries()) {
      statuses.push((await call({ ...good(), email }, `192.0.2.${i}`)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect((await call({ ...good(), email: "someone.else@example.com" }, "192.0.2.9")).status).toBe(200);
  });

  it("the recipient key can't be read back as the address", async () => {
    const { recipientKey } = await import("@/services/report/server/limits");
    const key = recipientKey("a.person@example.com");
    expect(key).toBe(recipientKey(" A.Person@Example.com "));
    expect(key).not.toMatch(/person|example/i);
  });

  it("uses the Hebrew subject and links back to telement.me when APP_URL isn't set", async () => {
    vi.stubEnv("APP_URL", "");
    await call({ ...good(), report: payload("he") });
    const [msg] = senderMock.sendReportEmail.mock.calls[0];
    expect(msg.subject).toBe("הסיכום שלך ממצפן האלמנט");
    expect(msg.html).toContain('href="https://telement.me"');
    expect(msg.text).toContain("https://telement.me");
  });

  it("maps provider failures to 'error' without crashing", async () => {
    senderMock.sendReportEmail.mockResolvedValue({ ok: false });
    const res = await call(good());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ status: "error" });
  });
});

describe("privacy and i18n", () => {
  const ui = (l: string) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "messages", l, "ui.json"), "utf8"));

  it("has every Report key in both languages", () => {
    expect(Object.keys(ui("he").Report).sort()).toEqual(Object.keys(ui("en").Report).sort());
  });

  it("privacy copy is truthful: local by default, server only for 18+ pilot participants, report address never saved", () => {
    const en = ui("en"), he = ui("he");
    expect(en.Footer.privacy).toMatch(/By default.*stay in this browser/);
    expect(en.Footer.privacy).toMatch(/18 or older and choose to join the pilot/);
    expect(en.Footer.privacy).toMatch(/never save the address you email a report to/);
    expect(he.Footer.privacy).toMatch(/כברירת מחדל/);
    expect(he.Footer.privacy).toMatch(/פיילוט \(מגיל 18\)/);
    expect(he.Footer.privacy).toMatch(/דוח במייל אנחנו לא שומרים/);
    for (const m of [en, he]) expect(m.Data.body).toMatch(/pilot|פיילוט/);
    expect(en.Data.body).toMatch(/check-in notes stay here/);
    expect(he.Data.body).toMatch(/ההערות בצ'ק־אין נשארות כאן/);
    expect(en.Journey.beatPrivacy).toMatch(/only if you joined the pilot/);
    expect(he.Journey.beatPrivacy).toMatch(/רק אם הצטרפת לפיילוט/);
    // Old absolute promises that are no longer true for pilot participants are gone.
    const all = JSON.stringify(en) + JSON.stringify(he);
    for (const stale of ["Everything stays with you", "Nothing you notice here is saved or sent", "הכול נשמר אצלך, בדפדפן הזה", "שום דבר ממה ששמת לב אליו כאן לא נשמר"]) expect(all).not.toContain(stale);
  });

  it("consent copy names the age limit, what is stored and the follow-up contact", () => {
    for (const l of ["en", "he"]) {
      const p = ui(l).Pilot;
      expect(p.adult).toMatch(/18/);
      expect(p.agree).toMatch(/contact|לפנות/);
      expect(p.keep).toMatch(/12/);
      expect(p.neverNotes.length).toBeGreaterThan(5);
    }
  });

  it("the report links to the privacy page when the app URL is known", async () => {
    const m = await loadMessages("en");
    const r = renderReport(payload("en"), m, { date: "1 December 2026", appUrl: "https://example.org/", channel: "email" });
    expect(r.text).toContain("https://example.org/en/privacy");
    expect(r.html).toContain("https://example.org/en/privacy");
  });

  it("the client never persists the email address", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "components", "profile", "EmailReport.tsx"), "utf8");
    expect(src).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    for (const f of ["route.ts"]) {
      const route = fs.readFileSync(path.join(__dirname, "..", "src", "app", "api", "send-report", f), "utf8");
      expect(route).not.toMatch(/console\.(log|info|error)\([^)]*email/);
    }
  });
});
