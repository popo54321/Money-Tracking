// A pie with a hole: the figures of the part picked (or the whole) stand in the middle. Tap a part to pick it.
// The list under it always has every name and amount, so nothing depends on colour alone.
import { useState } from 'react';

export interface Slice {
  id: string;
  label: string;
  value: number;
  /** a CSS colour */
  colour: string;
  /** a picture or two letters shown on the part when it is big enough */
  mark: string;
}

const R = 100;
const HOLE = 62;
const at = (r: number, turn: number) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return [R + r * Math.cos(a), R + r * Math.sin(a)];
};

function ring(from: number, to: number): string {
  // a whole circle can't be drawn as one arc
  const end = Math.min(to, from + 0.9999);
  const big = end - from > 0.5 ? 1 : 0;
  const p = (n: number[]) => n.map((x) => x.toFixed(2)).join(',');
  return `M${p(at(R - 2, from))}A${R - 2},${R - 2} 0 ${big} 1 ${p(at(R - 2, end))}L${p(at(HOLE, end))}A${HOLE},${HOLE} 0 ${big} 0 ${p(at(HOLE, from))}Z`;
}

export function Donut({ slices, title, fmt }: { slices: Slice[]; title: string; fmt: (v: number) => string }) {
  const [picked, setPicked] = useState<string | null>(null);
  // more money back than spending has no slice; the list still shows it
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return null;
  const cur = shown.find((s) => s.id === picked);
  let turn = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" role="img" aria-label={`${title}: ${shown.map((s) => `${s.label} ${fmt(s.value)}`).join(', ')}`}>
        {shown.map((s) => {
          const from = turn;
          turn += s.value / total;
          const [x, y] = at((R - 2 + HOLE) / 2, (from + turn) / 2);
          return (
            <g
              key={s.id}
              className={cur && cur !== s ? 'dim' : ''}
              onClick={() => setPicked(cur === s ? null : s.id)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setPicked(s.id)}
              onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}
            >
              <path d={ring(from, turn)} style={{ fill: s.colour }} />
              {s.value / total >= 0.06 && (
                <>
                  <circle className="mark" cx={x} cy={y} r={11} />
                  <text x={x} y={y} dy="0.36em" textAnchor="middle">
                    {s.mark}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <div className="donut-mid" aria-live="polite">
        <span className="tiny muted">{cur ? cur.label : title}</span>
        <b>{fmt(cur ? cur.value : total)}</b>
        {cur && <span className="tiny muted">{Math.round((cur.value / total) * 100)}%</span>}
      </div>
    </div>
  );
}
