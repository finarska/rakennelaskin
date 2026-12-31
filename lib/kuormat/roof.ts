import { clamp, interp } from "./util";

/** Kattojen ulkopuoliset painekertoimet, EN 1991-1-4 taulukot 7.2–7.4 ja kuvat 7.6–7.8 (RIL 201-1). */

export type RoofType = "ei" | "tasa" | "harja" | "pulpetti";
type Pair = readonly [number, number]; // [cpe,10; cpe,1]
type Rect = readonly [number, number, number, number]; // x (leveys b), y (tuulen suunta), Δx, Δy vaakaprojektiona
export interface RoofZone { id: string; rects: Rect[]; neg: number | null; pos: number | null }

/** Ulkopuolinen painekerroin kuormitusalalle A, kuva 7.2. */
export const cpeA = (c10: number, c1: number, A: number) => c1 - (c1 - c10) * clamp(Math.log10(A), 0, 1);

const ANG = [5, 15, 30, 45, 60, 75];
const p = (...v: number[]): Pair[] => Array.from({ length: v.length / 2 }, (_, k) => [v[2 * k], v[2 * k + 1]]);
const one = (...v: number[]): Pair[] => v.map((x) => [x, x]);
/** Tuuli kohtisuoraan harjaa tai alaräystästä vastaan: imuarvot kulmille 5–45°, painearvot 5–75°. */
const NEG0 = { F: p(-1.7, -2.5, -0.9, -2, -0.5, -1.5, 0, 0), G: p(-1.2, -2, -0.8, -1.5, -0.5, -1.5, 0, 0), H: p(-0.6, -1.2, -0.3, -0.3, -0.2, -0.2, 0, 0) };
const POS0 = { F: one(0, 0.2, 0.7, 0.7, 0.7, 0.8), G: one(0, 0.2, 0.7, 0.7, 0.7, 0.8), H: one(0, 0.2, 0.4, 0.6, 0.7, 0.8) };
const LEE = { I: one(-0.6, -0.4, -0.4, -0.2, -0.2, -0.2), J: p(-0.6, -0.6, -1, -1.5, -0.5, -0.5, -0.3, -0.3, -0.3, -0.3, -0.3, -0.3) };
const MONO180 = { F: p(-2.3, -2.5, -2.5, -2.8, -1.1, -2.3, -0.6, -1.3, -0.5, -1, -0.5, -1), G: p(-1.3, -2, -1.3, -2, -0.8, -1.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5), H: p(-0.8, -1.2, -0.9, -1.2, -0.8, -0.8, -0.7, -0.7, -0.5, -0.5, -0.5, -0.5) };
const MONO90 = {
  Fup: p(-2.1, -2.6, -2.4, -2.9, -2.1, -2.9, -1.5, -2.4, -1.2, -2, -1.2, -2), Flow: p(-2.1, -2.4, -1.6, -2.4, -1.3, -2, -1.3, -2, -1.2, -2, -1.2, -2),
  G: p(-1.8, -2, -1.9, -2.5, -1.5, -2, -1.4, -2, -1.2, -2, -1.2, -2), H: p(-0.6, -1.2, -0.8, -1.2, -1, -1.3, -1, -1.3, -1, -1.3, -1, -1.3),
  I: p(-0.5, -0.5, -0.7, -1.2, -0.8, -1.2, -0.9, -1.2, -0.7, -1.2, -0.5, -0.5),
};
const DUO90 = {
  F: p(-1.6, -2.2, -1.3, -2, -1.1, -1.5, -1.1, -1.5, -1.1, -1.5, -1.1, -1.5), G: p(-1.3, -2, -1.3, -2, -1.4, -2, -1.4, -2, -1.2, -2, -1.2, -2),
  H: p(-0.7, -1.2, -0.6, -1.2, -0.8, -1.2, -0.9, -1.2, -0.8, -1, -0.8, -1), I: one(-0.5, -0.5, -0.5, -0.5, -0.5, -0.5),
};

/** Taulukko 7.2, tasakatto: teräväreunainen räystäs tai kaide. Alle hp/h = 0,025 kaide jätetään huomiotta. */
export function roofCpe(zone: "F" | "G" | "H", hph: number): [number, number] {
  const T = { F: [[-1.8, -2.5], [-1.6, -2.2], [-1.4, -2], [-1.2, -1.8]], G: [[-1.2, -2], [-1.1, -1.8], [-0.9, -1.6], [-0.8, -1.4]], H: [[-0.7, -1.2], [-0.7, -1.2], [-0.7, -1.2], [-0.7, -1.2]] }[zone];
  if (hph < 0.025) return T[0] as [number, number];
  const at = (k: number) => interp(hph, [0.025, 0.05, 0.1], T.slice(1).map((r) => r[k]));
  return [at(0), at(1)];
}

/** Räystäs- ja harjavyöhykkeet: F reunoissa, G välissä, muut koko leveydeltä. */
const edges = (b: number, d: number, e: number) => {
  const t = Math.min(e / 10, d), w = e / 4;
  return { t, w, F: [[0, 0, w, t], [b - w, 0, w, t]] as Rect[], G: [[w, 0, b - 2 * w, t]] as Rect[] };
};
const band = (b: number, y1: number, y2: number): Rect[] => [[0, y1, b, y2 - y1]];

export type RoofCase = "tasa" | "harja0" | "harja90" | "pulpetti0" | "pulpetti180" | "pulpetti90";

/** Vyöhykkeet ja kertoimet. A = osan kuormitusala; vyöhykettä suurempaa alaa ei käytetä (RIL 201-1, esimerkki 9.3S). */
export function roofZones(kind: RoofCase, b: number, d: number, e: number, a: number, A: number, hph = 0): RoofZone[] {
  const E = edges(b, d, e), cos = kind === "tasa" ? 1 : Math.cos((a * Math.PI) / 180), out: RoofZone[] = [];
  const add = (id: string, rects: Rect[], neg: Pair | null, pos: Pair | null = null) => {
    const r = rects.filter((q) => q[2] > 1e-9 && q[3] > 1e-9);
    if (!r.length) return;
    const Ae = Math.min(A, (r[0][2] * r[0][3]) / cos), c = (x: Pair | null) => x && cpeA(x[0], x[1], Ae);
    out.push({ id, rects: r, neg: c(neg), pos: c(pos) });
  };
  const at = (t: readonly Pair[]): Pair => { const xs = ANG.slice(0, t.length); return [interp(a, xs, t.map((q) => q[0])), interp(a, xs, t.map((q) => q[1]))]; };
  const half = d / 2, mid = Math.max(E.t, Math.min(e / 2, d));
  const neg0 = (z: "F" | "G" | "H") => (a <= 45 ? at(NEG0[z]) : null);
  if (kind === "tasa") {
    add("F", E.F, roofCpe("F", hph)); add("G", E.G, roofCpe("G", hph)); add("H", band(b, E.t, mid), roofCpe("H", hph)); add("I", band(b, mid, d), [-0.2, -0.2], [0.2, 0.2]);
  } else if (kind === "harja0") {
    const g = edges(b, half, e);
    add("F", g.F, neg0("F"), at(POS0.F)); add("G", g.G, neg0("G"), at(POS0.G)); add("H", band(b, g.t, half), neg0("H"), at(POS0.H));
    // Suojanpuoleinen lape: painearvo J 5°:lla +0,2 ja 15–45°:lla 0,0; I vasta yli 5°:lla 0,0.
    const j = interp(a, [5, 15], [0.2, 0]);
    add("J", band(b, half, half + g.t), at(LEE.J), a <= 45 ? [j, j] : null);
    add("I", band(b, half + g.t, d), at(LEE.I), a > 5 && a <= 45 ? [0, 0] : null);
  } else if (kind === "pulpetti0") {
    add("F", E.F, neg0("F"), at(POS0.F)); add("G", E.G, neg0("G"), at(POS0.G)); add("H", band(b, E.t, d), neg0("H"), at(POS0.H));
  } else if (kind === "pulpetti180") {
    add("F", E.F, at(MONO180.F)); add("G", E.G, at(MONO180.G)); add("H", band(b, E.t, d), at(MONO180.H));
  } else if (kind === "harja90") {
    const g = b / 2 - E.w, l = mid - E.t;
    add("F", E.F, at(DUO90.F)); add("G", [[E.w, 0, g, E.t], [b / 2, 0, g, E.t]], at(DUO90.G));
    add("H", [[0, E.t, b / 2, l], [b / 2, E.t, b / 2, l]], at(DUO90.H)); add("I", [[0, mid, b / 2, d - mid], [b / 2, mid, b / 2, d - mid]], at(DUO90.I));
  } else {
    add("Fup", [E.F[0]], at(MONO90.Fup)); add("Flow", [E.F[1]], at(MONO90.Flow)); add("G", E.G, at(MONO90.G)); add("H", band(b, E.t, mid), at(MONO90.H)); add("I", band(b, mid, d), at(MONO90.I));
  }
  return out;
}
