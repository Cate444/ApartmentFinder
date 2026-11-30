"use client";

import { useState } from "react";

// Horizontal bar chart: couple-friendly units per city. One series, so no legend (the title names it).
// Colors from the dataviz reference palette (series-1 blue), with separate light/dark steps.
const styles = `
.viz-root {
  --series-1: #2a78d6;
  --text-primary: #0b0b0b;
  --text-secondary: #52514e;
  --grid: #e4e3df;
  --tooltip-bg: #ffffff;
  --tooltip-border: #d6d5d0;
}
@media (prefers-color-scheme: dark) {
  .viz-root {
    --series-1: #3987e5;
    --text-primary: #f0efec;
    --text-secondary: #c3c2b7;
    --grid: #383835;
    --tooltip-bg: #232322;
    --tooltip-border: #44443f;
  }
}
`;

const money = (n) => `$${Math.round(n).toLocaleString()}`;

export default function CityChart({ rows }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(...rows.map((r) => r.count), 1);

  return (
    <figure className="viz-root relative">
      <style>{styles}</style>
      <figcaption className="mb-3 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
        Couple-friendly units by city
      </figcaption>
      <ul className="space-y-1" onMouseLeave={() => setHover(null)}>
        {rows.map((r, i) => (
          <li
            key={r.city}
            // The whole row is the hover target (bigger than the bar itself)
            className="grid cursor-default grid-cols-[8rem_1fr] items-center gap-3 py-0.5"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            tabIndex={0}
            aria-label={`${r.city}: ${r.count} units, median rent ${money(r.median)} per month`}
          >
            <span className="truncate text-right text-xs" style={{ color: "var(--text-secondary)" }}>
              {r.city}
            </span>
            <span className="flex items-center gap-2" style={{ borderLeft: "1px solid var(--grid)" }}>
              <span
                className="block h-3.5"
                style={{
                  width: `${(r.count / max) * 85}%`,
                  minWidth: 3,
                  background: "var(--series-1)",
                  borderRadius: "0 4px 4px 0", // rounded data end, square at the baseline
                  opacity: hover === null || hover === i ? 1 : 0.45,
                }}
              />
              <span className="text-xs tabular-nums" style={{ color: "var(--text-primary)" }}>
                {r.count}
              </span>
            </span>
          </li>
        ))}
      </ul>

      {hover !== null && (
        <div
          role="status"
          className="pointer-events-none absolute right-0 top-0 rounded-md px-3 py-2 text-xs shadow-sm"
          style={{
            background: "var(--tooltip-bg)",
            border: "1px solid var(--tooltip-border)",
            color: "var(--text-primary)",
          }}
        >
          <div className="font-medium">{rows[hover].city}</div>
          <div style={{ color: "var(--text-secondary)" }}>
            {rows[hover].count} units · median {money(rows[hover].median)}/mo
          </div>
          <div style={{ color: "var(--text-secondary)" }}>
            range {money(rows[hover].min)}–{money(rows[hover].max)}
          </div>
        </div>
      )}
    </figure>
  );
}
