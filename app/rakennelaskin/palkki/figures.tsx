"use client";
import { useState } from "react";
import type { BeamInput, BeamResult } from "@/lib/palkki/design";
import type { Effects } from "@/lib/palkki/statics";

const f = (x: number, n = 0) => (Math.abs(x) < 0.5 * 10 ** -n ? 0 : x).toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

function step(range: number, n: number) {
  const p = 10 ** Math.floor(Math.log10(range / n));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => range / s <= n)!;
}

const W = 560, LM = 56, RM = 16;

interface PanelProps {
  xs: number[]; hi: number[]; lo: number[]; limits: { v: number; label: string }[];
  title: string; down: boolean; height: number; at: number | null; onAt: (k: number | null) => void;
}

function Panel({ xs, hi, lo, limits, title, down, height, at, onAt }: PanelProps) {
  const T = 26, B = 24, L = xs[xs.length - 1];
  const all = [0, ...hi, ...lo, ...limits.map((l) => l.v)];
  let max = Math.max(...all), min = Math.min(...all);
  if (max - min < 1e-9) max = 1;
  const pad = (max - min) * 0.08; max += max > 0 ? pad : 0; min -= min < 0 ? pad : 0;
  const x = (v: number) => LM + (v / L) * (W - LM - RM);
  const y = (v: number) => T + ((down ? v - min : max - v) / (max - min)) * (height - T - B);
  const sy = step(max - min, 5), sx = step(L, 7);
  const ticks: number[] = [];
  for (let k = Math.ceil(min / sy); k * sy <= max; k++) ticks.push(k * sy);
  const line = (a: number[]) => a.map((v, k) => `${k ? "L" : "M"}${x(xs[k]).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const area = `${line(hi)}${lo.map((v, k) => [xs[k], v]).reverse().map(([a, v]) => `L${x(a).toFixed(1)} ${y(v).toFixed(1)}`).join("")}Z`;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const v = (((e.clientX - box.left) / box.width) * W - LM) / (W - LM - RM) * L;
    onAt(xs.reduce((b, a, k) => (Math.abs(a - v) < Math.abs(xs[b] - v) ? k : b), 0));
  };
  return (
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`${title} palkin matkalla, arvot taulukossa kuvan alla`} onPointerMove={move} onPointerLeave={() => onAt(null)}>
      {ticks.map((v) => <g key={v}><line className={v === 0 ? "axis" : "grid"} x1={LM} x2={W - RM} y1={y(v)} y2={y(v)} /><text x={LM - 8} y={y(v) + 4} textAnchor="end">{f(v, sy < 1 ? 1 : 0)}</text></g>)}
      {Array.from({ length: Math.floor(L / sx + 1e-9) + 1 }, (_, k) => k * sx).map((v) => <text key={v} x={x(v)} y={height - 6} textAnchor="middle">{f(v, sx < 1 ? 1 : 0)}</text>)}
      <text x={6} y={14}>{title}</text>
      <text x={W - RM} y={14} textAnchor="end">x, m</text>
      <path className="wash" d={area} />
      {limits.map((l) => {
        const yy = y(l.v);
        return <g key={l.label}><line className="limit" x1={LM} x2={W - RM} y1={yy} y2={yy} /><text x={W - RM} y={yy - 5} textAnchor="end">{l.label}</text></g>;
      })}
      <path className="cap" d={line(hi)} /><path className="cap" d={line(lo)} />
      {at !== null && <line className="cross" x1={x(xs[at])} x2={x(xs[at])} y1={T} y2={height - B} />}
    </svg>
  );
}

export function ForceDiagrams({ r }: { r: { effects: Effects | null; values: { MRdPos: number; MRdNeg: number; VRd: number } | null } }) {
  const [at, setAt] = useState<number | null>(null);
  const e = r.effects!, v = r.values!;
  const k = at !== null && at < e.xs.length ? at : null;
  const hasPos = Math.max(...e.Mmax) > 1e-6, hasNeg = Math.min(...e.Mmin) < -1e-6;
  const mLim = [
    ...(hasPos ? [{ v: v.MRdPos, label: `Kestävyys ${f(v.MRdPos)}` }] : []),
    ...(hasNeg ? [{ v: -v.MRdNeg, label: `Kestävyys −${f(v.MRdNeg)}` }] : []),
  ];
  const vMax = Math.max(...e.Vmax) > 1e-6, vMin = Math.min(...e.Vmin) < -1e-6;
  const vLim = [...(vMax ? [{ v: v.VRd, label: `Kestävyys ${f(v.VRd)}` }] : []), ...(vMin ? [{ v: -v.VRd, label: `Kestävyys −${f(v.VRd)}` }] : [])];
  const L = e.xs[e.xs.length - 1];
  const rows = Array.from({ length: 11 }, (_, j) => e.xs.reduce((b, a, n) => (Math.abs(a - (j * L) / 10) < Math.abs(e.xs[b] - (j * L) / 10) ? n : b), 0));
  return (
    <figure>
      <figcaption>Taivutusmomentti ja leikkausvoima, murtorajatila</figcaption>
      <div className="legend">
        <span><b className="k-line" />Yhdistelmien suurin ja pienin arvo</span>
        <span><b className="k-limit" />Kestävyys</span>
      </div>
      <Panel xs={e.xs} hi={e.Mmax} lo={e.Mmin} limits={mLim} title="M, kNm (alapinnan veto alaspäin)" down height={250} at={k} onAt={setAt} />
      <Panel xs={e.xs} hi={e.Vmax} lo={e.Vmin} limits={vLim} title="V, kN" down={false} height={210} at={k} onAt={setAt} />
      <p className="readout" aria-live="polite">
        {k === null ? "Vie osoitin kuvaajan päälle, niin näet arvot valitussa kohdassa." : <>
          <strong>x = {f(e.xs[k], 2)} m</strong>: M<sub>Ed</sub> {f(e.Mmin[k], 1)} … {f(e.Mmax[k], 1)} kNm, V<sub>Ed</sub> {f(e.Vmin[k], 1)} … {f(e.Vmax[k], 1)} kN
        </>}
      </p>
      <details>
        <summary>Arvot taulukkona</summary>
        <div className="scroll"><table className="values">
          <thead><tr><th>x, m</th><th>M pienin, kNm</th><th>M suurin, kNm</th><th>V pienin, kN</th><th>V suurin, kN</th></tr></thead>
          <tbody>{rows.map((n) => <tr key={n}><td>{f(e.xs[n], 2)}</td><td>{f(e.Mmin[n], 1)}</td><td>{f(e.Mmax[n], 1)}</td><td>{f(e.Vmin[n], 1)}</td><td>{f(e.Vmax[n], 1)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </figure>
  );
}

export function SectionDrawing({ i, r }: { i: BeamInput; r: BeamResult }) {
  const bf = i.flange ? i.bf : i.bw, hf = i.flange ? i.hf : 0;
  const k = Math.max(i.h / 280, bf / 360); // yksi näytön pikseli piirroksen yksiköissä
  const x0 = (bf - i.bw) / 2, c = i.cover + i.phiS / 2;
  const outline = i.flange
    ? `M0 0H${bf}V${hf}H${x0 + i.bw}V${i.h}H${x0}V${hf}H0Z` : `M0 0H${i.bw}V${i.h}H0Z`;
  const bars = (b: NonNullable<BeamResult["bottom"]>, phi: number, top: boolean) => {
    const inner = i.cover + i.phiS + phi / 2;
    return b.layers.flatMap((l, j) => Array.from({ length: l.n }, (_, n) => (
      <circle key={`${top}${j}-${n}`} className="bar-v" r={phi / 2} cy={top ? l.fromFace : i.h - l.fromFace}
        cx={x0 + (l.n === 1 ? i.bw / 2 : inner + (n * (i.bw - 2 * inner)) / (l.n - 1))} />
    )));
  };
  const legs = Array.from({ length: Math.max(0, i.legs - 2) }, (_, n) => x0 + c + ((n + 1) * (i.bw - 2 * c)) / (i.legs - 1));
  const fs = 13 * k, right = bf + 8 * k, tx = bf + 32 * k;
  return (
    <figure>
      <figcaption>Poikkileikkaus</figcaption>
      <svg className="beam-sec" viewBox={`${-2 * k} ${-4 * k} ${bf + 190 * k} ${i.h + 38 * k}`} style={{ maxHeight: 330 }} role="img"
        aria-label={`Palkin poikkileikkaus ${i.bw} × ${i.h} mm`}>
        <path className="conc" d={outline} style={{ strokeWidth: 1.5 * k }} />
        <rect className="stirrup" x={x0 + c} y={c} width={i.bw - 2 * c} height={i.h - 2 * c} rx={2 * i.phiS} strokeWidth={i.phiS} />
        {legs.map((x) => <line key={x} className="stirrup" x1={x} x2={x} y1={c} y2={i.h - c} strokeWidth={i.phiS} />)}
        {bars(r.top!, i.phiT, true)}{bars(r.bottom!, i.phiB, false)}
        <path className="dim" style={{ strokeWidth: k }} d={`M${right} 0h${12 * k}M${right} ${i.h}h${12 * k}M${right + 6 * k} 0V${i.h}M${x0} ${i.h + 6 * k}v${12 * k}M${x0 + i.bw} ${i.h + 6 * k}v${12 * k}M${x0} ${i.h + 12 * k}H${x0 + i.bw}`} />
        <g>
          <text style={{ fontSize: fs }} x={tx} y={fs * 1.4}>Ylhäällä {i.nT} T{f(i.phiT)}</text>
          <text style={{ fontSize: fs }} x={tx} y={i.h / 2 - fs * 0.4}>h = {f(i.h)} mm</text>
          <text style={{ fontSize: fs }} x={tx} y={i.h / 2 + fs}>Haat T{f(i.phiS)} k{f(i.sS)}{i.legs > 2 ? `, ${i.legs} leikettä` : ""}</text>
          <text style={{ fontSize: fs }} x={tx} y={i.h - fs * 0.6}>Alhaalla {i.nB} T{f(i.phiB)}</text>
          <text style={{ fontSize: fs }} x={x0 + i.bw / 2} y={i.h + 30 * k} textAnchor="middle">{f(i.bw)} mm</text>
        </g>
      </svg>
    </figure>
  );
}
