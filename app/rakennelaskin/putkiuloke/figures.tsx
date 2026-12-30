import type { ReactNode } from "react";
import { gussetHeight, tubeOf, type CantileverInput } from "@/lib/putkiuloke/design";

const f = (x: number) => x.toLocaleString("fi-FI", { maximumFractionDigits: 1 });

/** Suureiden alaindeksit, esim. "Fw,Ed" → F ja alaindeksi w,Ed. */
export function Sub({ children }: { children: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of children.matchAll(/(?<![\wåäö])(?:([FMNVm])((?:w|t|v|b|ip|T)?,?(?:Ed|Rd))|(f)(cd|y)|(σ)(c))(?![\wåäö])/g)) {
    const a = m[1] ?? m[3] ?? m[5], b = m[2] ?? m[4] ?? m[6];
    out.push(children.slice(last, m.index), a, <sub key={m.index}>{b}</sub>);
    last = m.index + m[0].length;
  }
  out.push(children.slice(last));
  return <>{out}</>;
}

/** Pystyleikkaus mittakaavassa: seinä, pohjalevy, putki, päätylevy ja hyllylevy. y kasvaa alaspäin, nolla putken akselilla. */
export function SideView({ i }: { i: CantileverInput }) {
  const T = tubeOf(i)!, h = T.h;
  const x0 = i.tb, x1 = i.zone - i.ts - i.te, xs = i.zone - i.ts;
  const top = -i.yTop, bot = top + i.p, corner = bot + i.low, sheetTop = top - i.sheetTop, epTop = top - i.exT, epBot = bot + i.exB;
  // Kaukaisia betonireunoja ei piirretä mittakaavassa: seinä katkaistaan kuvan reunaan.
  const cap = 160, wt = -i.s1 / 2 - Math.min(i.cTop, cap), wb = i.s1 / 2 + Math.min(i.cBot, cap);
  const yMin = Math.min(sheetTop, wt, -i.hb / 2), yMax = Math.max(corner, wb, i.hb / 2);
  const k = Math.max((i.hc + i.zone + i.L) / 560, 0.2), fs = 13 * k;
  const L = -i.hc - 62 * k, R = i.zone + i.L + 62 * k, U = yMin - 22 * k, B = yMax + 48 * k;
  const yd = yMax + 20 * k, tick = 5 * k;
  const hd = (a: number, b: number) => (
    <g key={`h${a}`}>
      <path className="dim" style={{ strokeWidth: k }} d={`M${a} ${yd}H${b}M${a} ${yd - tick}v${2 * tick}M${b} ${yd - tick}v${2 * tick}`} />
      <text style={{ fontSize: fs }} x={(a + b) / 2} y={yd + 18 * k} textAnchor="middle">{f(b - a)}</text>
    </g>
  );
  const vd = (x: number, a: number, b: number, left = false, label = f(b - a)) => (
    <g key={`v${x}${a}`}>
      <path className="dim" style={{ strokeWidth: k }} d={`M${x} ${a}V${b}M${x - tick} ${a}h${2 * tick}M${x - tick} ${b}h${2 * tick}`} />
      <text style={{ fontSize: fs }} x={x + (left ? -1 : 1) * 8 * k} y={(a + b) / 2 + fs * 0.35} textAnchor={left ? "end" : "start"}>{label}</text>
    </g>
  );
  const drop = i.L * Math.tan((2 * Math.PI) / 180); // hyllyn kallistus kuvan mukaan, laskennassa vaakasuora
  const xw = -i.hc - 14 * k, xb = i.zone + 14 * k;
  return (
    <figure>
      <figcaption>Leikkaus sivulta, mitat mm</figcaption>
      <svg viewBox={`${L} ${U} ${R - L} ${B - U}`} style={{ maxHeight: 460 }} role="img" className="uloke"
        aria-label={`Putkiuloke sivulta: seinä ${f(i.hc)} mm, etäisyys hyllylevyyn ${f(i.zone)} mm, hylly ${f(i.L)} mm`}>
        <rect className="conc" x={-i.hc} y={wt} width={i.hc} height={wb - wt} style={{ strokeWidth: k }} />
        <rect className="steel" x={x0} y={-h / 2} width={x1 - x0} height={h} style={{ strokeWidth: k }} />
        <path className="limit" d={`M${x0} ${-h / 2 + T.tw}H${x1}M${x0} ${h / 2 - T.tw}H${x1}`} style={{ strokeWidth: k }} />
        {i.gusset && <path className="steel" d={`M${x1} ${h / 2}h${-i.lg}L${x1} ${h / 2 + gussetHeight(i)}Z`} style={{ strokeWidth: k }} />}
        <rect className="plate" x={0} y={-i.hb / 2} width={i.tb} height={i.hb} />
        <rect className="plate" x={x1} y={epTop} width={i.te} height={epBot - epTop} />
        <path className="sheet" d={`M${xs + i.ts / 2} ${sheetTop}V${corner}M${xs - i.inner} ${corner}H${xs}L${i.zone + i.L} ${corner + drop}${i.lip ? `v${-i.lip}` : ""}`} style={{ strokeWidth: Math.max(i.ts, 2 * k) }} />
        {[-i.s1 / 2, i.s1 / 2].map((y) => <path key={y} className="bolt" d={`M${-i.hef} ${y}H${i.tb + i.da}`} style={{ strokeWidth: i.da }} />)}
        {[top, bot].map((y) => <path key={y} className="bolt" d={`M${x1 - i.db} ${y}H${i.zone + i.db * 0.7}`} style={{ strokeWidth: i.db }} />)}
        {hd(-i.hc, 0)}{hd(0, i.zone)}{hd(i.zone, i.zone + i.L)}
        {vd(xw, wt, -i.s1 / 2, true, f(i.cTop))}{vd(xw, -i.s1 / 2, i.s1 / 2, true)}{vd(xw, i.s1 / 2, wb, true, f(i.cBot))}
        {vd(xb, sheetTop, top)}{vd(xb, top, bot)}{vd(xb, bot, corner)}
        {i.lip > 0 && vd(i.zone + i.L + 14 * k, corner + drop - i.lip, corner + drop)}
      </svg>
      <p className="hint">Betonin reunat piirretään enintään 160 mm päähän ankkureista. Hylly on piirretty 2° kaltevaksi ja laskettu vaakasuorana.</p>
    </figure>
  );
}
