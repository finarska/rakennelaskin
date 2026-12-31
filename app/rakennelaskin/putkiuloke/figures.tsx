import type { ReactNode } from "react";
import { STUDS } from "@/lib/putkiuloke/anchors";
import { tubeOf, type CantileverInput, type CantileverResult } from "@/lib/putkiuloke/design";

const f = (x: number) => x.toLocaleString("fi-FI", { maximumFractionDigits: 1 });

/** Suureiden alaindeksit, esim. "Fw,Ed" → F ja alaindeksi w,Ed. */
export function Sub({ children }: { children: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of children.matchAll(/(?<![\wåäö])(?:([FMNV])([wb]?,?(?:Ed|Rd))|(f)(cd|y)|(σ)(c))(?![\wåäö])/g)) {
    const a = m[1] ?? m[3] ?? m[5], b = m[2] ?? m[4] ?? m[6];
    out.push(children.slice(last, m.index), a, <sub key={m.index}>{b}</sub>);
    last = m.index + m[0].length;
  }
  out.push(children.slice(last));
  return <>{out}</>;
}

const kN = (x: number) => Math.abs(x).toLocaleString("fi-FI", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Pystyleikkaus mittakaavassa: seinä, levy, profiili ja kuormanuolet. y kasvaa alaspäin, nolla putken akselilla. */
export function SideView({ i, v }: { i: CantileverInput; v: NonNullable<CantileverResult["values"]> }) {
  const T = tubeOf(i)!, h = T.h, cast = i.attach === "cast", out0 = cast ? 0 : i.tb;
  // Kaukaisia betonireunoja ei piirretä mittakaavassa: seinä katkaistaan kuvan reunaan.
  const cap = 160, wt = -i.s1 / 2 - Math.min(i.cTop, cap), wb = i.s1 / 2 + Math.min(i.cBot, cap);
  const k = Math.max((i.hc + i.L) / 420, (wb - wt) / 330), fs = 13 * k, tick = 5 * k;
  const xF = i.L - i.d, up = v.A.F < 0, len = 62 * k, gap = 3 * k;
  // Nuolen kärki koskettaa putkea: alaspäin yläpintaan, ylöspäin alapintaan.
  const tip = up ? h / 2 + gap : -h / 2 - gap, tail = up ? tip + len : tip - len, s = up ? 1 : -1;
  const lines = 2, textY = up ? tail + fs * 1.2 : tail - fs * 0.5 - (lines - 1) * fs * 1.25;
  const yMin = Math.min(wt, -i.hb / 2, up ? 0 : textY - fs), yMax = Math.max(wb, i.hb / 2, up ? textY + 1.5 * fs : 0);
  const yd = yMax + 18 * k, hasH = v.A.H !== 0, out = v.A.H > 0;
  const x0 = -i.hc - 62 * k, x1 = Math.max(i.L, xF) + 150 * k, y0 = yMin - 6 * k;
  const h1 = i.L + gap, h2 = h1 + 50 * k;
  const head = (x: number, y: number, dx: number, dy: number) => { // kärki pisteessä (x, y), suunta (dx, dy)
    const a = 11 * k, b = 5.5 * k;
    return `M${x} ${y}L${x - dx * a - dy * b} ${y - dy * a + dx * b}L${x - dx * a + dy * b} ${y - dy * a - dx * b}Z`;
  };
  const hd = (a: number, b: number) => (
    <g key={`h${a}`}>
      <path className="dim" style={{ strokeWidth: k }} d={`M${a} ${yd}H${b}M${a} ${yd - tick}v${2 * tick}M${b} ${yd - tick}v${2 * tick}`} />
      <text style={{ fontSize: fs }} x={(a + b) / 2} y={yd + 18 * k} textAnchor="middle">{f(b - a)}</text>
    </g>
  );
  const xw = -i.hc - 14 * k;
  const vd = (a: number, b: number, label: string) => (
    <g key={`v${a}`}>
      <path className="dim" style={{ strokeWidth: k }} d={`M${xw} ${a}V${b}M${xw - tick} ${a}h${2 * tick}M${xw - tick} ${b}h${2 * tick}`} />
      <text style={{ fontSize: fs }} x={xw - 8 * k} y={(a + b) / 2 + fs * 0.35} textAnchor="end">{label}</text>
    </g>
  );
  return (
    <figure>
      <figcaption>Leikkaus sivulta, mitat mm. {cast ? `Betoniin valettu kiinnityslevy ${f(i.hb)} × ${f(i.bb)} × ${f(i.tb)}, 2 × 2 ø${i.ds}, syvyys ${f(i.hefS)}` : `Pohjalevy ${f(i.hb)} × ${f(i.bb)} × ${f(i.tb)}, ankkurit 2 × 2 M${i.da}`}</figcaption>
      <svg viewBox={`${x0} ${y0} ${x1 - x0} ${yd + 26 * k - y0}`} style={{ maxHeight: 460 }} role="img" className="uloke"
        aria-label={`Putkiuloke sivulta: seinä ${f(i.hc)} mm, uloke ${f(i.L)} mm, kuorma ${kN(v.Fk)} kN ${up ? "ylöspäin" : "alaspäin"} ${f(xF)} mm päässä seinästä`}>
        <rect className="conc" x={-i.hc} y={wt} width={i.hc} height={wb - wt} style={{ strokeWidth: k }} />
        <rect className="steel" x={out0} y={-h / 2} width={i.L - out0} height={h} style={{ strokeWidth: k }} />
        <path className={T.kind === "I" ? "flange" : "limit"} d={`M${out0} ${-h / 2 + T.tf}H${i.L}M${out0} ${h / 2 - T.tf}H${i.L}`} style={{ strokeWidth: k }} />
        <rect className="plate" x={cast ? -i.tb : 0} y={-i.hb / 2} width={i.tb} height={i.hb} />
        {[-i.s1 / 2, i.s1 / 2].map((y) => cast
          ? <path key={y} className="bolt-fill" d={`M${-i.tb} ${y - i.ds / 2}H${-i.hefS}v${-(STUDS[i.ds].dh - i.ds) / 2}h${-STUDS[i.ds].k}v${STUDS[i.ds].dh}h${STUDS[i.ds].k}v${-(STUDS[i.ds].dh - i.ds) / 2}H${-i.tb}Z`} />
          : <path key={y} className="bolt" d={`M${-i.hef} ${y}H${i.tb + i.da}`} style={{ strokeWidth: i.da }} />)}
        {v.A.F !== 0 && <>
          <path className="load" d={`M${xF} ${tail}V${tip + s * 9 * k}`} style={{ strokeWidth: 3.5 * k }} />
          <path className="load-head" d={head(xF, tip, 0, -s)} />
          <text className="load-text" style={{ fontSize: fs }} x={xF} y={textY} textAnchor="middle">F<tspan dy={fs * 0.25} fontSize={fs * 0.75}>k</tspan><tspan dy={-fs * 0.25}> = {kN(v.Fk)} kN</tspan></text>
          <text style={{ fontSize: fs }} x={xF} y={textY + fs * 1.25} textAnchor="middle">F<tspan dy={fs * 0.25} fontSize={fs * 0.75}>d</tspan><tspan dy={-fs * 0.25}> = {kN(v.A.F / 1e3)} kN</tspan></text>
        </>}
        {hasH && <>
          <path className="load" d={`M${out ? h1 : h2} 0H${out ? h2 - 9 * k : h1 + 9 * k}`} style={{ strokeWidth: 3.5 * k }} />
          <path className="load-head" d={head(out ? h2 : h1, 0, out ? 1 : -1, 0)} />
          <text className="load-text" style={{ fontSize: fs }} x={h2 + 6 * k} y={fs * 0.35}>H<tspan dy={fs * 0.25} fontSize={fs * 0.75}>d</tspan><tspan dy={-fs * 0.25}> = {kN(v.A.H / 1e3)} kN</tspan></text>
        </>}
        {hd(-i.hc, 0)}{hd(0, xF)}{i.d > 0 && hd(xF, i.L)}
        {vd(wt, -i.s1 / 2, f(i.cTop))}{vd(-i.s1 / 2, i.s1 / 2, f(i.s1))}{vd(i.s1 / 2, wb, f(i.cBot))}
      </svg>
      <p className="hint">F<sub>k</sub> on ominaiskuormien summa ja F<sub>d</sub> mitoituskuorma suurimman momentin yhdistelmässä. Kuorma annetaan kohdassa Kuorma ulokkeen päässä. Betonin reunat piirretään enintään 160 mm päähän ankkureista.</p>
    </figure>
  );
}
