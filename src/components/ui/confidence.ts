import type { ConfidenceLevel } from "@/domain";

/** Stroke dash pattern per confidence level: dotted (hint) → dashed (emerging) → solid (clearer). */
export function confidenceDash(level: ConfidenceLevel): string | undefined {
  if (level === "hint") return "0.1 7";
  if (level === "emerging") return "9 6";
  return undefined;
}
