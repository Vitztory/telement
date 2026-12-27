import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminConfig, isAdminCookieHeader } from "@/services/pilot/server/auth";
import { loadAdminData } from "@/services/pilot/server/admin-data";
import { getPilotStore } from "@/services/pilot/server/store";
import { advisorRows, sessionRows } from "@/services/pilot/server/export";
import { AdminLogin, AdminLogout } from "../../AdminLogin";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One pilot participant: contact, current map, plan and advisor chats (redacted text only). Admin session required. */
export default async function AdminParticipantPage({ params }: { params: Promise<{ id: string }> }) {
  if (!adminConfig().enabled) return <AdminLogin />;
  if (!isAdminCookieHeader((await headers()).get("cookie"))) return <AdminLogin />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const store = await getPilotStore();
  if (!store) notFound();

  const loaded = await loadAdminData(store, { withDeletions: false });
  if (!loaded.ok) return <DataError step={loaded.step} reason={loaded.reason} />;
  const { data } = loaded;
  const p = data.participants.find((x) => x.id === id);
  if (!p) notFound();
  const sessions = sessionRows(data)
    .filter((s) => s.participant_id === id)
    .sort((a, b) => b.session_started.localeCompare(a.session_started));
  const current = sessions.find((s) => s.is_current) ?? sessions[0];
  const plan = data.experiments.filter((x) => x.participantId === id);
  const messages = advisorRows(data, id);
  const chats = [...new Map(messages.map((m) => [m.conversation_id, m])).values()];

  const facts: [string, string][] = [
    ["First name", p.firstName ?? ""],
    ["Phone", p.phone ?? ""],
    ["Email", p.email ?? ""],
    ["Age", p.age ? String(p.age) : ""],
    ["Locale", p.locale],
    ["Region", p.regionId ?? ""],
    ["Consent version", p.consentVersion],
    ["Joined", p.createdAt.toISOString().slice(0, 16).replace("T", " ") + " UTC"],
    ["Sessions", String(sessions.length)],
  ];
  const map: [string, string][] = current
    ? [
        ["Answered", String(current.answered_count)],
        ["Top aptitudes", current.top_aptitudes],
        ["Top passions", current.top_passions],
        ["Core pathways", current.core_pathways],
        ["Adjacent pathways", current.adjacent_pathways],
        ["Hunches", [current.hunch_flow, current.hunch_scenarios, current.hunch_strengths].filter(Boolean).join(" · ")],
        ["Real-world check", current.beat],
      ]
    : [];

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6">
      <header className="space-y-1">
        <Link href="/admin" className="text-sm font-semibold text-brand underline underline-offset-2">
          ← Pilot admin
        </Link>
        <h1 className="text-2xl font-bold" dir="auto">
          {p.firstName || "Participant"} <span className="text-base font-normal text-ink-soft">{id.slice(0, 8)}</span>
        </h1>
        <p className="text-sm text-ink-soft">Personal data. Handle with care.</p>
      </header>

      <section aria-labelledby="who">
        <h2 id="who" className="mb-3 text-lg font-bold">
          Participant
        </h2>
        <Facts items={facts} />
      </section>

      <section aria-labelledby="map">
        <h2 id="map" className="mb-3 text-lg font-bold">
          Current map
        </h2>
        {map.length ? <Facts items={map} /> : <p className="text-sm text-ink-soft">No session yet.</p>}
      </section>

      <section aria-labelledby="plan">
        <h2 id="plan" className="mb-3 text-lg font-bold">
          Experiments ({plan.length})
        </h2>
        {plan.length ? (
          <ul className="space-y-1 text-sm">
            {plan.map((x) => (
              <li key={x.experimentId}>
                <span className="font-semibold">{x.experimentId}</span> · {x.clusterId} · {x.status}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">None.</p>
        )}
      </section>

      <section aria-labelledby="chats">
        <h2 id="chats" className="mb-3 text-lg font-bold">
          Advisor chats ({chats.length})
        </h2>
        {chats.length === 0 && <p className="text-sm text-ink-soft">No saved chats.</p>}
        <div className="space-y-4">
          {chats.map((c) => (
            <article key={c.conversation_id} aria-label={`Chat started ${c.conversation_started.slice(0, 16).replace("T", " ")} UTC`} className="rounded-2xl border border-line bg-card p-4">
              <p className="mb-3 flex flex-wrap gap-x-3 text-xs text-ink-soft">
                <time dateTime={c.conversation_started}>{c.conversation_started.slice(0, 16).replace("T", " ")} UTC</time>
                <span>{c.status}</span>
                <span>{c.locale}</span>
                <span>{c.turn_count} turns</span>
                {c.suggested_experiment && (
                  <span>
                    suggested {c.suggested_experiment} ({c.suggestion_adopted ? "adopted" : "not adopted"})
                  </span>
                )}
              </p>
              <ol className="space-y-2 text-sm">
                {messages
                  .filter((m) => m.conversation_id === c.conversation_id)
                  .map((m) => (
                    <li key={m.message_index} className={m.role === "user" ? "rounded-xl bg-brand-soft p-2.5" : "rounded-xl bg-sunken p-2.5"}>
                      <span className="block text-xs font-semibold text-ink-soft">{m.role === "user" ? "Participant" : "Advisor"}</span>
                      <span className="whitespace-pre-wrap break-words" dir="auto">
                        {m.text}
                      </span>
                    </li>
                  ))}
              </ol>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function Facts({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-semibold text-ink-soft">{k}</dt>
          <dd className="break-words" dir="auto">
            {v || "—"}
          </dd>
        </div>
      ))}
    </dl>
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
