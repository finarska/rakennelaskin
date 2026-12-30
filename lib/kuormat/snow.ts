import { clamp, interp, outOfRange } from "./util";

/** Lumikuorma, SFS-EN 1991-1-3 ja ympäristöministeriön asetus 6/16. Yksiköt m ja kN/m². */

export type Exposure = "tuulinen" | "normaali" | "suojainen";
export type RoofShape = "pulpetti" | "harja" | "saha" | "ylempi" | "este";
export const SHAPES: Record<RoofShape, string> = {
  pulpetti: "Tasa- tai pulpettikatto", harja: "Harjakatto", saha: "Vierekkäiset harjakatot", ylempi: "Korkeampi rakennus vieressä", este: "Kaide tai muu este",
};
export const SNOW_GAMMA = 2; // kN/m³, kinostunut lumi, 5.3.6 ja 6.2

export interface SnowInput {
  sk: number;
  exposure: Exposure;
  Ct: number;
  short: number; // koko katon lyhyempi sivumitta
  long: number;
  shape: RoofShape;
  a1: number; // lappeen kaltevuus [°]
  a2: number;
  guard: boolean; // lumieste tai kaide estää liukumisen
  h: number; // korkeusero tai esteen korkeus
  b1: number; // ylemmän rakennuksen leveys
  b2: number; // alemman katon leveys kinostuman suunnassa
  L: number; // alemman katon pituus seinän suunnassa
  aUp: number; // ylemmän katon kaltevuus alempaan päin
  bUp: number; // ylemmän lappeen vaakamitta alempaan päin
  guardUp: boolean;
}
export const SNOW_DEFAULT: SnowInput = {
  sk: 2.5, exposure: "normaali", Ct: 1, short: 12, long: 20, shape: "ylempi", a1: 20, a2: 20, guard: false,
  h: 3, b1: 12, b2: 8, L: 10, aUp: 0, bUp: 6, guardUp: false,
};

export function validateSnow(i: SnowInput) {
  const e = outOfRange(i, [["sk", "Maanpinnan lumikuorma sk", 0.5, 10], ["Ct", "Lämpökerroin Ct", 0.1, 1], ["short", "Katon lyhyempi sivu", 0.5, 1000], ["long", "Katon pitempi sivu", 0.5, 1000]]);
  if (!e.length && i.long < i.short) e.push("Katon pitempi sivu ei voi olla lyhyempää sivua pienempi.");
  if (i.shape === "pulpetti") e.push(...outOfRange(i, [["a1", "Katon kaltevuus", 0, 90]]));
  if (i.shape === "harja" || i.shape === "saha") e.push(...outOfRange(i, [["a1", "Vasemman lappeen kaltevuus", 0, 90], ["a2", "Oikean lappeen kaltevuus", 0, 90]]));
  if (i.shape === "ylempi") e.push(...outOfRange(i, [["h", "Korkeusero h", 0.1, 100], ["b1", "Ylemmän rakennuksen leveys b1", 0.5, 500], ["b2", "Alemman katon leveys b2", 0.1, 500], ["L", "Alemman katon pituus", 0.1, 500], ["aUp", "Ylemmän katon kaltevuus", 0, 90], ["bUp", "Ylemmän lappeen vaakamitta", 0, 500]]));
  if (i.shape === "ylempi" && !e.length && i.bUp > i.b1) e.push("Ylemmän lappeen vaakamitta ei voi olla rakennuksen leveyttä b1 suurempi.");
  if (i.shape === "este") e.push(...outOfRange(i, [["h", "Esteen korkeus h", 0.05, 50], ["b2", "Katon leveys esteestä", 0.1, 500]]));
  return e;
}

/** Taulukko 5.2. Lumieste: μ1 vähintään 0,8 (5.3.2(2)). */
export const mu1 = (a: number, guard = false) => (guard ? 0.8 : interp(a, [30, 60], [0.8, 0]));
/** Taulukko 5.2; yli 60° arvo 1,6 (FI). */
export const mu2 = (a: number) => interp(a, [0, 30], [0.8, 1.6]);

/** Tuulensuojaisuuskerroin, taulukot 1 ja 2 (FI). Suurilla katoilla korotuskerroin interpoloidaan. */
export function exposureCoef(x: Exposure, short: number, long: number) {
  const base = x === "tuulinen" ? (short > 50 ? 1 : 0.8) : x === "suojainen" ? 1.2 : 1;
  if (short <= 50) return { base, k: 1, Ce: base };
  const at = (ys: number[]) => interp(short, [50, 75, 100], ys);
  const k = interp(long / short, [1, 2], [at([1, 1.1, 1.2]), at([1.1, 1.2, 1.25])]);
  return { base, k, Ce: base * k };
}

/** Kertoimen μw yläraja alemman katon pinta-alasta (FI, 5.3.6). */
export const muwLimit = (A: number) => interp(A, [1, 2, 6], [0.8, 1.5, 2.5]);

export interface Pt { x: number; mu: number; s: number }
export interface SnowCase { label: string; pts: Pt[] }

export function snow(i: SnowInput) {
  const errors = validateSnow(i);
  if (errors.length) return { errors, warnings: [] as string[], values: null };
  const warnings: string[] = [], steps: [string, string][] = [];
  const f = (v: number, n = 2) => v.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
  const E = exposureCoef(i.exposure, i.short, i.long), k = E.Ce * i.Ct * i.sk;
  const pt = (x: number, mu: number): Pt => ({ x, mu, s: mu * k });
  const flat = (x1: number, x2: number, mu: number) => [pt(x1, mu), pt(x2, mu)];
  const cases: SnowCase[] = [];
  steps.push(["Tuulensuojaisuuskerroin Ce", E.k === 1 ? f(E.Ce) : `${f(E.base)} · ${f(E.k, 3)} = ${f(E.Ce, 3)}`]);
  let ls: number | null = null;

  if (i.shape === "pulpetti") {
    const m = mu1(i.a1, i.guard);
    cases.push({ label: "Tasainen kuorma", pts: flat(0, 1, m) });
    steps.push(["Muotokerroin μ1", f(m)]);
  } else if (i.shape === "harja") {
    const m1 = mu1(i.a1, i.guard), m2 = mu1(i.a2, i.guard), two = (a: number, b: number) => [...flat(0, 1, a), ...flat(1, 2, b)];
    cases.push({ label: "Tapaus i: kinostumaton", pts: two(m1, m2) }, { label: "Tapaus ii: vasen lape puolittuu", pts: two(m1 / 2, m2) }, { label: "Tapaus iii: oikea lape puolittuu", pts: two(m1, m2 / 2) });
    steps.push(["Muotokerroin μ1, vasen", f(m1)], ["Muotokerroin μ1, oikea", f(m2)]);
  } else if (i.shape === "saha") {
    // Harja – sisätaite – harja; reunalappeilla μ1, taitteessa μ2(keskikaltevuus), kuva 5.4.
    const m1 = mu1(i.a1, i.guard), m2 = mu1(i.a2, i.guard), am = (i.a1 + i.a2) / 2, mv = mu2(am);
    cases.push({ label: "Tapaus i: kinostumaton", pts: [...flat(0, 1, m1), ...flat(1, 2, m2), ...flat(2, 3, m1), ...flat(3, 4, m2)] },
      { label: "Tapaus ii: lumi kinostuu sisätaitteeseen", pts: [...flat(0, 1, m1), pt(1, m2), pt(2, mv), pt(3, m1), ...flat(3, 4, m2)] });
    steps.push(["Muotokerroin μ1, vasen", f(m1)], ["Muotokerroin μ1, oikea", f(m2)], [`Sisätaite μ2, keskikaltevuus ${f(am, 1)}°`, f(mv)]);
    if (Math.max(i.a1, i.a2) > 60) warnings.push("Lappeen kaltevuus on yli 60°. Sisätaitteessa käytetään Suomen liitteen arvoa 1,6.");
  } else {
    const drift = i.shape === "ylempi";
    ls = clamp(2 * i.h, 2, 6); // FI
    let top: number;
    const depth = (SNOW_GAMMA * i.h) / i.sk;
    if (drift) {
      const upper = mu1(i.aUp, i.guardUp);
      // Liukuva lumi: 50 % ylemmän lappeen kuormasta kolmiona matkalla ls, 5.3.6(1).
      const slides = i.aUp > 15 && !i.guardUp, ms = slides ? (upper * i.bUp) / ls : 0;
      const A = i.b2 * i.L, lim = muwLimit(A), raw = (i.b1 + i.b2) / (2 * i.h);
      const mw = clamp(Math.min(raw, depth), 0.8, lim);
      top = ms + mw;
      steps.push(["Kinostumispituus ls = 2·h, rajat 2–6 m", `${f(ls)} m`], ["Liukuva lumi μs", f(ms)], ["(b1 + b2)/(2·h)", f(raw)], ["Yläraja γ·h/sk", f(depth)], [`Yläraja alan ${f(A, 1)} m² mukaan`, f(lim)], ["Tuulen kinostama μw", f(mw)], ["Muotokerroin seinän vieressä μ2 = μs + μw", f(top)]);
      if (i.aUp > 15 && i.guardUp) warnings.push("Ylemmän katon lumen liukuminen jätettiin pois lumiesteen vuoksi. Mitoita lumieste liukuvalle lumelle.");
    } else {
      top = clamp(depth, 0.8, 2);
      steps.push(["Kinostumispituus ls = 2·h, rajat 2–6 m", `${f(ls)} m`], ["γ·h/sk", f(depth)], ["Muotokerroin esteen vieressä μ2, rajat 0,8–2,0", f(top)]);
    }
    cases.push({ label: "Tapaus i: kinostumaton", pts: flat(0, i.b2, 0.8) });
    const x = Math.min(ls, i.b2), end = top + ((0.8 - top) * x) / ls; // b2 < ls: kuvio katkeaa katon reunaan
    cases.push({ label: "Tapaus ii: kinostunut", pts: i.b2 > ls ? [pt(0, top), pt(ls, 0.8), pt(i.b2, 0.8)] : [pt(0, top), pt(x, end)] });
    if (i.b2 < ls) warnings.push(`Katto on kinostumispituutta kapeampi. Kuorma katon ulkoreunalla on ${f(end * k)} kN/m².`);
    const kin = cases[1].pts.slice(1).reduce((s, p, n) => s + ((p.s + cases[1].pts[n].s) / 2) * (p.x - cases[1].pts[n].x), 0);
    steps.push(["Kinostunut kuorma yhteensä katon leveydellä", `${f(kin)} kN/m`]);
  }
  const max = Math.max(...cases.flatMap((c) => c.pts.map((p) => p.s)));
  if (i.Ct < 1) {
    warnings.push("Lämpökerroin alle 1 edellyttää tarkempaa selvitystä. Katon lumikuorman on oltava vähintään 0,5 kN/m² (FI).");
    if (cases.some((c) => Math.max(...c.pts.map((p) => p.s)) < 0.5)) warnings.push("Laskettu kuorma alittaa arvon 0,5 kN/m². Käytä vähintään sitä.");
  }
  return { errors, warnings, values: { Ce: E.Ce, k, cases, steps, ls, max } };
}
