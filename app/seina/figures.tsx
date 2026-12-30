"use client";
import { useState } from "react";
import type { WallInput } from "@/lib/seina/design";

export interface ChartPoint { where: string; combo: string; N: number; M: number; MRd: number; util: number }
export interface ChartData { curve: { N: number; M: number }[]; points: ChartPoint[]; governing: ChartPoint | null }

const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

function step(range: number, n: number) {
  const p = 10 ** Math.floor(Math.log10(range / n));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => range / s <= n)!;
}

/** per = yksikön jakaja, seinällä "/m" ja pilarilla tyhjä. */
export function InteractionChart({ r, per = "/m", title = "Kestävyyskäyrä ja kuormitusyhdistelmät" }: { r: ChartData; per?: string; title?: string }) {
  const [hover, setHover] = useState<ChartPoint | null>(null);
  const W = 560, H = 380, L = 62, R = 16, T = 26, B = 44;
  const pts = r.points.filter((p) => Number.isFinite(p.M)).sort((a, b) => b.util - a.util).slice(0, 250);
  const mMax = Math.max(...r.curve.map((p) => p.M), ...pts.map((p) => p.M)) * 1.08;
  const nHi = Math.max(...r.curve.map((p) => p.N), ...pts.map((p) => p.N)) * 1.05;
  const nLo = Math.min(...r.curve.map((p) => p.N), ...pts.map((p) => p.N)) * 1.05;
  const x = (m: number) => L + (m / mMax) * (W - L - R);
  const y = (n: number) => T + ((nHi - n) / (nHi - nLo)) * (H - T - B);
  const sx = step(mMax, 6), sy = step(nHi - nLo, 7);
  const xt = Array.from({ length: Math.floor(mMax / sx) + 1 }, (_, i) => i * sx);
  const yt: number[] = [];
  for (let v = Math.ceil(nLo / sy) * sy + 0; v <= nHi; v += sy) yt.push(v || 0);
  const g = r.governing!;
  const sel = hover ?? g;

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W, py = ((e.clientY - box.top) / box.height) * H;
    let best: ChartPoint | null = null, bd = 28 ** 2;
    for (const p of pts) {
      const dd = (x(p.M) - px) ** 2 + (y(p.N) - py) ** 2;
      if (dd < bd) { bd = dd; best = p; }
    }
    setHover(best);
  };

  return (
    <figure>
      <figcaption>{title}</figcaption>
      <div className="legend">
        <span><b className="k-line" />Kestävyys N<sub>Rd</sub>–M<sub>Rd</sub></span>
        <span><b className="k-dot" />Kuormitusyhdistelmä</span>
        <span><b className="k-gov" />Määräävä</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Normaalivoiman ja momentin yhteisvaikutuskäyrä" onPointerMove={move} onPointerLeave={() => setHover(null)}>
        {yt.map((v) => <g key={v}><line className={v === 0 ? "axis" : "grid"} x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{f(v)}</text></g>)}
        {xt.map((v) => <g key={v}><line className={v === 0 ? "axis" : "grid"} x1={x(v)} x2={x(v)} y1={T} y2={H - B} /><text x={x(v)} y={H - B + 17} textAnchor="middle">{f(v, sx < 1 ? 1 : 0)}</text></g>)}
        <text x={L} y={14} textAnchor="middle">N, kN{per}</text>
        <text x={W - R} y={H - 8} textAnchor="end">M, kNm{per}</text>
        <path className="cap" d={r.curve.map((p, i) => `${i ? "L" : "M"}${x(p.M).toFixed(1)} ${y(p.N).toFixed(1)}`).join("")} />
        {pts.map((p, i) => <circle key={i} className="pt" cx={x(p.M)} cy={y(p.N)} r={4} />)}
        {Number.isFinite(g.M) && <circle className="gov" cx={x(g.M)} cy={y(g.N)} r={7} />}
        {hover && <circle className="hov" cx={x(hover.M)} cy={y(hover.N)} r={9} />}
      </svg>
      <p className="readout" aria-live="polite">
        <strong>{hover ? sel.where : `Määräävä: ${sel.where.toLowerCase()}`}</strong>, {sel.combo}. N<sub>Ed</sub> {f(sel.N)} kN{per}, M<sub>Ed</sub> {f(sel.M, 1)} kNm{per}, M<sub>Rd</sub> {f(sel.MRd, 1)} kNm{per}, käyttöaste {Number.isFinite(sel.util) ? `${f(sel.util * 100)} %` : "ylittyy"}
      </p>
    </figure>
  );
}

export function SectionDrawing({ i }: { i: WallInput }) {
  const W = 1000, pad = 60;
  const xs: number[] = [];
  const n = Math.floor((W - i.phiV) / i.sV);
  const off = (W - n * i.sV) / 2;
  for (let k = 0; k <= n; k++) xs.push(off + k * i.sV);
  const outer = i.cover, vIn = i.cover + (i.verticalOutside ? 0 : i.phiH) + i.phiV / 2;
  const hy = i.verticalOutside ? i.cover + i.phiV + i.phiH / 2 : outer + i.phiH / 2;
  const vy = i.twoLayers ? [vIn, i.h - vIn] : [i.h / 2];
  const hz = i.twoLayers ? [hy, i.h - hy] : [i.h / 2 - i.phiV / 2 - i.phiH / 2];
  const layer = i.twoLayers ? "2 × " : "";
  return (
    <figure>
      <figcaption>Vaakaleikkaus, 1 m kaista</figcaption>
      <svg className="sec" viewBox={`${-20} ${-pad} ${W + 190} ${i.h + pad + 20}`} role="img" aria-label={`Seinän vaakaleikkaus, paksuus ${i.h} mm`}>
        <rect className="conc" x={0} y={0} width={W} height={i.h} />
        {hz.map((yy, k) => <line key={k} className="bar-h" x1={0} x2={W} y1={yy} y2={yy} strokeWidth={Math.max(i.phiH, 5)} />)}
        {vy.map((yy) => xs.map((xx) => <circle key={`${xx}-${yy}`} className="bar-v" cx={xx} cy={yy} r={Math.max(i.phiV / 2, 5)} />))}
        <path className="dim" d={`M${W + 14} 0H${W + 44}M${W + 14} ${i.h}H${W + 44}M${W + 30} 0V${i.h}`} />
        <text x={W + 52} y={i.h / 2 + 10}>{f(i.h)} mm</text>
        <text x={0} y={-22}>Pysty {layer}T{f(i.phiV)} k{f(i.sV)}, vaaka {layer}T{f(i.phiH)} k{f(i.sH)}</text>
      </svg>
    </figure>
  );
}
