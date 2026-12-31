import { cpeA, roofZones, type RoofCase, type RoofType, type RoofZone } from "./roof";
import { interp, outOfRange } from "./util";

/** Tuulikuorma, SFS-EN 1991-1-4 ja ympäristöministeriön asetus 7/16. Yksiköt m, m/s ja kN/m². */

export type Terrain = "0" | "I" | "II" | "III" | "IV";
export const TERRAINS: Record<Terrain, { label: string; z0: number; zmin: number }> = {
  "0": { label: "0, avomeri tai rannikko", z0: 0.003, zmin: 1 },
  I: { label: "I, järvi tai laakea alue", z0: 0.01, zmin: 1 },
  II: { label: "II, matala kasvillisuus", z0: 0.05, zmin: 2 },
  III: { label: "III, esikaupunki, metsä", z0: 0.3, zmin: 5 },
  IV: { label: "IV, kaupunkikeskusta", z0: 1, zmin: 10 },
};
const RHO = 1.25; // kg/m³ (FI)

export interface WindInput {
  terrain: Terrain;
  vb: number; // tuulennopeuden modifioimaton perusarvo vb,0
  co: number; // pinnanmuotokerroin
  x: number; // rakennuksen sivu X
  y: number; // rakennuksen sivu Y
  h: number; // korkeus maasta; harjalle tai pulpetin yläräystäälle, tasakatolla ilman kaidetta
  cpiMax: number;
  cpiMin: number;
  cscd: number;
  area: number; // tarkasteltavan osan kuormitusala m²
  roofType: RoofType;
  hp: number; // tasakaton kaiteen korkeus
  slope: number; // harja- tai pulpettikaton kaltevuus [°]
  ridge: "x" | "y"; // sivu, jonka suuntainen harja tai pulpetin räystäs on
  hs: number; // välivyöhykkeen enimmäiskorkeus, kun h > 2b (hstrip, kuva 7.4)
}
export const WIND_DEFAULT: WindInput = { terrain: "II", vb: 21, co: 1, x: 20, y: 12, h: 8, cpiMax: 0.2, cpiMin: -0.3, cscd: 1, area: 10, roofType: "tasa", hp: 0, slope: 20, ridge: "x", hs: 5 };

const pitched = (i: WindInput) => i.roofType === "harja" || i.roofType === "pulpetti";
/** Alemman räystään korkeus. */
export function eaves(i: WindInput) {
  if (!pitched(i)) return i.h;
  const span = i.ridge === "x" ? i.y : i.x;
  return i.h - (i.roofType === "harja" ? span / 2 : span) * Math.tan((i.slope * Math.PI) / 180);
}

export function validateWind(i: WindInput) {
  const e = outOfRange(i, [
    ["vb", "Tuulennopeuden perusarvo", 10, 50], ["co", "Pinnanmuotokerroin", 1, 2], ["x", "Sivu X", 1, 500], ["y", "Sivu Y", 1, 500], ["h", "Korkeus h", 1, 200],
    ["cpiMax", "Sisäpuolinen paine, suurin", 0, 0.9], ["cpiMin", "Sisäpuolinen paine, pienin", -0.9, 0], ["cscd", "Rakennekerroin", 0.7, 2], ["area", "Kuormitusala", 0.1, 10000],
    ...(i.h > 2 * Math.min(i.x, i.y) ? [["hs", "Välivyöhykkeen korkeus", 1, 200] as const] : []),
    ...(i.roofType === "tasa" ? [["hp", "Kaiteen korkeus", 0, 10] as const] : []), ...(pitched(i) ? [["slope", "Katon kaltevuus", 5, 75] as const] : []),
  ]);
  if (!e.length && i.roofType === "tasa" && i.h + i.hp > 200) e.push("Korkeus kaiteineen saa olla enintään 200 m.");
  if (!e.length && pitched(i) && eaves(i) <= 0) e.push("Katto on korkeampi kuin rakennus. Tarkista korkeus h, kaltevuus ja harjan suunta.");
  return e;
}

/** Puuskanopeuspaine qp(z) kaavoista (4.3)–(4.8). Maastoluokassa 0 kr = 0,18 (FI). */
export function gust(z: number, t: Terrain, vb = 21, co = 1) {
  const { z0, zmin } = TERRAINS[t];
  const kr = t === "0" ? 0.18 : 0.19 * (z0 / 0.05) ** 0.07;
  const ln = Math.log(Math.max(z, zmin) / z0);
  const cr = kr * ln, vm = cr * co * vb, Iv = 1 / (co * ln);
  return { kr, cr, vm, Iv, qp: ((1 + 7 * Iv) * 0.5 * RHO * vm ** 2) / 1000 };
}

/** Taulukko 7.1; h/d > 5 käyttää arvoa h/d = 5 (FI). [cpe,10; cpe,1] */
export function wallCpe(zone: "A" | "B" | "C" | "D" | "E", hd: number): [number, number] {
  if (zone === "A") return [-1.2, -1.4];
  if (zone === "B") return [-0.8, -1.1];
  if (zone === "C") return [-0.5, -0.5];
  if (zone === "D") return [interp(hd, [0.25, 1], [0.7, 0.8]), 1];
  const c = interp(hd, [0.25, 1, 5], [-0.3, -0.5, -0.7]);
  return [c, c];
}

/** Korkeusvyöhykkeet kuvan 7.4 mukaan alhaalta ylös: [alareuna, yläreuna], ze = yläreuna. */
export function strips(h: number, b: number, hs = 5): [number, number][] {
  if (h <= b) return [[0, h]];
  if (h <= 2 * b) return [[0, b], [b, h]];
  const n = Math.ceil((h - 2 * b) / Math.min(hs, b) - 1e-9), s = (h - 2 * b) / n;
  return [[0, b], ...Array.from({ length: n }, (_, k) => [b + k * s, b + (k + 1) * s] as [number, number]), [h - b, h]];
}

/** Voimakerroin cf, RIL 201-1 taulukot 5.1S ja 5.2S. */
export function forceCoef(b: number, d: number, h: number) {
  const lambda = (interp(h, [15, 50], [2, 1.4]) * h) / b, xs = [0.1, 0.2, 0.5, 0.7, 1, 2, 5, 10, 50];
  const rows = [[1.2, 1.2, 1.37, 1.44, 1.28, 0.99, 0.6, 0.54, 0.54], [1.29, 1.29, 1.48, 1.55, 1.38, 1.07, 0.65, 0.58, 0.58], [1.4, 1.4, 1.6, 1.68, 1.49, 1.15, 0.7, 0.63, 0.63]];
  return { lambda, cf: interp(lambda, [1, 3, 10], rows.map((r) => interp(d / b, xs, r))) };
}

export interface RoofGroup { title: string; zones: (RoofZone & { press: number; suct: number })[] }
export interface WindZone { id: string; width: number; c10: number; c1: number; c: number }
export interface ZoneRow extends WindZone { ze: number; z1: number; z2: number; qp: number; press: number; suct: number }
export interface WindDir {
  key: "x" | "y"; b: number; d: number; e: number; hd: number;
  zones: WindZone[]; strips: { z1: number; z2: number; qp: number }[]; rows: ZoneRow[];
  corr: number; F: number; M: number; friction: boolean; dynamic: boolean; roof: RoofGroup[]; roofQ: number; Fcf: number; Mcf: number; cf: number; lambda: number;
}

/** key = sivu, jota vastaan tuuli puhaltaa kohtisuoraan (b = tämän sivun pituus). */
function direction(i: WindInput, key: "x" | "y"): WindDir {
  const b = i[key], d = key === "x" ? i.y : i.x, hd = i.h / d, e = Math.min(b, 2 * i.h);
  const q = (z: number) => gust(z, i.terrain, i.vb, i.co).qp;
  const mk = (id: "A" | "B" | "C" | "D" | "E", width: number): WindZone => {
    const [c10, c1] = wallCpe(id, hd);
    return { id, width, c10, c1, c: cpeA(c10, c1, Math.min(i.area, width * i.h)) };
  };
  const a = Math.min(e / 5, d), bz = Math.min(e, d) - a;
  const zones = [mk("A", a), mk("B", bz), mk("C", d - a - bz), mk("D", b), mk("E", b)].filter((z) => z.width > 1e-9);
  const st = strips(i.h, b, i.hs).map(([z1, z2]) => ({ z1, z2, qp: q(z2) }));
  // Sisäpuolinen paine lasketaan korkeudella h, joka on suurin ulkopinnan ze.
  const qi = q(i.h), up = i.cpiMax * qi, un = i.cpiMin * qi;
  const net = (qp: number, c: number) => ({ press: qp * c - un, suct: qp * c - up });
  const rows = zones.flatMap((z) => st.map((s) => ({ ...z, ze: s.z2, ...s, ...net(s.qp, z.c) })));

  // Kokonaisvoima 5.3(3): seinien D ja E paineet, sisäpuolinen paine kumoutuu. 7.2.2(3): korrelaatiokerroin.
  const corr = interp(hd, [1, 5], [0.85, 1]);
  const dc = wallCpe("D", hd)[0] - wallCpe("E", hd)[0];
  let F = 0, M = 0;
  for (const s of st) { const f = i.cscd * corr * dc * s.qp * b * (s.z2 - s.z1); F += f; M += (f * (s.z1 + s.z2)) / 2; }

  // Katto. Vyöhykemitta e lasketaan katon korkeudesta h, nopeuspaine tasakatolla kaiteen yläreunasta (kuva 7.6).
  const across = key === i.ridge, roofQ = q(i.h + (i.roofType === "tasa" ? i.hp : 0));
  const kinds: [RoofCase, string][] = i.roofType === "tasa" ? [["tasa", "Tasakatto"]]
    : i.roofType === "harja" ? (across ? [["harja0", "Harjakatto, tuuli harjaa vastaan"]] : [["harja90", "Harjakatto, tuuli harjan suuntaan"]])
    : i.roofType === "pulpetti" ? (across ? [["pulpetti0", "Pulpettikatto, tuuli alaräystään puolelta"], ["pulpetti180", "Pulpettikatto, tuuli yläräystään puolelta"]] : [["pulpetti90", "Pulpettikatto, tuuli räystään suuntaan"]]) : [];
  const roof: RoofGroup[] = kinds.map(([kind, title]) => ({
    title,
    zones: roofZones(kind, b, d, e, i.slope, i.area, i.hp / i.h).map((z) => ({ ...z, press: roofQ * ((z.pos ?? z.neg)! - i.cpiMin), suct: roofQ * ((z.neg ?? z.pos)! - i.cpiMax) })),
  }));
  // Pulpetti, tuuli yläräystään puolelta: suojan puolella räystään yläpuolinen osa on kattoa, jonka imu voi ylittää seinän E imun.
  if (i.roofType === "pulpetti" && across) {
    const z = roofZones("pulpetti180", b, d, e, i.slope, 10), he = eaves(i);
    const A = (r: RoofZone) => r.rects.reduce((t, x) => t + x[2] * x[3], 0), avg = z.reduce((t, r) => t + r.neg! * A(r), 0) / z.reduce((t, r) => t + A(r), 0);
    const f = i.cscd * corr * Math.max(0, wallCpe("E", hd)[0] - avg) * roofQ * b * (i.h - he);
    F += f; M += (f * (i.h + he)) / 2;
  }

  // Voimakertoimella (RIL 201-1, 5.3.1S): h ≤ b paine qp(h), muuten qp(z) integroidaan korkeuden yli (5.4S).
  const { cf, lambda } = forceCoef(b, d, i.h);
  let Q = q(i.h) * i.h, S = (Q * i.h) / 2;
  if (i.h > b) {
    Q = S = 0;
    const n = 500, dz = i.h / n;
    for (let k = 0; k < n; k++) { const z = (k + 0.5) * dz, x = q(z) * dz; Q += x; S += x * z; }
  }
  const Fcf = i.cscd * cf * b * Q, Mcf = i.cscd * cf * b * S;
  return {
    key, b, d, e, hd, zones, strips: st, rows, corr, F, M, roof, roofQ, Fcf, Mcf, cf, lambda,
    friction: 2 * d * i.h + b * d > 4 * 2 * b * i.h, // 5.3(4)
    dynamic: i.h >= 15 && !(i.h < 100 && i.h < 4 * d), // 6.2(1)
  };
}

export function wind(i: WindInput) {
  const errors = validateWind(i);
  if (errors.length) return { errors, warnings: [] as string[], values: null };
  const dirs = [direction(i, "x"), direction(i, "y")], g = gust(i.h, i.terrain, i.vb, i.co);
  const all = dirs.flatMap((d) => d.rows);
  const warnings: string[] = [];
  if (i.cscd === 1 && dirs.some((d) => d.dynamic)) warnings.push("Rakennuksen korkeus on vähintään 15 m ja yli nelinkertainen syvyyteen nähden tai vähintään 100 m. Laske rakennekerroin cscd tarkemmin (EN 1991-1-4, 6.3).");
  else if (i.cscd === 1 && i.h >= 15) warnings.push("Arvo cscd = 1 edellyttää kehärakennusta, jossa on jäykistäviä seiniä (EN 1991-1-4, 6.2(1)). Muuten laske rakennekerroin.");
  if (dirs.some((d) => d.friction)) warnings.push("Tuulen suuntaisten pintojen ala on yli nelinkertainen kohtisuoriin pintoihin nähden. Pintapaineista laskettuun kokonaisvoimaan on lisättävä kitkavoima (EN 1991-1-4, 5.3(4) ja 7.5). Voimakerroin cf sisältää kitkan.");
  if (dirs.some((d) => d.lambda > 10)) warnings.push("Rakennuksen hoikkuus λ on yli 10. Voimakertoimen cf taulukko ei koske niin hoikkaa rakennusta.");
  return {
    errors, warnings,
    values: { g, dirs, maxPress: all.reduce((a, r) => (r.press > a.press ? r : a)), maxSuct: all.reduce((a, r) => (r.suct < a.suct ? r : a)) },
  };
}
