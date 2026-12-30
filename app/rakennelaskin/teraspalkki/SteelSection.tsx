import type { Profile } from "@/lib/teras/profiles";

const f = (x: number) => x.toLocaleString("fi-FI", { maximumFractionDigits: 1 });

/** Profiilin ääriviiva, origo vasemmassa yläkulmassa [mm]. */
export function outline(p: Profile): string {
  const { h, b, tw, tf, r } = p;
  if (p.kind === "I") {
    const a = (b - tw) / 2, c = a + tw;
    return `M0 0H${b}V${tf}H${c + r}A${r} ${r} 0 0 0 ${c} ${tf + r}V${h - tf - r}A${r} ${r} 0 0 0 ${c + r} ${h - tf}H${b}V${h}H0V${h - tf}H${a - r}A${r} ${r} 0 0 0 ${a} ${h - tf - r}V${tf + r}A${r} ${r} 0 0 0 ${a - r} ${tf}H0Z`;
  }
  const box = (o: number, R: number) => {
    const x = b - o, y = h - o;
    return `M${o + R} ${o}H${x - R}A${R} ${R} 0 0 1 ${x} ${o + R}V${y - R}A${R} ${R} 0 0 1 ${x - R} ${y}H${o + R}A${R} ${R} 0 0 1 ${o} ${y - R}V${o + R}A${R} ${R} 0 0 1 ${o + R} ${o}Z`;
  };
  return p.kind === "CHS" ? box(0, h / 2) + box(tw, h / 2 - tw) : box(0, r) + box(tw, Math.max(0, r - tw));
}

export function SteelSection({ p }: { p: Profile }) {
  const k = Math.max(p.h / 230, p.b / 300), fs = 13 * k, tx = p.b + 32 * k, right = p.b + 8 * k;
  const chs = p.kind === "CHS";
  const lines = chs ? [`d = ${f(p.h)} mm`, `t = ${f(p.tw)} mm`]
    : p.kind === "RHS" ? [`h = ${f(p.h)} mm`, `t = ${f(p.tw)} mm`]
    : [`h = ${f(p.h)} mm`, `Uuma ${f(p.tw)} mm`, `Laippa ${f(p.tf)} mm`, `Pyöristys r = ${f(p.r)} mm`];
  return (
    <figure>
      <figcaption>Poikkileikkaus, {p.name}</figcaption>
      <svg className="beam-sec" viewBox={`${-2 * k} ${-4 * k} ${p.b + 190 * k} ${p.h + 38 * k}`} style={{ maxHeight: 280 }} role="img" aria-label={`${p.name}, korkeus ${f(p.h)} mm, leveys ${f(p.b)} mm`}>
        <path className="conc" fillRule="evenodd" d={outline(p)} style={{ strokeWidth: 1.2 * k }} />
        <path className="dim" style={{ strokeWidth: k }} d={`M${right} 0h${12 * k}M${right} ${p.h}h${12 * k}M${right + 6 * k} 0V${p.h}${chs ? "" : `M0 ${p.h + 6 * k}v${12 * k}M${p.b} ${p.h + 6 * k}v${12 * k}M0 ${p.h + 12 * k}H${p.b}`}`} />
        {lines.map((t, n) => <text key={t} style={{ fontSize: fs }} x={tx} y={p.h / 2 + (n - (lines.length - 1) / 2) * fs * 1.45 + fs * 0.35}>{t}</text>)}
        {!chs && <text style={{ fontSize: fs }} x={p.b / 2} y={p.h + 30 * k} textAnchor="middle">{f(p.b)} mm</text>}
      </svg>
    </figure>
  );
}
