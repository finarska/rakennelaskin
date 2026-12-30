import type { Profile } from "@/lib/teras/profiles";

const f = (x: number) => x.toLocaleString("fi-FI", { maximumFractionDigits: 1 });

/** Profiilin poikkileikkaus: h pystysuunnassa, vahvempi akseli y–y vaakasuunnassa. */
export function ProfileDrawing({ s, name }: { s: Profile; name: string }) {
  const { h, b, tw, tf, r } = s, k = Math.max(b, h) / 220; // k = mm/kuvapiste
  const m = 30 * k, fs = 13 * k, g = 22 * k;
  const sw = { strokeWidth: k };
  const x1 = (b - tw) / 2, x2 = (b + tw) / 2;
  const iShape = `M0 0H${b}V${tf}H${x2 + r}A${r} ${r} 0 0 0 ${x2} ${tf + r}V${h - tf - r}A${r} ${r} 0 0 0 ${x2 + r} ${h - tf}H${b}V${h}H0V${h - tf}H${x1 - r}A${r} ${r} 0 0 0 ${x1} ${h - tf - r}V${tf + r}A${r} ${r} 0 0 0 ${x1 - r} ${tf}H0Z`;
  const ro = r, ri = Math.max(0, r - tw);
  const rr = (o: number, q: number) => `M${o + q} ${o}H${b - o - q}A${q} ${q} 0 0 1 ${b - o} ${o + q}V${h - o - q}A${q} ${q} 0 0 1 ${b - o - q} ${h - o}H${o + q}A${q} ${q} 0 0 1 ${o} ${h - o - q}V${o + q}A${q} ${q} 0 0 1 ${o + q} ${o}Z`;
  return (
    <figure>
      <figcaption>Poikkileikkaus</figcaption>
      <p className="hint">{name}. {s.kind === "I" ? `Uuma ${f(tw)} mm, laippa ${f(tf)} mm` : `Seinämä ${f(tw)} mm`}, {f(s.mass)} kg/m.</p>
      <svg className="colsec" viewBox={`${-m} ${-m} ${b + m + 90 * k} ${h + m + 44 * k}`} role="img" aria-label={`Profiili ${name}, korkeus ${f(h)} mm, leveys ${f(b)} mm`}>
        {s.kind === "I" ? <path className="conc" style={sw} d={iShape} />
          : s.kind === "RHS" ? <path className="conc" style={sw} fillRule="evenodd" d={rr(0, ro) + rr(tw, ri)} />
            : <><circle className="conc" style={{ ...sw, fill: "none", stroke: "var(--concrete)", strokeWidth: tw }} cx={h / 2} cy={h / 2} r={(h - tw) / 2} /></>}
        <path className="dim" style={{ ...sw, strokeDasharray: `${8 * k} ${3 * k} ${2 * k} ${3 * k}` }} d={`M${-16 * k} ${h / 2}H${b + 10 * k}M${b / 2} ${-16 * k}V${h + 8 * k}`} />
        <text x={-26 * k} y={h / 2 + 4 * k} style={{ fontSize: fs }}>y</text>
        <text x={b / 2 + 5 * k} y={-12 * k} style={{ fontSize: fs }}>z</text>
        <path className="dim" style={sw} d={`M${b + g - 4 * k} 0h${8 * k}M${b + g - 4 * k} ${h}h${8 * k}M${b + g} 0V${h}`} />
        <text x={b + g + 7 * k} y={h / 2 + 4 * k} style={{ fontSize: fs }}>{s.kind === "CHS" ? "ø" : "h"} {f(h)}</text>
        {s.kind !== "CHS" && <>
          <path className="dim" style={sw} d={`M0 ${h + g - 4 * k}v${8 * k}M${b} ${h + g - 4 * k}v${8 * k}M0 ${h + g}H${b}`} />
          <text x={b / 2} y={h + g + 16 * k} textAnchor="middle" style={{ fontSize: fs }}>b {f(b)}</text>
        </>}
      </svg>
    </figure>
  );
}
