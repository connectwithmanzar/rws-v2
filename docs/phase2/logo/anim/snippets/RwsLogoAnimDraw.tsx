// RwsLogoAnimDraw.tsx: The r draws on (stem, then shoulder), then the dot pops in (about 1.2 s). Plays once on mount.
// No runtime library. CSS/SVG only. Replay: change the replayKey prop.
import type { CSSProperties } from "react";

const css = `.rwsB-stem{stroke-dasharray:1;stroke-dashoffset:0;animation:rwsB-stem 520ms cubic-bezier(0.16, 1, 0.3, 1) both}
.rwsB-shoulder{stroke-dasharray:1;stroke-dashoffset:0;animation:rwsB-shoulder 420ms cubic-bezier(0.16, 1, 0.3, 1) 380ms both}
.rwsB-dot{transform-box:fill-box;transform-origin:50% 50%;animation:rwsB-pop 460ms linear(0, 0.22 8%, 0.62 18%, 0.9 28%, 1.05 38%, 1.09 46%, 1.06 56%, 1.01 68%, 0.99 80%, 1) 760ms both}
@keyframes rwsB-stem{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes rwsB-shoulder{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes rwsB-pop{0%{transform:scale(.2);opacity:0}35%{opacity:1}100%{transform:scale(1);opacity:1}}
@media (prefers-reduced-motion: reduce){.rwsB *{animation:none !important}}`;

export function RwsLogoAnimDraw({ size = 40, replayKey = 0, title = "Remote Work Syndicate logo: the r draws on, then the dot pops", style }: {
  size?: number; replayKey?: number; title?: string; style?: CSSProperties;
}) {
  return (
    <svg
      key={replayKey}
      xmlns="http://www.w3.org/2000/svg"
      className="rwsB"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={title}
      style={style}
    >
      <style>{css}</style>
      <mask id="rwsB-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><path className="rwsB-stem" d="M30.9 18.5 L30.9 57.5" pathLength="1" stroke="#fff" stroke-width="15" fill="none"/><path className="rwsB-shoulder" d="M30.9 31.59 C35.61 19.81 45.03 19.81 54.46 22.17" pathLength="1" stroke="#fff" stroke-width="15" fill="none" stroke-linecap="butt"/></mask><path className="rwsB-r" d="M37.14 31.83 L37.82 30.69 L38.43 29.87 L39.03 29.19 L39.64 28.63 L40.25 28.16 L41.09 27.67 L42.01 27.28 L42.75 27.06 L43.84 26.84 L44.74 26.75 L46.04 26.71 L47.09 26.75 L49.75 27.06 L53.08 27.77 L55.83 16.56 L53.74 16.08 L51.68 15.68 L49.53 15.38 L47.88 15.23 L46.22 15.17 L44.53 15.19 L42.83 15.33 L41.55 15.52 L39.82 15.89 L38.1 16.42 L36.4 17.11 L34.92 17.89 L33.32 18.92 L32.15 19.83 L30.85 21.04 L29.82 22.17 L24.66 22.17 L24.66 57.5 L37.14 57.5Z" fill="#1E2340" mask="url(#rwsB-mask)"/><g className="rwsB-dotwrap"><path className="rwsB-dot" d="M8.17 14.51A8.01 8.01 0 1 0 24.19 14.51A8.01 8.01 0 1 0 8.17 14.51Z" fill="#E4572E"/></g>
    </svg>
  );
}
