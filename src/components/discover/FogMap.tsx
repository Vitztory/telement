"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CLEAR_MAP,
  clarityBand,
  journeyMap,
  scoresIn,
  type Analysis,
  type ClarityBand,
  type HypothesisRecord,
  type Quadrant,
} from "@/domain";
import { ElementCompass, type CompassData } from "@/components/visual/ElementCompass";
import { Badge, cx } from "@/components/ui";
import { toneOf, useLabels } from "@/components/shared/labels";

const QUADRANTS: Quadrant[] = ["aptitude", "passion", "attitude", "opportunity"];
/** Same geometry as ElementCompass (viewBox 320, centre 160; angles in SVG space, y down). */
const ARC: Record<Quadrant, [number, number]> = { aptitude: [180, 270], passion: [270, 360], attitude: [90, 180], opportunity: [0, 90] };
const C = 160;
const rad = (d: number) => (d * Math.PI) / 180;
const pt = (r: number, d: number) => [C + r * Math.cos(rad(d)), C + r * Math.sin(rad(d))] as const;
function wedge([from, to]: [number, number], r = 156) {
  const [x1, y1] = pt(r, from);
  const [x2, y2] = pt(r, to);
  return `M${C} ${C} L${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} Z`;
}
const BAND_RANK: Record<ClarityBand, number> = { veiled: 0, clearing: 1, clear: 2 };

export type FogMapVariant = "panel" | "compact" | "hero";

/**
 * The Discover live map: the Element compass under a soft fog that thins per quadrant as the
 * engine's confidence grows. It never shows numbers. With `reveal`, the fog lifts completely
 * (the finish climax). With `announce`, quadrant changes are read out politely to screen readers.
 */
export function FogMap({
  analysis,
  records,
  variant = "panel",
  reveal = false,
  announce = false,
  className,
}: {
  analysis: Analysis;
  records?: HypothesisRecord[];
  variant?: FogMapVariant;
  reveal?: boolean;
  announce?: boolean;
  className?: string;
}) {
  const t = useTranslations("Journey");
  const tq = useTranslations("dimensions.quadrants");
  const L = useLabels();
  const blurId = useId().replace(/:/g, "");
  const { profile, patterns, pathways } = analysis;
  const map = useMemo(() => journeyMap(profile, patterns, records), [profile, patterns, records]);

  // The finish reveal starts from the current fog, then lifts it.
  const [lifted, setLifted] = useState(false);
  useEffect(() => {
    if (!reveal) return;
    const id = window.setTimeout(() => setLifted(true), 350);
    return () => window.clearTimeout(id);
  }, [reveal]);
  const clarity = reveal && lifted ? CLEAR_MAP : map.clarity;

  // A ring + a polite announcement when a quadrant moves to a clearer band.
  const prev = useRef<Record<Quadrant, ClarityBand> | null>(null);
  const [ping, setPing] = useState<{ q: Quadrant; n: number } | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const bands = Object.fromEntries(QUADRANTS.map((q) => [q, clarityBand(clarity[q])])) as Record<Quadrant, ClarityBand>;
    const before = prev.current;
    prev.current = bands;
    if (!before || reveal) return;
    const up = QUADRANTS.find((q) => BAND_RANK[bands[q]] > BAND_RANK[before[q]]);
    if (!up) return;
    setPing((p) => ({ q: up, n: (p?.n ?? 0) + 1 }));
    if (announce) setMessage(t(bands[up] === "clear" ? "announceClear" : "announceClearing", { name: tq(`${up}.name`) }));
  }, [clarity, reveal, announce, t, tq]);

  const data: CompassData = {
    aptitudes: scoresIn(profile, "aptitude").slice(0, 3),
    passions: scoresIn(profile, "passion").slice(0, 3),
    attitudes: scoresIn(profile, "attitude"),
    opportunityFilled: Object.values(profile.context).filter(Boolean).length,
    opportunityTotal: 5,
    lensStrength: reveal && lifted ? (pathways.core[0]?.fit ?? 0.5) : 0,
  };
  const labels = { aptitude: tq("aptitude.name"), passion: tq("passion.name"), attitude: tq("attitude.name"), opportunity: tq("opportunity.name") };
  const description = [
    t("mapTitle"),
    ...QUADRANTS.map((q) => t(`band.${clarityBand(clarity[q])}`, { name: labels[q] })),
  ].join(". ");

  const fog = (
    <svg viewBox="0 0 320 320" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full flip-rtl">
      <defs>
        <filter id={`fog-${blurId}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={variant === "compact" ? 4 : 7} />
        </filter>
      </defs>
      {QUADRANTS.map((q) => {
        const mid = (ARC[q][0] + ARC[q][1]) / 2;
        const [cx1, cy1] = pt(108, mid - 18);
        const [cx2, cy2] = pt(70, mid + 16);
        return (
          <g
            key={q}
            data-quadrant={q}
            data-band={clarityBand(clarity[q])}
            filter={`url(#fog-${blurId})`}
            className="transition-opacity duration-1000 ease-out"
            style={{ opacity: 0.94 * (1 - clarity[q]) }}
          >
            <path d={wedge(ARC[q])} fill="var(--paper)" />
            <g className="animate-drift" style={{ animationDelay: `${QUADRANTS.indexOf(q) * -3}s` }}>
              <circle cx={cx1} cy={cy1} r="40" fill="var(--card)" />
              <circle cx={cx2} cy={cy2} r="30" fill="var(--sunken)" />
            </g>
          </g>
        );
      })}
      {ping && (
        <circle
          key={ping.n}
          cx={pt(96, (ARC[ping.q][0] + ARC[ping.q][1]) / 2)[0]}
          cy={pt(96, (ARC[ping.q][0] + ARC[ping.q][1]) / 2)[1]}
          r="46"
          fill="none"
          stroke={`var(--${ping.q})`}
          strokeWidth="3"
          className="animate-ping-once"
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
        />
      )}
    </svg>
  );

  const highlights = map.highlights.slice(0, 4);

  return (
    <div className={cx("relative", className)} data-testid="fog-map">
      <ElementCompass
        data={data}
        labels={labels}
        description={description}
        hideLabels={variant === "compact"}
        className={variant === "compact" ? "max-w-none" : undefined}
      >
        {fog}
      </ElementCompass>
      {variant !== "compact" && (
        <div className="mt-4 text-center">
          {highlights.length ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{t("mapShowing")}</p>
              <ul className="mt-2 flex flex-wrap justify-center gap-1.5">
                {highlights.map((d) => (
                  <li key={d} className="animate-pop">
                    <Badge tone={toneOf(d)} className="px-2.5 py-1 text-xs">
                      {L.dimension(d)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            !reveal && <p className="text-sm text-ink-soft">{t("mapEmpty")}</p>
          )}
        </div>
      )}
      {announce && (
        <p role="status" aria-live="polite" className="sr-only">
          {message}
        </p>
      )}
    </div>
  );
}
