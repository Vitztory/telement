import { headers } from "next/headers";
import { adminConfig, isAdminCookieHeader } from "@/services/pilot/server/auth";
import { loadAdminData } from "@/services/pilot/server/admin-data";
import { getPilotStore } from "@/services/pilot/server/store";
import { feedbackRows, sessionRows, summary } from "@/services/pilot/server/export";
import { RETENTION_DAYS } from "@/services/pilot/constants";
import { AdminLogin, AdminLogout } from "./AdminLogin";
import Link from "next/link";

export const dynamic = "force-dynamic";
/** Room for the 10 s connect timeout and the 12 s data limit, so the page always answers. */
export const maxDuration = 30;

const RATING_LABEL: Record<string, string> = { spotOn: "Spot on", close: "Close", notMe: "Didn't fit" };

const COLUMNS = ["session_started", "first_name", "phone", "email", "age", "locale", "answered_count", "completed_at", "top_aptitudes", "top_passions", "core_pathways", "beat", "swaps", "finish_cta"] as const;

/** Internal pilot dashboard: totals, recent sessions and CSV/JSON export. Password-protected (see README). */
export default async function AdminPage() {
  if (!adminConfig().enabled) return <AdminLogin />;
  // The raw header, not cookies().get(): an older ec_admin can be sent next to the current one, and any valid one counts.
  if (!isAdminCookieHeader((await headers()).get("cookie"))) return <AdminLogin />;

  const store = await getPilotStore();
  if (!store) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <h1 className="text-2xl font-bold">Pilot admin</h1>
        <p className="mt-3 text-ink-soft">No database configured. Set DATABASE_URL on the server to turn the pilot on.</p>
      </main>
    );
  }
  const loaded = await loadAdminData(store);
  if (!loaded.ok) return <DataError step={loaded.step} reason={loaded.reason} />;
  const { data } = loaded;
  const stats = summary(data, loaded.deletions);
  const rows = sessionRows(data)
    .sort((a, b) => b.session_started.localeCompare(a.session_started))
    .slice(0, 100);
  const feedback = feedbackRows(data).slice(0, 50);

  const tiles: [string, number | string][] = [
    ["Participants", stats.participants],
    ["With contact details", stats.withContact],
    ["Sessions", stats.sessions],
    ["Finished Discover", stats.completedSessions],
    ["Experiments started", stats.experimentsStarted],
    ["Swaps", stats.swaps],
    ["Hunches: spot on / close / not me", `${stats.reactions.spotOn} / ${stats.reactions.close} / ${stats.reactions.notMe}`],
    ["Real-world check: done / later / skipped", `${stats.beats.done} / ${stats.beats.later} / ${stats.beats.skipped}`],
    ["Deletions", stats.deletions],
    ["Feedback", stats.feedback],
    ["Feedback ratings: spot on / close / didn't fit", `${stats.feedbackRatings.spotOn} / ${stats.feedbackRatings.close} / ${stats.feedbackRatings.notMe}`],
    ["Feedback from pilot participants", `${stats.feedbackLinked} of ${stats.feedback}`],
    ["Advisor chats (participants)", `${stats.advisorConversations} (${stats.advisorParticipants})`],
    ["Advisor messages", stats.advisorMessages],
    ["Advisor suggestions: adopted / made", `${stats.advisorAdopted} / ${stats.advisorSuggested}`],
  ];
  const link = "inline-flex min-h-9 items-center rounded-full bg-brand px-4 text-sm font-semibold text-on-brand";

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Pilot admin</h1>
          <p className="text-sm text-ink-soft">Personal data. Handle with care. Data older than {RETENTION_DAYS} days is deleted automatically.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* File downloads from API routes, not page navigation, so plain links are right here. */}
          <a className={link} href="/api/admin/export?format=csv" download>
            Export CSV
          </a>
          <a className={link} href="/api/admin/export?format=json" download>
            Export JSON
          </a>
          <a className={link} href="/api/admin/export?format=csv&dataset=feedback" download>
            Export feedback CSV
          </a>
          <a className={link} href="/api/admin/export?format=csv&dataset=advisor" download>
            Export advisor CSV
          </a>
          <AdminLogout />
        </div>
      </header>

      <dl className="grid gap-3 sm:grid-cols-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line bg-card p-4">
            <dt className="text-xs text-ink-soft">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="latest-feedback">
        <h2 id="latest-feedback" className="mb-3 text-lg font-bold">
          Latest feedback ({feedback.length}
          {stats.feedback > feedback.length ? ` of ${stats.feedback}` : ""})
        </h2>
        {feedback.length === 0 ? (
          <p className="text-sm text-ink-soft">No feedback yet.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {feedback.map((f) => (
              <li key={f.feedback_id} className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
                  <time dateTime={f.created_at}>{f.created_at.slice(0, 16).replace("T", " ")} UTC</time>
                  <span>{f.locale}</span>
                  <span>
                    {f.participant_id ? (f.first_name ? `${f.first_name} (pilot)` : "Pilot participant, no contact yet") : "Anonymous (not in the pilot)"}
                  </span>
                  {f.session_id && <span title={f.session_id}>session {f.session_id.slice(0, 8)}</span>}
                  {f.clarity_rating && (
                    <span className="rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-ink">{RATING_LABEL[f.clarity_rating] ?? f.clarity_rating}</span>
                  )}
                </div>
                <dl className="space-y-1.5">
                  {(
                    [
                      ["Clearest / most accurate", f.what_worked],
                      ["Where it missed", f.what_missed],
                      ["One change", f.one_change],
                      ["Note", f.free_note],
                    ] as const
                  )
                    .filter(([, v]) => v)
                    .map(([label, v]) => (
                      <div key={label}>
                        <dt className="text-xs font-semibold text-ink-soft">{label}</dt>
                        <dd className="whitespace-pre-wrap break-words" dir="auto">
                          {v}
                        </dd>
                      </div>
                    ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">Latest sessions ({rows.length})</h2>
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-sunken">
              <tr>
                <th scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                  participant
                </th>
                {COLUMNS.map((c) => (
                  <th key={c} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                    {c.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.session_id} className="border-t border-line align-top">
                  <td className="px-3 py-2">
                    <Link href={`/admin/p/${r.participant_id}`} className="font-semibold text-brand underline underline-offset-2">
                      Open<span className="sr-only"> participant {r.first_name || r.participant_id.slice(0, 8)}</span>
                    </Link>
                  </td>
                  {COLUMNS.map((c) => (
                    <td key={c} className="max-w-[16rem] px-3 py-2" dir="auto">
                      {String(r[c] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

/** Shown instead of the dashboard when the database is slow or failing, with the step and reason (also in the server log). */
function DataError({ step, reason }: { step: string; reason: string }) {
  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6">
      <h1 className="text-2xl font-bold">Pilot admin</h1>
      <p className="font-semibold text-danger">Can&apos;t load pilot data from the database right now.</p>
      <p className="text-sm text-ink-soft">
        Step: <code>{step}</code>. Reason: <code className="break-words">{reason}</code>
      </p>
      <p className="text-sm text-ink-soft">Reload to try again. If it keeps happening, check that the Supabase project is running and that DATABASE_URL is the Transaction pooler URI.</p>
      <AdminLogout />
    </main>
  );
}
