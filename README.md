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
2. **Discover** (`/discover`): 31 questions in 5 short chapters, saved automatically so people can resume later:
   flow moments → everyday scenarios → trade-offs → strength-spotting → mindset & context.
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
    questions/         31 diagnostic questions with weighted signals
    pathways.ts        14 clusters (10 core + 4 hybrid)
    experiments.ts     26 micro-experiments
    regions/           optional regional layer (only "global" for now)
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

## Editing content

- **Wording** goes in `messages/<locale>/*.json`. The tests fail if English and Hebrew keys ever drift apart, or if a content ID has no text.
- **Methodology** (signals, weights, cluster fingerprints, experiment links) goes in `src/content/*.ts`.
- **Add a language**: add a `messages/<code>/` folder, add the code in `src/i18n/routing.ts`, and add it to `RTL_LOCALES` if it's right-to-left.
- **Add a region** (e.g. Israel): see `src/content/regions/index.ts`.

## Data & privacy

Progress is stored only in the browser (`localStorage`). Users can export a JSON file (full state plus a readable
snapshot of scores and pathways) and import it on another device.
