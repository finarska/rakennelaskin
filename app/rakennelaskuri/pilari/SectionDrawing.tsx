import { barCount, type ColumnInput } from "@/lib/pilari/design";

const f = (x: number) => x.toLocaleString("fi-FI", { maximumFractionDigits: 1 });

/** Poikkileikkaus: h pystysuunnassa, b vaakasuunnassa. */
export function SectionDrawing({ i }: { i: ColumnInput }) {
  const b = i.round ? i.h : i.b, h = i.h, k = Math.max(b, h) / 340; // k = mm/kuvapiste
  const a = i.cover + i.phiL + i.phi / 2, c = i.cover + i.phiL / 2, r = i.phi / 2;
  const n = barCount(i);
  const bars: [number, number][] = [];
  if (i.round) for (let t = 0; t < n; t++) bars.push([h / 2 + (h / 2 - a) * Math.sin((2 * Math.PI * t) / n), h / 2 - (h / 2 - a) * Math.cos((2 * Math.PI * t) / n)]);
  else {
    for (let t = 0; t < i.nB; t++) for (const y of [a, h - a]) bars.push([a + ((b - 2 * a) * t) / (i.nB - 1), y]);
    for (let t = 1; t < i.nH - 1; t++) for (const x of [a, b - a]) bars.push([x, a + ((h - 2 * a) * t) / (i.nH - 1)]);
  }
  const g = 14 * k, fs = 14 * k, pad = 4 * k;
  return (
    <figure>
      <figcaption>Poikkileikkaus</figcaption>
      <p className="hint">{n}T{f(i.phi)}, haat T{f(i.phiL)} k{f(i.sL)}</p>
      <svg className="colsec" viewBox={`${-pad} ${-pad} ${b + 80 * k} ${h + 40 * k}`} role="img"
        aria-label={i.round ? `Pyöreä pilari, halkaisija ${h} mm, ${n} päätankoa` : `Suorakaidepilari ${b} × ${h} mm, ${n} päätankoa`}>
        {i.round ? (
          <><circle className="conc" cx={h / 2} cy={h / 2} r={h / 2} /><circle className="dim" cx={h / 2} cy={h / 2} r={h / 2 - c} style={{ strokeWidth: Math.max(i.phiL, k) }} /></>
        ) : (
          <><rect className="conc" width={b} height={h} /><rect className="dim" x={c} y={c} width={b - 2 * c} height={h - 2 * c} rx={i.phiL * 2} style={{ strokeWidth: Math.max(i.phiL, k) }} /></>
        )}
        {bars.map(([x, y], t) => <circle key={t} className="bar-v" cx={x} cy={y} r={Math.max(r, 2 * k)} />)}
        <path className="dim" style={{ strokeWidth: k }} d={`M${b + g - 4 * k} 0h${8 * k}M${b + g - 4 * k} ${h}h${8 * k}M${b + g} 0V${h}`} />
        <text x={b + g + 7 * k} y={h / 2} style={{ fontSize: fs }}>{i.round ? "ø" : "h"} {f(h)}</text>
        {!i.round && <>
          <path className="dim" style={{ strokeWidth: k }} d={`M0 ${h + g - 4 * k}v${8 * k}M${b} ${h + g - 4 * k}v${8 * k}M0 ${h + g}H${b}`} />
          <text x={b / 2} y={h + g + 16 * k} textAnchor="middle" style={{ fontSize: fs }}>b {f(b)}</text>
        </>}
      </svg>
    </figure>
  );
}
