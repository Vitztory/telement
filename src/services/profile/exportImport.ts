import { buildExport, parseState, type Analysis, type DimensionId, type UserState } from "@/domain";

/** Language-neutral snapshot included in exports so profiles are easy to inspect. */
export function analysisSnapshot(analysis: Analysis) {
  const round = (n: number) => Math.round(n * 100) / 100;
  const dim = (s: { dimension: DimensionId; score: number; confidence: number; level: string }) => ({
    dimension: s.dimension,
    score: round(s.score),
    confidence: round(s.confidence),
    level: s.level,
  });
  return {
    topAptitudes: analysis.patterns.topAptitudes.map(dim),
    topPassions: analysis.patterns.topPassions.map(dim),
    worthTesting: analysis.patterns.worthTesting.map(dim),
    limitingBeliefs: analysis.profile.limitingBeliefs,
    context: analysis.profile.context,
    corePathways: analysis.pathways.core.map((m) => ({ clusterId: m.clusterId, fit: round(m.fit) })),
    adjacentPathways: analysis.pathways.adjacent.map((m) => ({ clusterId: m.clusterId, fit: round(m.fit), bridge: m.bridge })),
    allScores: Object.values(analysis.profile.scores).map(dim),
  };
}

export function exportFileName(now = new Date()) {
  return `element-compass-${now.toISOString().slice(0, 10)}.json`;
}

/** Triggers a JSON file download in the browser. */
export function downloadExport(state: UserState, analysis: Analysis) {
  const file = buildExport(state, analysisSnapshot(analysis));
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exportFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readImportFile(file: File) {
  return parseState(await file.text());
}

export interface SummaryLabels {
  heading: string;
  aptitudes: string;
  passions: string;
  pathways: string;
  adjacent: string;
  experiments: string;
  dimension: (id: DimensionId) => string;
  level: (level: string) => string;
  cluster: (id: string) => string;
  experiment: (id: string) => string;
}

/** Plain-text, shareable summary (copy-paste into a chat, notes, or to a mentor). */
export function buildTextSummary(analysis: Analysis, state: UserState, L: SummaryLabels): string {
  const lines: string[] = [L.heading, ""];
  const section = (title: string, items: string[]) => {
    if (!items.length) return;
    lines.push(`${title}:`, ...items.map((i) => `• ${i}`), "");
  };
  section(L.aptitudes, analysis.patterns.topAptitudes.map((s) => `${L.dimension(s.dimension)} (${L.level(s.level)})`));
  section(L.passions, analysis.patterns.topPassions.map((s) => `${L.dimension(s.dimension)} (${L.level(s.level)})`));
  section(L.pathways, analysis.pathways.core.map((m) => L.cluster(m.clusterId)));
  section(L.adjacent, analysis.pathways.adjacent.map((m) => L.cluster(m.clusterId)));
  section(L.experiments, state.experiments.map((e) => L.experiment(e.experimentId)));
  return lines.join("\n").trim();
}
