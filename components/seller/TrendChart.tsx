'use client';

import { useEffect, useRef, useState } from 'react';
import { niceMax } from '@/lib/seller/performance';

export interface TrendPoint { label: string; value: number }

const HEIGHT = 170;
const PAD = { top: 12, right: 12, bottom: 24, left: 44 };

/** Single-series line with a light wash, an end dot and a value readout under the pointer. */
export function TrendChart({ title, points, format, compact }: {
  title: string; points: TrendPoint[]; format: (value: number) => string; compact: (value: number) => string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const top = niceMax(Math.max(...points.map((p) => p.value), 0));
  const innerWidth = width - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (points.length > 1 ? (index / (points.length - 1)) * innerWidth : 0);
  const y = (value: number) => PAD.top + innerHeight - (value / top) * innerHeight;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const base = PAD.top + innerHeight;
  const last = points.length - 1;
  const shown = active !== null && active <= last ? active : null;
  const every = Math.max(1, Math.ceil(points.length / 5));

  function track(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - PAD.left) / innerWidth;
    setActive(Math.min(last, Math.max(0, Math.round(ratio * last))));
  }

  return (
    <div ref={frame} className="min-w-0">
      <p className="flex min-h-5 justify-between gap-3 text-xs text-neutral-600">
        <span>{title}</span>
        {shown !== null && <span><strong className="font-semibold text-neutral-900">{format(points[shown].value)}</strong> · {points[shown].label}</span>}
      </p>
      <svg role="img" aria-label={`Grafik ${title}`} width={width} height={HEIGHT} className="block touch-pan-y" onPointerMove={track} onPointerDown={track} onPointerLeave={() => setActive(null)}>
        {[0, 0.5, 1].map((step) => (
          <g key={step}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(top * step)} y2={y(top * step)} className="stroke-neutral-200" />
            <text x={PAD.left - 6} y={y(top * step) + 4} textAnchor="end" className="fill-neutral-600 text-[10px]">{compact(top * step)}</text>
          </g>
        ))}
        {points.length > 1 && <path d={`${line}L${x(last)},${base}L${x(0)},${base}Z`} className="fill-accent opacity-10" />}
        <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-accent" />
        {shown !== null && <line x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={base} className="stroke-neutral-400" />}
        {points.length > 0 && <circle cx={x(shown ?? last)} cy={y(points[shown ?? last].value)} r={4.5} strokeWidth={2} className="fill-accent stroke-white" />}
        {points.map((p, i) => (i % every === 0 && last - i >= every) || i === last
          ? <text key={p.label} x={x(i)} y={HEIGHT - 6} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'} className="fill-neutral-600 text-[10px]">{p.label}</text> : null)}
      </svg>
      <details className="mt-1 text-xs text-neutral-700">
        <summary className="cursor-pointer py-1">Lihat angka</summary>
        <table className="w-full"><tbody>
          {points.map((p) => <tr key={p.label} className="border-t border-neutral-100"><th scope="row" className="py-1 text-left font-normal">{p.label}</th><td className="py-1 text-right tabular-nums">{format(p.value)}</td></tr>)}
        </tbody></table>
      </details>
    </div>
  );
}
