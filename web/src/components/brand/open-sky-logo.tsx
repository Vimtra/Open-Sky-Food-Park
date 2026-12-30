"use client";

import { useId, type CSSProperties } from "react";
import { cn } from "../ui";
import { SKY_PEN, SKY_PEN_WIDTH } from "./sky-pen";

/*
 * Open Sky Food Park wordmark: the client's final logo (Assets/Final, 2026-12-29), which drops the chef hat.
 * Inline so each part can animate.
 * "compact" is the official logo: it stops under FOOD PARK. "full" adds the tagline row, for promotional pieces only.
 * The wordmark is white, so it only works on dark (night) surfaces.
 */
const RAMP = ["#fff33b", "#fee62d", "#fdd51b", "#fdca0f", "#fdc70c", "#f3903f", "#ed683c", "#e93e3a"];
const AT = [0, 0.04, 0.12, 0.2, 0.28, 0.67, 0.89, 1];

const VIEW = { full: "70 850 1860 715", compact: "70 850 1860 625" } as const;

export function OpenSkyLogo({
  variant = "compact",
  animate = false,
  className,
  title = "Open Sky Food Park",
}: {
  variant?: keyof typeof VIEW;
  /** Plays the one-time intro (letters rise, Sky paints in, tagline lights up). */
  animate?: boolean;
  className?: string;
  title?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const g = (n: number) => `${uid}-g${n}`;
  const stops = (reverse = false) =>
    AT.map((o, i) => <stop key={o} offset={o} stopColor={reverse ? RAMP[RAMP.length - 1 - i] : RAMP[i]} />);

  return (
    <svg
      viewBox={VIEW[variant]}
      role="img"
      aria-label={title}
      className={cn("block h-auto overflow-visible", animate && "logo-intro", className ?? "w-full")}
    >
      <defs>
        <linearGradient id={g(1)} x1="882.55" y1="1138.65" x2="882.04" y2="1332.65" gradientUnits="userSpaceOnUse">
          {stops()}
        </linearGradient>
        <linearGradient id={g(2)} x1="1807.35" y1="957.88" x2="1808.06" y2="1037.6" gradientUnits="userSpaceOnUse">
          {stops()}
        </linearGradient>
        <linearGradient id={g(3)} x1="1825.95" y1="987.18" x2="1827.93" y2="1056.19" gradientUnits="userSpaceOnUse">
          {stops()}
        </linearGradient>
        <linearGradient id={g(4)} x1="1733.04" y1="990" x2="1733.39" y2="1016.92" gradientUnits="userSpaceOnUse">
          {stops()}
        </linearGradient>
        <linearGradient id={g(5)} x1="1537.39" y1="914.75" x2="1544.08" y2="1318.85" gradientUnits="userSpaceOnUse">
          {stops()}
        </linearGradient>
        <linearGradient id={g(6)} x1="188.79" y1="1405.66" x2="384.39" y2="1405.66" gradientUnits="userSpaceOnUse">
          {stops(true)}
        </linearGradient>
        <linearGradient id={g(7)} x1="1593.79" y1="1405.66" x2="1789.39" y2="1405.66" gradientUnits="userSpaceOnUse">
          {stops()}
        </linearGradient>
        {animate && (
          <mask id={`${uid}-sky`} maskUnits="userSpaceOnUse" x="1100" y="850" width="900" height="550">
            <g fill="none" stroke="#fff" strokeWidth={SKY_PEN_WIDTH} strokeLinecap="round" strokeLinejoin="round">
              {SKY_PEN.map(([d, delay, dur]) => (
                <path key={d} className="lg-pen" pathLength={1} d={d} style={{ "--d": `${delay}ms`, "--t": `${dur}ms` } as CSSProperties} />
              ))}
            </g>
            {/* Catches the thin tips the pen misses once the writing is done. */}
            <rect className="lg-pen-done" fill="#fff" x="1100" y="850" width="900" height="550" />
          </mask>
        )}
      </defs>


      <g fill="#fff">
        <path className="lg-letter" style={{ "--i": 0 } as CSSProperties} d="M395.42,914.79c-129.6-18-224.1,89.1-224.1,89.1-56.7,72.3-54.9,137.1-54.9,137.1-3,91.2,63.9,132,63.9,132,79.2,54.9,176.4,18.9,176.4,18.9,135.9-47.7,159.3-178.2,159.3-178.2,42.3-178.2-120.6-198.9-120.6-198.9ZM439.22,1139.19s-21.6,58.5-65.7,90c0,0-52.02,47.33-103.34,35.32l32.76-83.77s3.45-10.65,15.45-12.3c0,0,23.4.9,39.9-28.95l42.15-105.45s3.15-13.35-8.1-4.5l-47.55,84s-10.39,8.4-9.32-4.05l37.22-83.7s3.9-15-7.8-5.1l-49.2,85.05s-9.15,5.25-8.25-4.95l37.35-83.48s2.55-12.37-8.25-3.97l-53.1,85.95-10.35,20.25s-5.4,17.55,3.75,30.3c0,0,12.75,12.3,3.45,22.2l-44.85,81-.14.15c-12.41-6.22-25.41-15.92-32.33-30.75,0,0-34.8-43.65-6.15-122.85,0,0,20.16-96.74,122.86-137.4,0,0,59.54-30.6,109.34,11.4,0,0,25.95,23.4,28.2,65.25,0,0,4.5,50.4-18,100.35Z" />
        <path className="lg-letter" style={{ "--i": 1 } as CSSProperties} d="M711.77,1012.29c-25.65-23.55-77.18-6.23-77.18-6.23,0,0-19.8,11.93-32.4,29.03l2.03-18.45s-2.25-10.8-17.78-12.6l-19.57.22s-12.98-1.05-23.03,8.03l-45,267.6s-4.65,18.16,14.25,23.59h26.78s17.1-.42,22.5-12.57l17.1-103.27s11.92,17.77,37.35,21.15c0,0,52.87,6.52,87.07-33.53,0,0,26.78-23.47,34.65-74.7v-40.5s-1.12-24.22-26.77-47.77ZM659.79,1137.46c-17.32,31.5-41.35,33.53-41.35,33.53h-11.75c-19.8-3.15-21.6-15.75-21.6-15.75l12.38-70.65c14.4-42.75,43.42-44.78,43.42-44.78h11.03c17.1,5.85,20.92,19.58,20.92,19.58,11.03,37.8-13.05,78.07-13.05,78.07Z" />
        <path className="lg-letter" style={{ "--i": 2 } as CSSProperties} d="M884.12,992.71h-21.83s-40.95,2.48-78.3,38.25c0,0-25.87,20.18-36,74.44v25.69s2.48,64.35,79.88,72.67h22.95s56.92-3.37,82.12-46.57c0,0,3.15-7.88,1.13-11.93-2.03-4.05-7.43-8.55-7.43-8.55,0,0-6.07-.9-7.87,2.03-1.8,2.92-32.63,24.3-56.93,27.22l-15.07.23s-29.93-3.38-34.43-32.4l-.22-8.55s52.42-1.58,79.65-13.5c0,0,30.15-6.3,48.37-33.53,0,0,5.18-6.97,5.85-18.45v-13.72s-.22-42.98-61.87-53.33ZM887.94,1062.24s-6.97,28.8-73.57,32.4c0,0,4.27-38.48,39.82-62.33,0,0,47.7-19.12,33.75,29.93Z" />
        <path className="lg-letter" style={{ "--i": 3 } as CSSProperties} d="M948.69,1165.51l28.8-161.55s.9-10.12,18-12.82h27.9s12.83-.23,16.2,12.37l-2.7,21.38s17.55-23.63,39.83-32.18,49.95-4.5,49.95-4.5c0,0,36.9,8.1,39.15,42.97,0,0,2.02,9.67-3.15,41.62l-19.35,102.6s1.35,9.9-24.07,12.83h-16.43s-18.45,1.58-21.6-16.65l19.8-114.52s4.05-23.18-13.5-28.35h-11.02s-26.33,4.5-42.75,40.05c0,0-4.72,11.25-11.47,49.05l-11.02,60.53s2.47,13.27-24.53,15.97h-19.12s-18.68-3.37-18.9-15.97,0-12.83,0-12.83Z" />
      </g>

      <path className="lg-swoosh" fill={`url(#${g(1)})`} d="M585.09,1332.39c279.15-111.15,594-41.85,594-41.85-21.6-21.15-27.82-49.95-27.82-49.95-370.35-47.7-566.18,91.8-566.18,91.8Z" />
      <path className="lg-sky" mask={animate ? `url(#${uid}-sky)` : undefined} fill={`url(#${g(5)})`} d="M1906.52,1063.81c-2.93-13.5-23.4-16.88-23.4-16.88h-20.47c-16.43,1.8-18.23,9.9-18.23,9.9l-20.25,56.92c-17.32,39.15-42.75,59.1-42.75,59.1-41.85,39.82-34.42-9.68-34.42-9.68,4.28-22.5,27.67-82.12,27.67-82.12,4.05-9,1.35-17.78,1.35-17.78-3.82-11.7-22.73-14.85-22.73-14.85l-18.22.68c-17.55.67-17.55,9.67-17.55,9.67-18.45,43.2-30.38,93.15-30.38,93.15,1.12,6.75-4.5,11.93-4.5,11.93-29.03,37.57-59.18,9.45-59.18,9.45-29.47-23.85-41.62-44.78-41.62-44.78,41.4-16.65,64.8-32.17,64.8-32.17,23.18-12.83,29.47-23.18,29.47-23.18,8.55-16.2-3.15-25.88-3.15-25.88-16.88-15.75-34.88-10.8-34.88-10.8-7.2,0-8.32,6.75-8.32,6.75-26.32,33.08-77.18,65.03-77.18,65.03l53.32-156.15c4.95-17.55-15.75-25.42-15.75-25.42-10.12-4.73-32.85-3.38-32.85-3.38-15.3,1.35-17.55,10.95-17.55,10.95-36.3,102.3-75.6,263.7-75.6,263.7-2.25,10.8-1.12,18.22-1.12,18.22,2.7,15.53,21.83,18.22,21.83,18.22l22.05.22c17.1-.9,18.23-13.05,18.23-13.05l14.18-62.1,38.92,48.38c17.1,20.93,39.08,21.23,39.08,21.23h12.82c35.32-1.8,54.22-43.43,54.22-43.43,2.47,39.82,37.8,42.3,37.8,42.3l18,.22c34.65-2.25,67.28-42.53,67.28-42.53-26.55,85.95-49.28,92.03-49.28,92.03-14.85,10.8-31.5,6.3-31.5,6.3-20.92-7.42-48.82-12.38-48.82-12.38,0,0-46.57-4.95-76.72-1.57s-133.42,25.65-133.42,25.65c-118.35,18.67-169.65-1.12-169.65-1.12,67.5-4.95,99.9-32.4,99.9-32.4,56.7-39.15,55.12-92.47,55.12-92.47l-.45-15.3c-1.8-32.4-33.97-63.9-33.97-63.9l-60.07-50.4c-25.65-19.58-29.7-37.8-29.7-37.8-1.35-8.1.9-20.47.9-20.47,19.35-46.8,69.75-51.53,69.75-51.53l18.68.67c34.42,2.92,42.52,31.5,42.52,31.5l-.45,14.4c-3.38,21.6-21.23,35.1-21.23,35.1-4.5,8.4,2.4,8.4,2.4,8.4h16.2c25.5-5.7,35.1-24.6,35.1-24.6,19.5-27.6,3.3-58.2,3.3-58.2-18-37.8-80.4-43.8-80.4-43.8h-24c-22.5,1.8-40.5,6.6-40.5,6.6-36.3,10.5-57.9,30.9-57.9,30.9-36,31.2-38.55,63.15-38.55,63.15v22.2c4.05,29.25,38.7,58.5,38.7,58.5l42.3,33.3c42.3,37.35,42.3,58.95,42.3,58.95,3.15,52.65-36,71.55-36,71.55-25.2,21.15-65.7,15.3-65.7,15.3-49.5-8.1-42.75-49.05-42.75-49.05,19.8-59.4,63.9-36,63.9-36,6.9-10.57-9.6-24.3-9.6-24.3-26.55-20.7-65.7-1.8-65.7-1.8-40.95,19.35-45.68,62.55-45.68,62.55-2.47,11.03,0,20.7,0,20.7,5.62,48.38,45.53,68.55,45.53,68.55,61.67,30.37,134.55,30.15,134.55,30.15l68.93,1.35c107.62-14.85,169.2-19.35,169.2-19.35l43.88,1.12s66.6,10.8,75.83,15.53,28.8,6.07,28.8,6.07h16.88c15.98-.22,31.95-9.22,31.95-9.22,41.17-15.75,65.47-96.07,65.47-96.07l47.25-141.3c3.6-8.32,1.8-19.35,1.8-19.35Z" />
      <path className="lg-spark" style={{ "--i": 1 } as CSSProperties} fill={`url(#${g(2)})`} d="M1811.94,965.41c21.9-15.3,33-32.7,33-32.7,10.8-31.8-19.5-18-19.5-18-35.1,22.2-57.9,92.7-57.9,92.7,0,0,22.5-26.7,44.4-42Z" />
      <path className="lg-spark" style={{ "--i": 2 } as CSSProperties} fill={`url(#${g(3)})`} d="M1842.54,992.41c-29.4,7.2-50.4,32.7-50.4,32.7,10.2-5.1,24-4.8,34.52-7.8s25.18-5.1,25.18-5.1c25.5-21.9-9.3-19.8-9.3-19.8Z" />
      <path className="lg-spark" style={{ "--i": 0 } as CSSProperties} fill={`url(#${g(4)})`} d="M1738.44,1007.41c5.62-12.22,6.3-35.02,6.3-35.02,3.6-17.78-1.58-31.95-1.58-31.95-19.57-29.7-24.07,6.53-24.07,6.53.45,9.45,9,27.67,9,27.67,6.3,16.65,10.35,32.77,10.35,32.77Z" />

      <path className="lg-dash-l" fill={`url(#${g(6)})`} d="M379.59,1398.76s10.8,6.3,0,13.8l-190.8-6.9,190.8-6.9Z" />
      <path className="lg-dash-r" fill={`url(#${g(7)})`} d="M1598.59,1398.76s-10.8,6.3,0,13.8l190.8-6.9-190.8-6.9Z" />

      <g fill="#fff" style={{ fontFamily: "var(--font-logo), Montserrat, sans-serif" }}>
        <text className="lg-name" transform="translate(461.084 1444.166)" fontSize="105">
          <tspan letterSpacing=".52em" x="0" y="0">F</tspan>
          <tspan letterSpacing=".5em" x="114.55" y="0">O</tspan>
          <tspan letterSpacing=".52em" x="252.42" y="0">OD </tspan>
          <tspan letterSpacing=".48em" x="612.15" y="0">P</tspan>
          <tspan letterSpacing=".52em" x="733.21" y="0">ARK</tspan>
        </text>
        {variant === "full" && (
          <g fontSize="45" letterSpacing=".45em">
            {/* Order of appearance: word, dot, word, dot... (--i). Text sits inside a positioned group so the pop can scale it in place. */}
            <g transform="translate(205.394 1537.513)">
              <text className="lg-tag" style={{ "--i": 0 } as CSSProperties}>FOOD</text>
            </g>
            <circle className="lg-bulb" style={{ "--i": 1 } as CSSProperties} fill="#f9c81d" cx="481.84" cy="1521.71" r="10.26" />
            <g transform="translate(562.371 1537.513)">
              <text className="lg-tag" style={{ "--i": 2 } as CSSProperties}>FUN</text>
            </g>
            <circle className="lg-bulb" style={{ "--i": 3 } as CSSProperties} fill="#f9c81d" cx="781.99" cy="1521.71" r="10.26" />
            <g transform="translate(866.206 1537.465)">
              <text className="lg-tag" style={{ "--i": 4 } as CSSProperties}>MUSIC</text>
            </g>
            <circle className="lg-bulb" style={{ "--i": 5 } as CSSProperties} fill="#f9c81d" cx="1177" cy="1521.71" r="10.26" />
            <g transform="translate(1260.841 1537.513)">
              <text className="lg-tag" style={{ "--i": 6 } as CSSProperties}>LIVE SCREEN</text>
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}
