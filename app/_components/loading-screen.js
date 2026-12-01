"use client";

import { useEffect, useState } from "react";

const DEFAULT_STEPS = [
  "Gathering listings from Craigslist and Rentler…",
  "Measuring the drive from every listing to your commute points…",
  "Adding up rent, short-term fees, and utilities…",
  "Ranking by the true cost of your stay…",
  "Checking which places are couple-friendly…",
  "Almost there. Fluffing the pillows…",
];

// Shown while results are prepared. The first visit to a search can take a while (drive times are
// looked up for every listing), so it walks through what is actually happening.
export default function LoadingScreen({ title = "Finding your apartments", steps = DEFAULT_STEPS }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), 2200);
    return () => clearInterval(t);
  }, [steps.length]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center" role="status" aria-live="polite">
      <svg viewBox="0 0 120 120" className="h-32 w-32" aria-hidden="true">
        <ellipse className="af-shadow fill-brand-900" cx="60" cy="108" rx="30" ry="5" />
        <g className="af-bob">
          <path d="M20 54 60 22l40 32v44a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z" className="fill-white stroke-brand-600" strokeWidth="4" strokeLinejoin="round" />
          <path d="M12 58 60 18l48 40" className="fill-none stroke-brand-600" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="34" y="56" width="16" height="14" rx="2" className="af-window" />
          <rect x="70" y="56" width="16" height="14" rx="2" className="af-window af-window-2" />
          <rect x="52" y="76" width="16" height="26" rx="2" className="af-window af-window-3" />
        </g>
      </svg>

      <h2 className="mt-4 font-display text-3xl text-brand-700">{title}</h2>
      <p key={i} className="af-fade-up mt-2 min-h-6 text-sm text-foreground/70">
        {steps[i]}
      </p>

      <div className="mt-6 h-1.5 w-64 overflow-hidden rounded-full bg-brand-100">
        <div className="af-progress h-full w-1/3 rounded-full bg-brand-500" />
      </div>

      <ol className="mt-6 flex gap-1.5" aria-hidden="true">
        {steps.map((s, n) => (
          <li key={s} className={`h-1.5 w-6 rounded-full transition-colors ${n <= i ? "bg-brand-500" : "bg-brand-100"}`} />
        ))}
      </ol>

      {/* Placeholder cards hint at what's coming */}
      <div className="mt-10 w-full space-y-3">
        {[0, 1, 2].map((n) => (
          <div key={n} className="af-shimmer h-24 rounded-2xl border border-brand-100 bg-white" style={{ opacity: 1 - n * 0.25 }} />
        ))}
      </div>
    </div>
  );
}
