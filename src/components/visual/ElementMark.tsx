import type { CSSProperties } from "react";

/**
 * Hero illustration: Aptitude ∩ Passion = the Element, inside a compass ring
 * carrying Attitude and Opportunity. Decorative SVG; all text is HTML (i18n/RTL-safe).
 */
export function ElementMark({
  labels,
  className,
}: {
  labels: { aptitude: string; passion: string; attitude: string; opportunity: string; element: string };
  className?: string;
}) {
  const stop = (v: string): CSSProperties => ({ stopColor: `var(${v})` });
  return (
    <div className={`relative mx-auto aspect-[4/3] w-full max-w-lg ${className ?? ""}`}>
      <svg viewBox="0 0 400 300" className="absolute inset-0 h-full w-full flip-rtl" aria-hidden>
        <defs>
          <linearGradient id="em-lens" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={stop("--aptitude")} />
            <stop offset=".5" style={stop("--brand")} />
            <stop offset="1" style={stop("--passion")} />
          </linearGradient>
          <radialGradient id="em-glow">
            <stop offset="0" style={stop("--brand")} stopOpacity=".35" />
            <stop offset="1" style={stop("--brand")} stopOpacity="0" />
          </radialGradient>
          <clipPath id="em-clip">
            <circle cx="160" cy="150" r="88" />
          </clipPath>
        </defs>

        {/* compass ring */}
        <g className="origin-center animate-spin-slow" style={{ transformBox: "view-box", transformOrigin: "200px 150px" }}>
          <circle cx="200" cy="150" r="140" fill="none" stroke="var(--track)" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" />
          <circle cx="200" cy="10" r="3" fill="var(--ink-faint)" />
          <circle cx="200" cy="290" r="3" fill="var(--ink-faint)" />
        </g>
        <circle cx="96" cy="250" r="9" fill="var(--attitude)" />
        <circle cx="96" cy="250" r="16" fill="none" stroke="var(--attitude)" strokeOpacity=".35" strokeWidth="2" />
        <circle cx="306" cy="52" r="9" fill="var(--opportunity)" />
        <circle cx="306" cy="52" r="16" fill="none" stroke="var(--opportunity)" strokeOpacity=".35" strokeWidth="2" />

        {/* glow + circles */}
        <circle cx="200" cy="150" r="90" fill="url(#em-glow)" className="animate-breathe" style={{ transformBox: "view-box", transformOrigin: "200px 150px" }} />
        <circle cx="160" cy="150" r="88" fill="var(--aptitude-soft)" fillOpacity=".75" stroke="var(--aptitude)" strokeWidth="2.5" />
        <circle cx="240" cy="150" r="88" fill="var(--passion-soft)" fillOpacity=".75" stroke="var(--passion)" strokeWidth="2.5" />
        <circle cx="240" cy="150" r="88" fill="url(#em-lens)" clipPath="url(#em-clip)" />
        <path d="M200 72 Q 214 150 200 228" fill="none" stroke="white" strokeOpacity=".35" strokeWidth="2" clipPath="url(#em-clip)" />
      </svg>

      {/* Labels as HTML so they translate and mirror correctly */}
      <span className="absolute start-[21%] top-1/2 -translate-y-1/2 text-sm font-bold text-aptitude-deep sm:text-base">{labels.aptitude}</span>
      <span className="absolute end-[21%] top-1/2 -translate-y-1/2 text-end text-sm font-bold text-passion-deep sm:text-base">{labels.passion}</span>
      <span className="absolute start-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-card/90 px-3 py-1 text-xs font-bold text-brand shadow-soft rtl:translate-x-1/2 sm:text-sm">
        {labels.element}
      </span>
      <span className="absolute bottom-[3%] start-[2%] text-xs font-semibold text-attitude-deep sm:text-sm">{labels.attitude}</span>
      <span className="absolute end-[1%] top-[4%] text-xs font-semibold text-opportunity-deep sm:text-sm">{labels.opportunity}</span>
    </div>
  );
}
