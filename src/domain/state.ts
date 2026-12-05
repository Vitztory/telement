import { USER_STATE_VERSION, type HypothesisRecord, type UserState } from "./types";

/** Pure helpers for creating, validating and (de)serializing user state. */

export function createEmptyState(now = new Date()): UserState {
  const iso = now.toISOString();
  return {
    version: USER_STATE_VERSION,
    createdAt: iso,
    updatedAt: iso,
    answers: {},
    experiments: [],
    checkIns: [],
  };
}

export type ParseResult = { ok: true; state: UserState } | { ok: false; error: "invalidJson" | "invalidShape" | "unsupportedVersion" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Accepts either a raw UserState or an export file (`{ kind: "element-compass-export", state, … }`).
 * Validation is structural and forgiving: unknown fields are ignored.
 */
export function parseState(input: string | unknown): ParseResult {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch {
      return { ok: false, error: "invalidJson" };
    }
  }
  if (isObj(data) && data.kind === EXPORT_KIND && isObj(data.state)) data = data.state;
  if (!isObj(data)) return { ok: false, error: "invalidShape" };
  if (data.version !== USER_STATE_VERSION) return { ok: false, error: "unsupportedVersion" };
  if (!isObj(data.answers) || !Array.isArray(data.experiments) || !Array.isArray(data.checkIns)) {
    return { ok: false, error: "invalidShape" };
  }
  const now = new Date().toISOString();
  return {
    ok: true,
    state: {
      version: USER_STATE_VERSION,
      createdAt: typeof data.createdAt === "string" ? data.createdAt : now,
      updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : now,
      answers: data.answers as UserState["answers"],
      experiments: data.experiments as UserState["experiments"],
      checkIns: data.checkIns as UserState["checkIns"],
      regionId: typeof data.regionId === "string" ? data.regionId : undefined,
      aiConsent: data.aiConsent === true ? true : undefined,
      hypotheses: parseHypotheses(data.hypotheses),
      beat: data.beat === "done" || data.beat === "later" || data.beat === "skipped" ? data.beat : undefined,
    },
  };
}

const CHAPTER_IDS = new Set(["flow", "scenarios", "tradeoffs", "strengths", "mindset"]);
const REACTIONS = new Set(["spotOn", "close", "notMe"]);

/** Keeps only well-formed hunch reactions (at most one per checkpoint). */
function parseHypotheses(v: unknown): HypothesisRecord[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const out = v.filter((r): r is HypothesisRecord => {
    if (!isObj(r) || typeof r.checkpoint !== "string" || typeof r.id !== "string" || typeof r.reaction !== "string") return false;
    if (!CHAPTER_IDS.has(r.checkpoint) || !REACTIONS.has(r.reaction) || r.id.length > 120 || seen.has(r.checkpoint)) return false;
    seen.add(r.checkpoint);
    return true;
  });
  return out.length ? out.map(({ checkpoint, id, reaction }) => ({ checkpoint, id, reaction })) : undefined;
}

export const EXPORT_KIND = "element-compass-export";

export interface ExportFile {
  kind: typeof EXPORT_KIND;
  exportedAt: string;
  /** Everything needed to restore progress. */
  state: UserState;
  /** Human-readable snapshot for inspection/testing (ignored on import). */
  summary?: unknown;
}

export function buildExport(state: UserState, summary?: unknown, now = new Date()): ExportFile {
  return { kind: EXPORT_KIND, exportedAt: now.toISOString(), state, summary };
}
