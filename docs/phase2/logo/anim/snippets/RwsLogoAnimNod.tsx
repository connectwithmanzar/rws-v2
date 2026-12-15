// RwsLogoAnimNod.tsx: The dot nods down once and returns, like ticking off a list (760 ms, after a 200 ms pause). Plays once on mount and again on hover (pointer devices only).
// No runtime library. CSS/SVG only. Replay: change the replayKey prop.
import type { CSSProperties } from "react";

const css = `.rwsC-dot{transform-box:fill-box;transform-origin:50% 50%;animation:rwsC-nod 760ms cubic-bezier(0.65, 0, 0.35, 1) 200ms both}
@keyframes rwsC-nod{0%{transform:translateY(0)}36%{transform:translateY(5.5px)}68%{transform:translateY(-1.2px)}100%{transform:translateY(0)}}
@media (hover:hover){.rwsC-hover:hover .rwsC-dot{animation:rwsC-nod 760ms cubic-bezier(0.65, 0, 0.35, 1)}}
@media (prefers-reduced-motion: reduce){.rwsC *{animation:none !important}}`;

export function RwsLogoAnimNod({ size = 40, replayKey = 0, title = "Remote Work Syndicate logo: the dot nods once", style }: {
  size?: number; replayKey?: number; title?: string; style?: CSSProperties;
}) {
  return (
    <svg
      key={replayKey}
      xmlns="http://www.w3.org/2000/svg"
      className="rwsC"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={title}
      style={style}
    >
      <style>{css}</style>
      <g className="rwsC-hover"><path className="rwsC-r" d="M37.14 31.83 L37.82 30.69 L38.43 29.87 L39.03 29.19 L39.64 28.63 L40.25 28.16 L41.09 27.67 L42.01 27.28 L42.75 27.06 L43.84 26.84 L44.74 26.75 L46.04 26.71 L47.09 26.75 L49.75 27.06 L53.08 27.77 L55.83 16.56 L53.74 16.08 L51.68 15.68 L49.53 15.38 L47.88 15.23 L46.22 15.17 L44.53 15.19 L42.83 15.33 L41.55 15.52 L39.82 15.89 L38.1 16.42 L36.4 17.11 L34.92 17.89 L33.32 18.92 L32.15 19.83 L30.85 21.04 L29.82 22.17 L24.66 22.17 L24.66 57.5 L37.14 57.5Z" fill="#1E2340"/><g className="rwsC-dotwrap"><path className="rwsC-dot" d="M8.17 14.51A8.01 8.01 0 1 0 24.19 14.51A8.01 8.01 0 1 0 8.17 14.51Z" fill="#E4572E"/></g></g>
    </svg>
  );
}
