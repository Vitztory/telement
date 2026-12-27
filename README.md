# Element Compass

An exploratory web app that helps young adults (about 17–25) discover their personal **Element**, Sir Ken Robinson's idea of where natural **Aptitude** meets genuine **Passion**, shaped by **Attitude** and **Opportunity**. It then turns that picture into pathways and small real-world experiments.

Results are framed as **evolving hypotheses**, never labels or a single "career verdict".

## Run it

```bash
npm install
npm run dev        # http://localhost:3000 (redirects to /en or /he)
npm test           # engine + content integrity tests
npm run build      # production build
```

## User flow

1. **Welcome** (`/[locale]`): the idea in plain words, the four Element quadrants, how it works.
2. **Discover** (`/discover`): 33 questions in 5 short chapters, saved automatically so people can resume later:
   flow moments → everyday scenarios → trade-offs → strength-spotting → mindset & context.
   A live map clears as people answer. The flow has 3 "hunch" checkpoints and one optional real-world check, and ends
   with a single "Start a 1-week experiment" button (see *Discover journey* below).
3. **My Element** (`/profile`): four quadrant cards, plain-language patterns, confidence wording
   ("early hint", "emerging pattern", "clearer pattern"), "worth testing", gentle reframes for limiting beliefs,
   and **export / import / copy summary**.
4. **Pathways** (`/pathways`): 3 core clusters plus 3 "unexpected intersections", each with a traceable *why*,
   study routes, example roles, low-commitment first steps and 1–2 week micro-experiments.
5. **Experiments** (`/experiments`): steps for each experiment, then a short check-in (energy, ease, want-more).
   The profile updates and shows *what changed*.

## Architecture: four separate layers

```
src/
  domain/      THE ENGINE: pure TypeScript, no UI, no language text
    types.ts           data shapes (Signal, Question, Profile, Pathway, Experiment…)
    scoring/           answers → evidence → profile (+confidence) → patterns
    matching/          profile → core & adjacent pathways (+ "why" and fit bands)
    experiments/       context-aware ordering of experiments & next steps
    feedback/          check-ins → real-world evidence → refined profile; profile diffs
    state.ts           create / validate / export / import user state
  content/     THE METHODOLOGY DATA: edit without touching the engine
    dimensions.ts      8 aptitudes, 8 passions, 4 attitudes
    questions/         33 diagnostic questions with weighted signals
    pathways.ts        14 clusters (10 core + 4 hybrid)
    experiments.ts     26 micro-experiments
    regions/           optional regional layers: global (empty) + Israel (il.ts)
  services/    PLUG-IN POINTS
    storage/           ProfileRepository: localStorage now, database later
    ai/                AIProvider interface: "no AI" now, LLM later
    profile/           export file, text summary
  state/       small client store (useUserState / useAnalysis)
  components/  UI only: discover, profile, pathways, experiments, ui primitives
  app/[locale] thin pages
  i18n/        next-intl routing, RTL/LTR direction
messages/
  en/ he/      ui, dimensions, questions, pathways, experiments, coaching, regions (.json)
tests/         engine behaviour + content/locale integrity
```

## Discover journey

A playful layer **around** the engine. It reads the engine's output and never changes scores or matches
(a test checks that `analyze()` gives identical results with or without journey state).

- **Pure logic** in `src/domain/journey/`:
  - `steps.ts`: the step list.
  - `clarity.ts`: how clear each quadrant of the map is.
  - `hypotheses.ts`: the Hypothesis Machine.
  - `swap.ts`: swapping picks at the limit.
  - `starter.ts`: the finish screen's experiment.
- **Live fog map** (`FogMap`): the Element compass under a soft fog that thins per quadrant.
  - Clarity comes from the engine's *confidence* (how much consistent evidence there is), not from raw scores, and no numbers are shown.
  - On desktop it sits beside the flow. On phones it's a mini-map in the progress bar that opens with a tap.
  - Changes are announced politely to screen readers.
- **Playful inputs:**
  - "Pick up to N" never blocks: at the limit, a new pick swaps out the oldest, with a short flash and an announcement.
  - Trade-off cards can be swiped on touch screens. The direction is mirrored in RTL, and taps and the keyboard work as before.
- **Hypothesis Machine:**
  - After chapters 1, 2 and 4, the compass offers one hunch built from what the engine already found.
  - Reactions are **Spot on / Close / Not me** (a radio group with arrow keys) or Skip.
  - Reactions only nudge the map and choose the next hunch. "Not me" shows on the Profile under *Worth testing*.
- **Real-world check:**
  - Before chapter 4 there's an optional 5–10 minute prompt ("what do people come to you for?").
  - It offers *I did it / Later / Skip*, each one tap. Nothing typed is collected; only which choice was made is saved.
- **Finish:**
  - The fog lifts and the meeting point appears (leaving out anything marked "not me").
  - There's **one** primary action: start the engine's top 1-week experiment for the closest pathway, then go to Experiments.
  - Reaching the finish counts as having seen the Profile reveal.
- **State:**
  - `hypotheses` and `beat` are optional `UserState` fields, stored only in this browser.
  - They're included in export/import, and cleared by "Start over" and "Clear this device".
- **Tests:**
  - `tests/journey.test.ts` (logic and engine-unchanged).
  - `tests/journey-store.test.ts`.
  - `tests/discover.components.test.tsx`: React Testing Library + jsdom, covering swap, swipe in LTR/RTL, hunch ARIA and keyboard, the real-world check, the fog and the single primary button.

## How the engine thinks

- **Signals.** Every answer option carries small weighted signals (1 = hint, 2 = clear, 3 = direct)
  toward dimensions such as `aptitude.interpersonal` or `passion.environment`.
- **Fair scoring.** For each question we record both what was chosen and the strongest signal that *could* have been chosen,
  so a different choice counts as a quiet "not this time".
- **Caution with thin evidence.** Scores start at a neutral baseline (0.3) and move only as evidence builds up.
- **Confidence** = amount of evidence × consistency. It drives the tentative wording shown to users.
- **Element fit** = geometric mean of aptitude fit and passion fit, so a pathway needs **both** to score high.
- **Adjacent pathways** are boosted when they use strengths the core paths don't (plus a small boost for hybrids),
  and each one explains which two strengths it bridges.
- **Opportunity** (time, budget, format) never hides options. It only re-orders steps and experiments.
- **Feedback loop.** Check-ins become real-world evidence (weighted ×1.5): *energy* refines passions, *ease* refines
  aptitudes, and trying something at all nudges openness.

Tuning knobs are kept in one place each: `SCORING` (`domain/scoring/profile.ts`), `PATTERN_RULES`
(`domain/scoring/patterns.ts`) and `MATCHING` (`domain/matching/match.ts`).

## Question bank notes

- **Dec 2026 youth-fit revision:** workplace and adult-economy wording was replaced with school, club, hobby and
  community framings ("a free day" instead of "a free Saturday", no "brief", "spreadsheet" or "hustle").
  Question and option IDs were kept, so saved answers and exports still work.
- **Weights changed in two trade-offs:** `leadVsExpert` no longer infers a business or science passion
  (lead → organizing, confidence, interpersonal; expert → analytical, persistence, curiosity), and `inventVsImprove`
  side B now signals organizing instead of business. Profiles saved before this re-score slightly differently,
  but only on business, science, curiosity, organizing and interpersonal.
- **Coverage safeguard:** `tests/content.test.ts` requires every aptitude and passion to be fed by at least 4 questions.
  `energyOutdoors` (chapter 1) was added so *Nature & climate* meets it too.

## Editing content

- **Wording** goes in `messages/<locale>/*.json`. The tests fail if English and Hebrew keys ever drift apart, or if a content ID has no text.
- **Methodology** (signals, weights, cluster fingerprints, experiment links) goes in `src/content/*.ts`.
- **Add a language**: add a `messages/<code>/` folder, add the code in `src/i18n/routing.ts`, and add it to `RTL_LOCALES` if it's right-to-left.
- **Add a region**: see `src/content/regions/index.ts`.

## Regional layer (Israel)

An optional local catalog that **adds** context and never changes Element scores, pathway matches,
or what's shown globally:

- **Data**: `src/content/regions/il.ts` holds a shared catalog of 13 study/training tracks, 7 funding avenues, 8 transition
  frameworks and 15 local first steps. Each item is tagged with pathways, life stages and optional audience tags
  (Arab society, Haredi community, no military service needed, new immigrants, periphery).
  Text lives in `messages/<locale>/regions.json`.
- **No volatile facts**: no amounts and no deadlines. Every item has `needsVerification: true`, and the UI shows
  "verify with official sources". A test blocks currency symbols and large figures.
- **Logic** (`src/domain/regional.ts`): `regionalContextFor()` and `regionalOverview()` only re-order items
  (life stage first, then budget and format). `resolveRegionId()` picks the layer: manual Global/Israel switch →
  the "Where are you planning to study or work?" answer → interface language (Hebrew → Israel).
- **UI**: a Global / Israel switch on Profile and Pathways, a collapsible "In Israel" section in each pathway,
  and stage-based frameworks and funding on the Profile.

## Market Pulse & Future Outlook

An Opportunity / reality-check layer shown **next to** Element fit, never inside it:

- **Content**: `src/content/market/global.ts` gives one outlook per pathway: a demand trajectory (`steady`, `growing`,
  `highDemand`, `shifting`), how clear the trend is (`broadConsensus` / `mixedSignals`), tasks shifting to tools,
  what becomes more human, emerging tracks (optionally linked to other pathways), and a one-week reality-check prompt.
  Wording is in `messages/<locale>/market.json`; Israel nuances are in `src/content/regions/il.ts` (`market`) and
  `regions.json` (`il.market`).
- **No fragile numbers**: no salaries, percentages or counts (a test enforces this). The basis is broad labor-market and
  future-of-work trends, not live job listings. Every outlook has `needsVerification` and a "last reviewed" date.
- **Never distorts fit**: matching doesn't read market data. `sortMatches()` only re-orders within a section
  ("Close to your Element" / "Unexpected intersections") and never hides anything (tests enforce this).
- **UI**: a separately labelled *Market pulse* chip on each pathway card, a *Future outlook* tab, and a per-section
  sort (*Element fit*, the default, or *Growing demand*).
- **AI**: the brief includes each pathway's demand tag and emerging-track IDs (whitelisted). The prompt treats them as
  context only, never as a reason to choose.

## Design system

Indigo-Violet & Mint bento: crisp cool surfaces for reading, vibrant moments reserved for the Element.

- **Tokens** live in `src/app/globals.css` as CSS variables with light and dark values (dark mode follows the
  device setting). Each quadrant has `soft` / base / `deep` shades: Aptitude (blue), Passion (coral),
  Attitude (amber), Opportunity (teal). `bg-lens` / `text-lens` is the Element gradient, used only for Element moments,
  with `text-on-lens` for text on it. All pairs pass WCAG AA (checked with axe in both modes).
- **Type**: Plus Jakarta Sans (Latin) + Rubik (Hebrew; primary on Hebrew pages), via `next/font`, with tighter headings.
- **Palette**: cool alabaster light (`#F8F9FC` / `#FFFFFF`) and midnight-slate dark (`#0E1017` / `#151924`) surfaces;
  violet brand (`#4F46E5` / `#8B7CF8`) for actions and focus; a distinct bluer indigo for Aptitude (`#3B6CF0` / `#7EA2FF`);
  mint (`#0D9488` / `#2DD4BF`, text shade `#0F766E`) for Opportunity and Market Pulse. Bento borders are `--line`
  (slate-900/8, white/10); opaque `--track` is used for meters, progress and switches.
- **Confidence is drawn, not just written**: dotted = early hint, dashed = emerging, solid = clearer
  (`ConfidenceBar`, `ConfidenceSample`, compass spokes).
- **Primitives** (`src/components/ui`): Button (incl. `lens`), Card, Badge, Disclosure (drawer), Tabs (arrow keys follow
  reading direction), ProgressRing, ConfidenceBar. **Illustrations** (`src/components/visual`): `ElementMark` (hero) and
  `ElementCompass` (data-driven profile diagram). SVGs mirror in RTL; all text stays in HTML so it translates.
- **Motion**: subtle CSS only (fade/slide/pop, direction-aware), plus a one-time, skippable profile reveal
  (`ProfileReveal`, remembered in `localStorage`). Everything respects `prefers-reduced-motion`.
- **UI-only state**: experiment step checklists are stored under `element-compass:ui:steps` (not exported, never scored).

## AI layer (optional, opt-in)

Claude (via the official Anthropic TypeScript SDK) writes **words around the engine's findings**:
a personal Element narrative with belief reframes (Profile), "why this fits you" bridges (Pathways),
and tailored steps for 1–2 curated experiments (Experiments). It never scores, ranks or adds pathways.

- **Off by default.** People switch on "Personalize with AI" on the Profile screen, which explains exactly what is shared.
- **Zero-PII brief** (`src/domain/ai/brief.ts`): only content IDs, confidence labels, the option IDs behind top patterns,
  engine-matched pathways/experiments and coarse context. Never names, check-in notes or anything typed.
- **Server-only key**: `src/app/api/ai/insights/route.ts` + `src/services/ai/server/*` (marked `server-only`). The browser only calls the route.
- **Grounded output**: structured outputs with a per-request schema whose ID fields only allow IDs from the brief,
  then `sanitizeInsights()` on the server *and* client (drops unknown IDs, digits/percentages in reflections, markdown, overlong text).
- **Fallback everywhere**: no key, timeout, refusal, invalid output or rate limit all show the standard text.
- **One call per profile version**: cached in `localStorage` by a hash of brief + locale + region + prompt version.
  Triggered from Profile; Pathways and Experiments read the cache.
- **Config**: see `.env.example` (`AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `AI_MODEL` defaulting to `claude-sonnet-5-5`,
  `AI_EFFORT`, `AI_TIMEOUT_MS`). Anthropic's server-side fallback model is enabled for policy refusals.
  Bump `AI_PROMPT_VERSION` in `src/services/ai/schema.ts` whenever the prompt changes.

### Element Advisor chat (optional, Gemini)

"Talk it through with the Element Advisor" (`src/components/discover/AdvisorChat.tsx`) sits under the Discover finish screen
and turns the results into one small 7–14 day experiment in a short conversation.

- **Opt-in, 18+**: the opening reflection and quick replies are local; nothing is sent until the person ticks "I'm 18 or older"
  and sends a message. The chat is saved in this browser (`element-compass:advisor`, `src/state/advisorStore.ts`); for pilot
  participants under the current consent it is also saved on our server (see "Advisor chats and sign-in links" below).
  On return, a bar offers **Continue the conversation** or **Start a new conversation**; neither touches the map or the plan.
- **Route**: `POST /api/pilot/advisor` (`src/app/api/pilot/advisor/route.ts`): same-origin check, body cap, Zod schema
  (`src/services/advisor/schema.ts`), max **6 user messages** per conversation, **500 characters** per message,
  control/bidi-override characters removed, and rate limits per pilot participant or IP plus a global cap (`src/services/pilot/server/limits.ts`).
- **No PII to Gemini**: the context is engine IDs only (rendered as localized labels on the server); unknown request fields are
  dropped; emails, phone numbers and the pilot participant's first name are replaced with `[email]`/`[phone]`/`[name]` before the call.
- **Gemini over REST** (`src/services/advisor/server/gemini.ts`, no SDK): `GEMINI_API_KEY` (server-only, sent as a header),
  optional `GEMINI_MODEL` (default `gemini-3.5-flash`) and `GEMINI_TIMEOUT_MS`. Structured output lets the reply propose one
  experiment ID, which must be one of the IDs the browser sent; the UI then offers "Add to my plan".
- **Fallback**: no key, an API error, a block, a timeout or unreadable output all return a built-in localized reply that points to
  the best catalog experiment, so the chat never breaks.
- **Prompt**: `src/services/advisor/server/prompt.ts` (warm Ken Robinson-inspired mentor, 2–4 sentences, one experiment or one
  question, gender-neutral plural/impersonal Hebrew, no slash forms). Bump `ADVISOR_PROMPT_VERSION` when it changes.

## Email or download my report (optional)

On the Profile, people can email themselves a clean summary or download the same report as an `.html` file.

- **Stateless**: the address is used once to send that one report. It isn't stored in the browser, a database, logs or a mailing list, and the field is cleared after sending. The report itself isn't stored either.
- **Templated, not free text**: the browser sends only whitelisted IDs (`src/services/report/payload.ts` + a strict Zod schema).
  The server renders the email from our own messages (`src/services/report/render.ts`), so the route can't be used as an open relay.
  AI-written text is never included; the report notes that AI reflections are viewed in the app.
- **Format**: an HTML body with `dir="rtl"`/`"ltr"`, plus a plain-text version, and no attachments.
- **Abuse protection** (`src/app/api/send-report/route.ts`):
  - server-side email validation (CR/LF and header characters are rejected);
  - a 6 KB payload cap;
  - a honeypot field;
  - in-memory rate limits of 3 per IP per 10 minutes and 50 per hour overall (per server instance).
- **Config**: `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in Resend), plus an optional `APP_URL` for the "Open the app" link.
  Without them the email form is hidden and the download still works.

## Data & privacy

By default, progress is stored only in the browser (`localStorage`); there are no accounts and no analytics or tracking tools.
"Clear this device" removes everything the app stores locally: answers, experiments, check-ins, cached AI text, and the UI-only
keys (ticked experiment steps, "reveal seen"). A test (`tests/clear-all.test.ts`) guards this. Users can export a JSON file (full state plus a readable
snapshot of scores and pathways) and import it on another device. The only exception is the opt-in pilot below.

## Pilot (optional, server storage)

When `DATABASE_URL` is set, adults can opt in to a research pilot. Without it, nothing changes: the pilot UI never shows and no request is made except a status check.

**Flow**
1. Before Discover, a consent screen offers two equal choices: **Join the pilot** (needs "I'm 18 or older" + consent, including being contacted) or **Continue privately** (sends nothing, ever).
2. Participants' answers and journey events sync in the background (debounced, plus a `keepalive` flush when the tab hides).
3. At the end of Discover, before the results, participants leave a first name, age and WhatsApp or email (at least one). Under 18: the details are never sent, the server data is deleted, and the person continues privately. "Leave the pilot" is always available.
4. Profile → Your data, and `/privacy`, have **Delete my data from our server** (separate from "Clear this device").

**What's stored** (`src/services/pilot/server/db/schema.ts`, Supabase Postgres, EU; `pilot_feedback` is described below):
- `participants`: consent version + time, locale, region, 18+ confirmation, contact details (after Discover), and the sha256 hash of a random device token. No IP, no user agent.
- `sessions`: the answers plus the profile, patterns and pathways **recomputed on the server** with `analyze()`; the browser's own profile is never trusted. "Start over" or "Clear this device" opens a new session.
- `journey_events`: answers, swaps, hunch reactions, the real-world check choice, experiments added/dropped, check-in ratings (never notes), finish and the finish CTA.
- `experiments`: experiments picked, and whether a check-in happened.
- `deletions`: only the date and reason (user / underage / retention) of each deletion.

**Pilot feedback** (`pilot_feedback`, `POST /api/pilot/feedback`, `drizzle/0002_pilot_feedback.sql`)
- A card under the Discover finish screen, and a "Send pilot feedback" link in the footer that opens the same form in a dialog. Shown only while the pilot is on.
- An optional quick rating (`spotOn` / `close` / `notMe`, the same scale as the hunches) and three optional short answers; at least one is required. 2,000 characters per field, after trimming and removing control and bidi-override characters (checked in the API and again by database constraints).
- Anyone can send it. For pilot participants the server links it to their participant and current session from the httpOnly cookie (that's why the route is under `/api/pilot`, the cookie's path). Everyone else's feedback is stored with no participant or session; the form tells them not to include contact details.
- "Delete my data" removes a participant's feedback (cascade); retention deletes all feedback older than 12 months.
- Admin: a Feedback tile, ratings and "Latest feedback". Export: `?format=csv&dataset=feedback` (one row per submission, with the first name when linked); the JSON export includes a `feedback` array and feedback counts in `summary`.

**Advisor chats and sign-in links** (`drizzle/0003_advisor_restore.sql`)
- `advisor_conversations` / `advisor_messages`: stored only when the participant's `consent_version` is at least
  `ADVISOR_STORAGE_SINCE` (`src/services/pilot/constants.ts`). Text is stored **after** redaction (emails, phones, first name).
  One active conversation per participant; for stored chats the history and turn count come from the database, not the browser.
  `GET /api/pilot/advisor/conversation` loads it; `POST {action:"new"}` archives it (limited to 5 a day).
- Participants who joined under the older consent text see the consent screen once more (with a short note); confirming updates
  the same participant (`POST /api/pilot/join` with their cookie), so nothing is lost.
- **Restore on another device**: `POST /api/pilot/restore/request {email, locale}` always answers the same way, and emails a
  one-time link to `APP_URL/<locale>/restore#t=<token>` (never built from the request's Host). The token is in the fragment,
  hashed in `restore_tokens`, valid for 15 minutes and usable once; `/restore` posts it to `/api/pilot/restore/verify` only after
  a button press (so email scanners can't use it up). This device then gets its own cookie (`device_tokens`), and
  `GET /api/pilot/restore` returns the current map, hunches, real-world check and plan. Needs `RESEND_API_KEY`, `EMAIL_FROM` and
  `APP_URL`; without them the option doesn't show. Participants who left only WhatsApp can't restore yet.
- Retention: chats go with the participant (12 months, or "Delete my data"); used and expired sign-in tokens are purged daily.
- Admin: Advisor tiles, a per-participant page (`/admin/p/<id>`: contact, current map, plan, chats) and
  `/api/admin/export?format=csv&dataset=advisor` (one row per message). Token hashes are never exported.

**Security**
- Strict Zod schemas for every route (`src/services/pilot/schema.ts`, `events.ts`): only whitelisted IDs from our content, no free text except name/phone/email, no extra fields, size caps (2 KB join, 64 KB sync).
- Same-origin checks on writes; in-memory rate limits per IP or participant (join, sync, contact, delete, admin login, export).
- The device cookie (`ec_pilot`) is random, httpOnly, `Secure` in production, `SameSite=Lax` and scoped to `/api/pilot`; the database only has its hash.
- The database is reached only from server modules marked `server-only`, with a server-only `DATABASE_URL`. Row-level security is enabled with no policies, and the `anon`/`authenticated` roles get no grants, so Supabase's public API can't read anything (`drizzle/0001_pilot_security.sql`). A test checks that no secret is exposed through `NEXT_PUBLIC_` and that client components never import the server modules.
- Retention: a daily Vercel Cron (`vercel.json`) calls `/api/cron/retention` with `CRON_SECRET` and deletes participants older than 12 months.

**Admin**: `/admin` (not localized, `noindex`) asks for `ADMIN_PASSWORD`, then sets an 8-hour signed, httpOnly, `Secure`, `SameSite=Lax` cookie (Lax, so opening `/admin` from a link elsewhere keeps the session). On `telement.me` the cookie is set for the whole site (`Domain=telement.me`), so `telement.me` and `www.telement.me` share one session; elsewhere it stays on the exact host. If the database is slow or unreachable, the admin pages show the failing step and reason after about 12 seconds instead of hanging (connection timeout 10 s), and the server log records how long each step took. It shows totals, the latest sessions, and exports via `/api/admin/export?format=csv|json`. The CSV has one row per session (formula-safe for spreadsheets); the JSON has every table.

**Setup**
1. Create a Supabase project in an **EU region**. Copy the **Transaction pooler** connection string (Connect → ORMs/URI) into `DATABASE_URL`.
2. Apply the migrations: `DATABASE_URL=... npx drizzle-kit migrate`, or paste `drizzle/0000_pilot_init.sql`, `drizzle/0001_pilot_security.sql`, `drizzle/0002_pilot_feedback.sql` and `drizzle/0003_advisor_restore.sql` (in that order) into the Supabase SQL editor.
3. Set `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `CRON_SECRET` and optionally `PRIVACY_CONTACT_EMAIL` in Vercel (server-side env vars), then redeploy.
4. If you change what's stored or the consent text, bump `CONSENT_VERSION` in `src/services/pilot/constants.ts` (participants are asked again) and update `/privacy` (`Privacy` in `messages/*/ui.json`).

Tests (`tests/pilot.test.ts`) run the real migrations on an in-memory Postgres (PGlite) and cover consent, sync, contact, deletion cascades, retention, admin sign-in and export (`tests/pilot.restore.test.ts`: re-consent, stored chats, sign-in links, advisor export); `tests/pilot.client.test.tsx` covers the consent and contact screens and what the browser sends.
