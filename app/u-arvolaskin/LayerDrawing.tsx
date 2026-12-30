import { woodShare, type Base, type Layer, type Part } from "@/lib/uarvo/calc";
import { MATERIALS } from "@/lib/uarvo/materials";

const FILL = { eriste: "#e9c46a", betoni: "#87959b", puu: "#c08a55", tiili: "#b5573c", levy: "#dfe5e6", muu: "#5d6b72" };

/** Poikkileikkaus: seinä sisältä vasemmalta ulos oikealle, vaakarakenne ylhäältä alas. Paksuudet mittakaavassa, ohuet kerrokset vähintään 4 yksikköä. */
export function LayerDrawing({ part, base, layers, outer }: { part: Part; base: Base; layers: Layer[]; outer?: string }) {
  const wall = part === "seina", total = layers.reduce((a, l) => a + l.d, 0);
  const size = wall ? 420 : 250, k = size / total, th = layers.map((l) => Math.max(4, l.d * k)), sum = th.reduce((a, t) => a + t, 0);
  const t = th.map((x) => (x * size) / sum), start = t.map((_, i) => t.slice(0, i).reduce((a, x) => a + x, 0));
  const len = wall ? 190 : 330, ox = wall ? 90 : 20, oy = 34;
  // Yläpohjassa sisäpuoli on alhaalla, joten kerrokset piirretään alhaalta ylös.
  const pos = (i: number) => (part === "ylapohja" ? size - start[i] - t[i] : start[i]);
  const outside = base === "maa" ? "Maa" : base === "ryominta" ? "Ryömintätila" : outer ?? "Ulkoilma";
  const [top, bottom] = part === "ylapohja" ? [outside, "Sisätila"] : ["Sisätila", outside];
  return (
    <figure>
      <figcaption>Rakenteen poikkileikkaus</figcaption>
      <svg viewBox={wall ? "0 0 600 262" : "0 0 600 320"} role="img" aria-label={`Kerrokset sisältä ulos: ${layers.map((l) => `${l.name} ${l.d.toLocaleString("fi-FI")} mm`).join(", ")}`}>
        {layers.map((l, i) => {
          const p = pos(i), r = wall ? { x: ox + p, y: oy, width: t[i], height: len } : { x: ox, y: oy + p, width: len, height: t[i] };
          const share = Math.min(0.6, woodShare(l)), n = 3, step = len / n, w = Math.max(5, step * share);
          return (
            <g key={i}>
              <rect {...r} fill={FILL[MATERIALS[l.m].group]} stroke="var(--surface)" />
              {l.frame && Array.from({ length: n }, (_, j) => {
                const c = step * (j + 0.5) - w / 2;
                return <rect key={j} {...(wall ? { x: r.x, y: oy + c, width: t[i], height: w } : { x: ox + c, y: r.y, width: w, height: t[i] })} fill={FILL.puu} stroke="#5b3a1c" />;
              })}
              {wall
                ? <text className="load-text" x={r.x + t[i] / 2} y={oy + len + 16 + (i % 2) * 15} textAnchor="middle">{i + 1}</text>
                : <text className="load-text" x={ox + len + 12 + (i % 2) * 18} y={r.y + t[i] / 2 + 4}>{i + 1}</text>}
            </g>
          );
        })}
        {wall ? <>
          <text x={ox - 10} y={oy + len / 2} textAnchor="end">Sisätila</text>
          <text x={ox + size} y={22} textAnchor="end">{outside}</text>
        </> : <><text x={ox} y={24}>{top}</text><text x={ox} y={oy + size + 20}>{bottom}</text></>}
      </svg>
    </figure>
  );
}
