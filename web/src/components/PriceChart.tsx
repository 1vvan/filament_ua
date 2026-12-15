import { useEffect, useMemo, useState } from 'react';
import { uah } from '../lib/format';

interface Props {
  productKey: string;
  shard: number;
}

/** Графік мінімальної ціни за 90 днів (SVG, без бібліотек) */
export default function PriceChart({ productKey, shard }: Props) {
  const [points, setPoints] = useState<[string, number][] | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    fetch(`/data/history/${shard}.json`)
      .then((r) => r.json())
      .then((d: Record<string, [string, number][]>) => setPoints(d[productKey] ?? []))
      .catch(() => setPoints([]));
  }, [productKey, shard]);

  const W = 640;
  const H = 200;
  const P = { l: 8, r: 8, t: 16, b: 24 };

  const geo = useMemo(() => {
    if (!points || points.length === 0) return null;
    const prices = points.map((p) => p[1]);
    let min = Math.min(...prices);
    let max = Math.max(...prices);
    if (min === max) {
      min -= 20;
      max += 20;
    }
    const pad = (max - min) * 0.15;
    min -= pad;
    max += pad;
    const x = (i: number) => P.l + (points.length === 1 ? (W - P.l - P.r) / 2 : (i / (points.length - 1)) * (W - P.l - P.r));
    const y = (v: number) => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
    const area = `${line} L${x(points.length - 1)},${H - P.b} L${x(0)},${H - P.b} Z`;
    return { x, y, line, area, lo: Math.min(...prices), hi: Math.max(...prices) };
  }, [points]);

  if (points === null) return <div className="skeleton h-[200px] w-full rounded-xl" />;
  if (!geo) return <p className="py-10 text-center text-sm text-zinc-500">Історія цін з'явиться після кількох оновлень.</p>;

  const h = hover !== null ? points[hover] : points[points.length - 1];
  const fmtDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });

  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between text-sm">
        <span>
          <b className="text-lg">{uah(h[1])}</b> <span className="text-zinc-500">· {fmtDay(h[0])}</span>
        </span>
        <span className="text-zinc-500">
          мін. {uah(geo.lo)} · макс. {uah(geo.hi)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((rel - P.l) / (W - P.l - P.r)) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="Графік зміни мінімальної ціни"
      >
        <defs>
          <linearGradient id="pc-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-accent-500)" stopOpacity="0.25" />
            <stop offset="1" stopColor="var(--color-accent-500)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={geo.area} fill="url(#pc-fill)" />
        <path d={geo.line} fill="none" stroke="var(--color-accent-500)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {hover === null && (
          <circle cx={geo.x(points.length - 1)} cy={geo.y(points[points.length - 1][1])} r="4.5" fill="var(--color-accent-500)" stroke="white" strokeWidth="2" />
        )}
        {hover !== null && (
          <g>
            <line x1={geo.x(hover)} x2={geo.x(hover)} y1={P.t} y2={H - P.b} stroke="currentColor" strokeOpacity="0.2" strokeDasharray="3 3" />
            <circle cx={geo.x(hover)} cy={geo.y(points[hover][1])} r="5" fill="var(--color-accent-500)" stroke="white" strokeWidth="2" />
          </g>
        )}
        <text x={P.l} y={H - 6} className="fill-zinc-400 text-[11px]">
          {fmtDay(points[0][0])}
        </text>
        <text x={W - P.r} y={H - 6} textAnchor="end" className="fill-zinc-400 text-[11px]">
          {fmtDay(points[points.length - 1][0])}
        </text>
      </svg>
    </div>
  );
}
