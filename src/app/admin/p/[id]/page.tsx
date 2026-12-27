import Link from "next/link";
import { notFound } from "next/navigation";
import { getPilotStore } from "@/services/pilot/server/store";
import { recordAdminRead } from "@/services/pilot/server/adminLog";
import { AdminLogin } from "../../AdminLogin";
import { isAdminViewer } from "../../guard";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const when = (d: Date | null | undefined) => (d ? `${d.toISOString().slice(0, 16).replace("T", " ")} UTC` : "–");

/**
 * One participant: contact and consent, sessions, feedback and saved advisor conversations in full.
 * Each opening is logged (participant and message count, never the content).
 */
export default async function ParticipantPage({ params }: PageProps<"/admin/p/[id]">) {
  if (!(await isAdminViewer())) return <AdminLogin />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const store = await getPilotStore();
  if (!store) notFound();
  const d = await store.participantDetail(id);
  if (!d) notFound();
  const messageCount = d.conversations.reduce((n, c) => n + c.messages.length, 0);
  await recordAdminRead(store, { action: "participant", participantId: id, rowCount: messageCount });

  const p = d.participant;
  const facts: [string, string | number][] = [
    ["Participant id", p.id],
    ["Joined", when(p.createdAt)],
    ["Last seen", when(p.lastSeenAt)],
    ["Locale · region", `${p.locale} · ${p.regionId ?? "–"}`],
    ["First name", p.firstName ?? "–"],
    ["Email", p.email ?? "–"],
    ["Phone", p.phone ?? "–"],
    ["Age", p.age ?? "–"],
    ["Pilot consent", `${p.consentVersion} · ${when(p.consentAt)}`],
    [
      "Advisor chat saving",
      p.advisorConsentAt
        ? `agreed (${p.advisorConsentVersion}) · ${when(p.advisorConsentAt)}`
        : p.advisorConsentDeclinedAt
          ? `declined · ${when(p.advisorConsentDeclinedAt)}`
          : "not asked yet",
    ],
    ["Signed-in devices", `${d.devices.count} · last seen ${when(d.devices.lastSeenAt)}`],
    ["Restore links sent · used", `${d.restoreLinks.count} · ${d.restoreLinks.used}`],
  ];

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6">
      <header className="space-y-1">
        <Link href="/admin" className="text-sm font-semibold text-brand underline underline-offset-2">
          ← All participants
        </Link>
        <h1 className="text-2xl font-bold" dir="auto">
          {p.firstName || `Participant ${p.id.slice(0, 8)}`}
        </h1>
        <p className="text-sm text-ink-soft">Personal data. Handle with care. Opening this page is logged.</p>
      </header>

      <dl className="grid gap-x-6 gap-y-2 rounded-2xl border border-line bg-card p-4 text-sm sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-ink-soft">{label}</dt>
            <dd className="break-words" dir="auto">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="conversations">
        <h2 id="conversations" className="mb-3 text-lg font-bold">
          Saved advisor conversations ({d.conversations.length})
        </h2>
        {d.conversations.length === 0 ? (
          <p className="text-sm text-ink-soft">None saved.</p>
        ) : (
          <div className="space-y-4">
            {d.conversations.map((c) => (
              <article key={c.id} aria-label={`Conversation started ${when(c.createdAt)}`} className="rounded-2xl border border-line bg-card p-4">
                <p className="mb-3 flex flex-wrap gap-x-3 text-xs text-ink-soft">
                  <span>Started {when(c.createdAt)}</span>
                  <span>Last activity {when(c.updatedAt)}</span>
                  <span>{c.locale}</span>
                  <span>
                    {c.userTurns} turns · {c.messages.length} messages
                  </span>
                  <span>{c.archivedAt ? `Archived ${when(c.archivedAt)}` : "Open"}</span>
                </p>
                <ol className="space-y-2">
                  {c.messages.map((m) => (
                    <li key={m.id} className={m.role === "user" ? "rounded-xl bg-sunken p-3 text-sm" : "rounded-xl border border-line p-3 text-sm"}>
                      <p className="mb-1 text-xs font-semibold text-ink-soft">
                        {m.role === "user" ? "Participant" : "Advisor"} · {when(m.createdAt)}
                        {m.suggestedExperimentId ? ` · suggested ${m.suggestedExperimentId}` : ""}
                      </p>
                      <p className="whitespace-pre-wrap break-words" dir="auto">
                        {m.text}
                      </p>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="sessions">
        <h2 id="sessions" className="mb-3 text-lg font-bold">
          Discover sessions ({d.sessions.length})
        </h2>
        <ul className="space-y-1 text-sm">
          {d.sessions.map((s) => (
            <li key={s.id}>
              {when(s.createdAt)} · {s.answeredCount} answers · {s.completedAt ? `finished ${when(s.completedAt)}` : "not finished"}
              {s.isCurrent ? " · current" : ""}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="feedback">
        <h2 id="feedback" className="mb-3 text-lg font-bold">
          Feedback ({d.feedback.length})
        </h2>
        {d.feedback.length === 0 ? (
          <p className="text-sm text-ink-soft">None.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {d.feedback.map((f) => (
              <li key={f.id} className="rounded-xl border border-line p-3">
                <p className="text-xs text-ink-soft">
                  {when(f.createdAt)}
                  {f.clarityRating ? ` · ${f.clarityRating}` : ""}
                </p>
                {[f.whatWorked, f.whatMissed, f.oneChange, f.freeNote].filter(Boolean).map((v, i) => (
                  <p key={i} className="mt-1 whitespace-pre-wrap break-words" dir="auto">
                    {v}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
