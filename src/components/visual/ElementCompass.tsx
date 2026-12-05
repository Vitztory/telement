import type { CSSProperties, ReactNode } from "react";
import type { ConfidenceLevel } from "@/domain";
import { confidenceDash } from "@/components/ui/confidence";

/**
 * The Element Compass: a data-driven diagram of a profile.
 * - Aptitude (top-start) and Passion (top-end): one spoke per top dimension;
 *   length = strength, line style = confidence (dotted → dashed → solid).
 * - Attitude (bottom-start): one spoke per attitude dimension.
 * - Opportunity (bottom-end): one dot per situation question answered.
 * - Center: the Element lens; its glow grows with the strongest pathway fit.
 * Text lives outside the SVG (HTML) so it translates and mirrors.
 */

export interface CompassSpoke {
  score: number;
  level: ConfidenceLevel;
}

export interface CompassData {
  aptitudes: CompassSpoke[];
  passions: CompassSpoke[];
  attitudes: CompassSpoke[];
  opportunityFilled: number;
  opportunityTotal: number;
  lensStrength: number;
}

const C = 160;
const R0 = 76;
const SPAN = 72;
const rad = (deg: number) => (deg * Math.PI) / 180;
const pt = (r: number, deg: number) => [C + r * Math.cos(rad(deg)), C + r * Math.sin(rad(deg))] as const;

function spread(from: number, to: number, n: number) {
  if (n <= 0) return [];
  const step = (to - from) / (n + 1);
  return Array.from({ length: n }, (_, i) => from + step * (i + 1));
}

function wedge(from: number, to: number, r = 152) {
  const [x1, y1] = pt(r, from);
  const [x2, y2] = pt(r, to);
  return `M${C} ${C} L${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} Z`;
}

function Spokes({ items, from, to, color, delay }: { items: CompassSpoke[]; from: number; to: number; color: string; delay: number }) {
  return (
    <g>
      {spread(from, to, items.length).map((angle, i) => {
        const s = items[i];
        const [tx, ty] = pt(R0 + SPAN, angle);
        const [sx, sy] = pt(R0, angle);
        const [ex, ey] = pt(R0 + Math.max(0.06, s.score) * SPAN, angle);
        return (
          <g key={i}>
            <line x1={sx} y1={sy} x2={tx} y2={ty} stroke="var(--track)" strokeWidth="5" strokeLinecap="round" />
            <line
              x1={sx}
              y1={sy}
              x2={ex}
              y2={ey}
              stroke={color}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={confidenceDash(s.level)}
              className="animate-grow"
              style={{ transformBox: "view-box", transformOrigin: `${C}px ${C}px`, animationDelay: `${delay + i * 90}ms` } as CSSProperties}
            />
            <circle cx={ex} cy={ey} r={s.level === "clearer" ? 6 : 4.5} fill={color} className="animate-grow" style={{ transformBox: "view-box", transformOrigin: `${C}px ${C}px`, animationDelay: `${delay + i * 90}ms` }} />
          </g>
        );
      })}
    </g>
  );
}

export function ElementCompass({
  data,
  labels,
  description,
  className,
  hideLabels,
  children,
}: {
  data: CompassData;
  labels: { aptitude: string; passion: string; attitude: string; opportunity: string };
  description: string;
  className?: string;
  /** For tiny renderings (e.g. the mobile mini-map), where corner labels would collide. */
  hideLabels?: boolean;
  /** Extra layers drawn over the compass (same square box), e.g. the Discover fog. */
  children?: ReactNode;
}) {
  const stop = (v: string): CSSProperties => ({ stopColor: `var(${v})` });
  const glow = 0.15 + Math.min(1, Math.max(0, data.lensStrength)) * 0.45;
  const oppAngles = spread(0, 90, data.opportunityTotal);

  return (
    <figure className={`relative mx-auto w-full max-w-sm ${className ?? ""}`}>
      <div className="relative aspect-square">
        <svg viewBox="0 0 320 320" className="absolute inset-0 h-full w-full flip-rtl" role="img" aria-label={description}>
          <defs>
            <linearGradient id="ec-lens" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={stop("--aptitude")} />
              <stop offset=".5" style={stop("--brand")} />
              <stop offset="1" style={stop("--passion")} />
            </linearGradient>
            <radialGradient id="ec-glow">
              <stop offset="0" style={stop("--brand")} stopOpacity={glow} />
              <stop offset="1" style={stop("--brand")} stopOpacity="0" />
            </radialGradient>
            <clipPath id="ec-clip">
              <circle cx={C - 22} cy={C} r="44" />
            </clipPath>
          </defs>

          <path d={wedge(180, 270)} fill="var(--aptitude-soft)" opacity=".7" />
          <path d={wedge(270, 360)} fill="var(--passion-soft)" opacity=".7" />
          <path d={wedge(90, 180)} fill="var(--attitude-soft)" opacity=".7" />
          <path d={wedge(0, 90)} fill="var(--opportunity-soft)" opacity=".7" />
          <circle cx={C} cy={C} r="152" fill="none" stroke="var(--track)" strokeWidth="1.5" />
          <circle cx={C} cy={C} r={R0 + SPAN / 2} fill="none" stroke="var(--line)" strokeDasharray="2 6" strokeLinecap="round" />
          <line x1={C} y1="8" x2={C} y2="312" stroke="var(--line)" strokeWidth="1" />
          <line x1="8" y1={C} x2="312" y2={C} stroke="var(--line)" strokeWidth="1" />

          <Spokes items={data.aptitudes} from={180} to={270} color="var(--aptitude)" delay={100} />
          <Spokes items={data.passions} from={270} to={360} color="var(--passion)" delay={250} />
          <Spokes items={data.attitudes} from={90} to={180} color="var(--attitude)" delay={400} />
          {oppAngles.map((angle, i) => {
            const [x, y] = pt(R0 + SPAN * 0.62, angle);
            const filled = i < data.opportunityFilled;
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r="7"
                fill={filled ? "var(--opportunity)" : "var(--card)"}
                stroke="var(--opportunity)"
                strokeWidth="2.5"
                className="animate-grow"
                style={{ transformBox: "view-box", transformOrigin: `${C}px ${C}px`, animationDelay: `${550 + i * 70}ms` }}
              />
            );
          })}

          <circle cx={C} cy={C} r="70" fill="url(#ec-glow)" className="animate-breathe" style={{ transformBox: "view-box", transformOrigin: `${C}px ${C}px` }} />
          <circle cx={C - 22} cy={C} r="44" fill="var(--card)" stroke="var(--aptitude)" strokeWidth="3" />
          <circle cx={C + 22} cy={C} r="44" fill="var(--card)" fillOpacity=".6" stroke="var(--passion)" strokeWidth="3" />
          <circle cx={C + 22} cy={C} r="44" fill="url(#ec-lens)" clipPath="url(#ec-clip)" className="animate-pop" style={{ transformBox: "view-box", transformOrigin: `${C}px ${C}px`, animationDelay: "700ms" }} />
        </svg>
        {children}
        {!hideLabels && (
          <>
            <span className="absolute start-0 top-0 text-sm font-bold text-aptitude-deep">{labels.aptitude}</span>
            <span className="absolute end-0 top-0 text-sm font-bold text-passion-deep">{labels.passion}</span>
            <span className="absolute bottom-0 start-0 text-sm font-bold text-attitude-deep">{labels.attitude}</span>
            <span className="absolute bottom-0 end-0 text-sm font-bold text-opportunity-deep">{labels.opportunity}</span>
          </>
        )}
      </div>
    </figure>
  );
}
