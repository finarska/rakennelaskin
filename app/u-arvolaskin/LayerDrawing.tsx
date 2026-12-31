import type { ReactNode } from "react";
import type { Layer, Part } from "@/lib/uarvo/calc";
import { displayOrder } from "@/lib/uarvo/calc";
import { MATERIALS } from "@/lib/uarvo/materials";
import type { Outer } from "@/lib/uarvo/types";

type Kind = "villa" | "kova" | "betoni" | "ontelo" | "tiili" | "puu" | "levy" | "tasoite" | "kermi" | "muu" | "verhous" | "rako" | "kate" | "maa";
const FILL: Record<Kind, string> = {
  villa: "#f0d58a", kova: "#f3e6bd", betoni: "#a3adb1", ontelo: "#a3adb1", tiili: "#cd7a5f", puu: "#d3a271", levy: "#e6ebec", tasoite: "#c9d0d2",
  kermi: "#46525a", muu: "#8fa1a9", verhous: "#d3a271", rako: "none", kate: "#46525a", maa: "#8a6f55",
};
const LINE = "#2b2620";
const kindOf = (l: Layer): Kind => {
  if (["eps", "epsg", "xps", "pir", "fenoli"].includes(l.m)) return "kova";
  if (l.m === "ontelo" || l.m === "tasoite" || l.m === "kermi") return l.m;
  const g = MATERIALS[l.m].group;
  return g === "eriste" ? "villa" : g;
};
type Band = { no: number; name: string; kind: Kind; d: number; layer?: Layer };

/** Siirtää lähekkäiset numerot erilleen, järjestys säilyy. */
function spread(at: number[], gap: number) {
  const p = [...at];
  for (let i = 1; i < p.length; i++) p[i] = Math.max(p[i], p[i - 1] + gap);
  const shift = p.reduce((a, x, i) => a + x - at[i], 0) / p.length;
  return p.map((x) => x - shift);
}

/**
 * Rakennetyyppikuva mittakaavassa: seinä ulkoa (vasen) sisälle, vaakarakenteet ylhäältä alas.
 * Kerrokset piirretään koordinaatistossa u (paksuus) ja s (pituus), joka käännetään seinälle ja vaakarakenteelle.
 */
export function LayerDrawing({ part, layers, outer, ties, deck }: { part: Part; layers: Layer[]; outer: Outer[]; ties: boolean; deck?: boolean }) {
  const wall = part === "seina", { order, num } = displayOrder(part, layers.length, outer.length);
  const inner: Band[] = order.map((k) => ({ no: num(k), name: layers[k].name, kind: kindOf(layers[k]), d: layers[k].d, layer: layers[k] }));
  const outs = outer.map((o) => ({ name: o.name, kind: o.kind as Kind, d: o.d }));
  const bands: Band[] = part === "alapohja"
    ? [...inner, ...outs.reverse().map((o, k) => ({ ...o, no: layers.length + k + 1 }))]
    : [...outs.map((o, k) => ({ ...o, no: k + 1 })), ...inner];
  const total = bands.reduce((a, b) => a + b.d, 0), S = wall ? 400 : 480, U = wall ? 400 : 380;
  const k = Math.min(0.46, U / total); // yksikköä/mm, sama molempiin suuntiin
  // Vain alle 2 yksikön kerrokset (kalvot) piirretään todellista paksumpina.
  const t = bands.map((b) => Math.max(2, b.d * k)), T = t.reduce((a, x) => a + x, 0), start = t.map((_, i) => t.slice(0, i).reduce((a, x) => a + x, 0));
  const ox = wall ? 300 - T / 2 : 70, oy = 30;
  const P = (u: number, s: number) => (wall ? `${(ox + u).toFixed(1)} ${(oy + s).toFixed(1)}` : `${(ox + s).toFixed(1)} ${(oy + u).toFixed(1)}`);
  const box = (u: number, s: number, du: number, ds: number) => (wall ? { x: ox + u, y: oy + s, width: du, height: ds } : { x: ox + s, y: oy + u, width: ds, height: du });
  const line = (pts: [number, number][]) => `M${pts.map(([u, s]) => P(u, s)).join("L")}`;
  const steps = (from: number, step: number) => Array.from({ length: Math.max(0, Math.min(400, Math.ceil((S - from) / step))) }, (_, j) => from + j * step);

  /** Rasteri kerroksen sisään, u0 = kerroksen alku ja w = paksuus. */
  const hatch = (kind: Kind, u0: number, w: number): ReactNode => {
    if (kind === "villa" && w > 5) {
      const p = Math.min(46, Math.max(7, w * 0.5)), q = p / (2 * Math.PI), pts: [number, number][] = [];
      for (let a = -Math.PI; a * q < S + p; a += Math.PI / 14) pts.push([u0 + w / 2 + (w / 2 - 1) * Math.sin(a), q * a - 0.85 * q * Math.sin(2 * a)]);
      return <path d={line(pts)} fill="none" stroke={LINE} strokeWidth="1" />;
    }
    if (kind === "kova" && w > 4) {
      const h = Math.max(5, w * 0.55), pts = Array.from({ length: Math.ceil(S / h) + 2 }, (_, j) => [u0 + (j % 2 ? w : 0), j * h] as [number, number]);
      return <path d={line(pts)} fill="none" stroke={LINE} strokeWidth="1.3" />;
    }
    if (kind === "ontelo") {
      const R = w * 0.36, step = w * 0.86;
      return steps(step / 2, step).map((s) => <circle key={s} cx={wall ? ox + u0 + w / 2 : ox + s} cy={wall ? oy + s : oy + u0 + w / 2} r={R} fill="var(--surface)" stroke={LINE} />);
    }
    if (kind === "tiili") return <><rect {...box(u0, 0, w, S)} fill="url(#u-vino)" />{steps(20 * k, 75 * k).map((s) => <rect key={s} {...box(u0, s, w, 15 * k)} fill="#d9d4cb" stroke={LINE} strokeWidth="0.6" />)}</>;
    if (kind === "puu" || kind === "maa") return <rect {...box(u0, 0, w, S)} fill={`url(#${kind === "maa" ? "u-maa" : "u-vino"})`} />;
    if (kind === "rako" && w > 8) {
      const m = u0 + w / 2, a = Math.min(5, w / 5), s0 = S * 0.62, pts = Array.from({ length: 25 }, (_, j) => [m + a * Math.sin(j / 3), s0 - j * 4] as [number, number]), e = pts[24];
      // Seinässä ilma nousee, vaakarakenteessa suunta on vapaa.
      return <><path d={line(pts)} fill="none" stroke="var(--ink)" strokeWidth="1.3" /><path d={line([[e[0] - 4, e[1] + 6], [e[0], e[1] - 3], [e[0] + 4, e[1] + 6]])} fill="none" stroke="var(--ink)" strokeWidth="1.3" /></>;
    }
    return null;
  };
  let frames = 0;
  const wood = (l: Layer, u0: number, w: number) => {
    const s = l.s * k, b = l.b * k, first = (frames++ % 2 ? 0.7 : 0.25) * s, at = first + b < S ? steps(first, s) : [(S - b) / 2];
    return at.map((x) => <g key={x}><rect {...box(u0, x, w, b)} fill={FILL.puu} /><rect {...box(u0, x, w, b)} fill="url(#u-vino)" stroke={LINE} strokeWidth="1.3" /></g>);
  };
  const ins = bands.map((b, i) => (b.layer && (b.kind === "villa" || b.kind === "kova") ? i : -1)).filter((i) => i >= 0);
  const a = ins[0], z = ins[ins.length - 1], end = 14;
  const mid = start.map((x, i) => x + t[i] / 2), label = spread(mid, 17);
  const lo = Math.min(0, ...label), hi = Math.max(T, ...label), H = wall ? oy + S + 58 : oy + Math.max(T, hi) + 34 + (deck ? 110 * k : 0);
  const D = deck ? 110 * k : 0; // kantava poimulevy alapinnassa, ei lasketa mukaan
  const inFirst = part === "alapohja", signs = [inFirst ? "+" : "−", inFirst ? "−" : "+"];
  return (
    <figure>
      <figcaption>Rakenteen leikkaus mittakaavassa</figcaption>
      <svg className="u-draw" viewBox={wall ? `0 0 600 ${H}` : `0 ${Math.min(0, oy + lo - 12)} 600 ${H - Math.min(0, oy + lo - 12)}`} role="img" aria-label={`Kerrokset ${wall ? "ulkoa sisälle" : "ylhäältä alas"}: ${bands.map((b) => `${b.no} ${b.name}${b.layer ? ` ${b.d.toLocaleString("fi-FI")} mm` : ""}`).join(", ")}`}>
        <defs>
          <pattern id="u-vino" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke={LINE} strokeWidth="1.4" /></pattern>
          <pattern id="u-maa" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M0 9 9 0M4.5 13.5 13.5 4.5M9 18 18 9M9 0l4.5 4.5M0 9l4.5 4.5" stroke={LINE} strokeWidth="1.1" /></pattern>
          <clipPath id="u-raja">{bands.map((_, i) => <rect key={i} {...box(start[i], 0, t[i], S)} />)}</clipPath>
        </defs>
        <g clipPath="url(#u-raja)">
          {bands.map((b, i) => (
            <g key={b.no}>
              <rect {...box(start[i], 0, t[i], S)} fill={FILL[b.kind]} />
              {hatch(b.kind, start[i], t[i])}
              {b.layer?.frame && wood(b.layer, start[i], t[i])}
            </g>
          ))}
          {ties && a !== undefined && steps(S * 0.14, 500 * k).map((s) => <path key={s} d={line([[start[a] - 12, s], [start[z] + t[z] + 12, s]])} stroke={LINE} strokeWidth="2" strokeDasharray="7 4" />)}
        </g>
        {[...start, T].map((u, i) => <path key={i} d={line([[u, 0], [u, S]])} stroke={bands[i]?.kind === "rako" || bands[i - 1]?.kind === "rako" || i === 0 || i === bands.length ? "var(--ink)" : LINE} strokeWidth="1.3" />)}
        {deck && <>
          <path d={line([[T + 1, 0], ...steps(0, 280 * k).flatMap((s): [number, number][] => [[T + 1, s], [T + 1, s + 120 * k], [T + D, s + 160 * k], [T + D, s + 240 * k], [T + 1, s + 280 * k]].filter(([, x]) => x <= S) as [number, number][])])} fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
          <text x={ox + S} y={oy + T + D + 20} textAnchor="end">Kantava poimulevy, ei lasketa</text>
        </>}
        {[0, S].map((s) => <path key={s} d={line([[-end, s], [T + end, s]])} stroke="var(--ink)" strokeDasharray="10 4 2 4" />)}
        {bands.map((b, i) => (
          <g key={b.no}>
            <path d={line([[mid[i], wall ? S + 3 : -4], [label[i], wall ? S + 15 : -16]])} stroke="var(--muted)" />
            <text className="load-text" x={wall ? ox + label[i] : ox - 20} y={wall ? oy + S + 29 : oy + label[i] + 4} textAnchor={wall ? "middle" : "end"}>{b.no}</text>
          </g>
        ))}
        {wall ? <>
          <text className="u-sign" x={ox - 60} y={oy + S / 2} textAnchor="middle">−</text><text className="u-sign" x={ox + T + 60} y={oy + S / 2} textAnchor="middle">+</text>
          <text x={ox - 60} y={oy + S / 2 + 18} textAnchor="middle">ulkona</text><text x={ox + T + 60} y={oy + S / 2 + 18} textAnchor="middle">sisällä</text>
        </> : <>
          <text className="u-sign" x={ox + S / 2} y={oy - 9} textAnchor="middle">{signs[0]}</text><text className="u-sign" x={ox + S / 2} y={oy + T + D + 24} textAnchor="middle">{signs[1]}</text>
        </>}
      </svg>
      {layers.filter((l) => l.frame).length > 1 && <p className="hint">Puut on piirretty kaikkiin runkokerroksiin, vaikka ristikkäiset rungot eivät näkyisi samassa leikkauksessa.</p>}
    </figure>
  );
}
