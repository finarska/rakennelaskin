import { outOfRange } from "../kuormat/util";
import { MATERIALS, WOOD, type MaterialId } from "./materials";

export type Part = "seina" | "alapohja" | "ylapohja";
/** Mihin rakenne rajoittuu: ulkoilma, tuulettuva ryömintätila tai maa. */
export type Base = "ilma" | "ryominta" | "maa";
export type Use = "lammin" | "puolilammin" | "loma";
/** Ainekerros sisältä ulos. d mm, l W/(mK). frame: puurunko kerroksessa, leveys b ja jako s mm, extra = muiden puiden osuus %, lw = puun lämmönjohtavuus. */
export type Layer = { m: MaterialId; name: string; d: number; l: number; frame: boolean; b: number; s: number; extra: number; lw?: number };
export type UInput = {
  type: string; base: Base; vent: boolean; layers: Layer[]; main: number; use: Use; target: number;
  gap: "0" | "1" | "2"; fn: number; fd: number; fl: number;
  A: number; P: number; lg: number; w: number;
  edge: "ei" | "vaaka" | "pysty"; D: number; dn: number; ln: number;
  h: number; Uw: number; Rg: number; open: number; v: number; fw: "0.02" | "0.05" | "0.1";
};

/** Vertailuarvot, asetus 1010/2017 24 §; 868/2026 säilyttää samat arvot. */
export const REF: Record<Use, { wall: number; log: number; logMin: number; air: number; crawl: number; ground: number }> = {
  lammin: { wall: 0.17, log: 0.4, logMin: 180, air: 0.09, crawl: 0.17, ground: 0.16 },
  puolilammin: { wall: 0.26, log: 0.6, logMin: 180, air: 0.14, crawl: 0.26, ground: 0.24 },
  loma: { wall: 0.24, log: 0.8, logMin: 130, air: 0.15, crawl: 0.19, ground: 0.24 },
};
export function reference(part: Part, i: Pick<UInput, "base" | "use" | "layers">) {
  const r = REF[i.use];
  if (part === "seina") {
    const log = i.layers.filter((l) => l.m === "clt").reduce((a, l) => a + l.d, 0) >= r.logMin;
    return log ? { U: r.log, name: "massiivipuuseinä" } : { U: r.wall, name: "seinä" };
  }
  if (part === "ylapohja") return { U: r.air, name: "yläpohja" };
  if (i.base === "maa") return { U: r.ground, name: "maata vasten oleva rakennusosa" };
  return i.base === "ryominta" ? { U: r.crawl, name: "ryömintätilaan rajoittuva alapohja" } : { U: r.air, name: "ulkoilmaan rajoittuva alapohja" };
}

/** Pintavastukset, EN ISO 6946. Hyvin tuuletetun ilmavälin takana Rse = Rsi. */
export function surfaces(part: Part, base: Base, vent: boolean) {
  const Rsi = part === "seina" ? 0.13 : part === "ylapohja" ? 0.1 : 0.17;
  return { Rsi, Rse: base === "ryominta" || (vent && base === "ilma") ? Rsi : 0.04 };
}

export const woodShare = (l: Layer) => (l.frame ? l.b / l.s + l.extra / 100 : 0);
/** Puun λ. Ennen kentän lisäämistä tallennetuissa laskelmissa arvo puuttuu. */
export const woodL = (l: Layer) => l.lw ?? WOOD;
/** Runkokerroksen λ-arvojen suhde. RakMk C4 (2003) 2.2.5: yli viisinkertaisella erolla rinnakkaisten osien kaava ei sovellu. */
export const lambdaRatio = (l: Layer) => Math.max(woodL(l) / l.l, l.l / woodL(l));
export const RATIO_MAX = 5;

/** Kerrosten näyttöjärjestys kuten rakennetyyppikuvissa: seinä ulkoa sisälle, vaakarakenteet ylhäältä alas. outer = laskennan ulkopuolisten kerrosten määrä. */
export function displayOrder(part: Part, n: number, outer: number) {
  const ids = Array.from({ length: n }, (_, k) => k), down = part === "alapohja";
  return { order: down ? ids : ids.reverse(), num: (k: number) => (down ? k + 1 : outer + n - k) };
}
const insulating = (l: Layer) => l.frame || l.l <= 0.065;

/** Lämmönvastuksen ylä- ja alalikiarvo. Eri kerrosten rungot oletetaan toisistaan riippumattomiksi (ristikkäisiksi). */
export function resistance(layers: Layer[], Rsi: number, Rse: number) {
  let paths = [{ f: 1, R: Rsi + Rse }];
  const rows = layers.map((l) => {
    const d = l.d / 1000, f = woodShare(l), Ri = d / l.l, Rw = d / woodL(l);
    paths = f > 0 ? paths.flatMap((p) => [{ f: p.f * (1 - f), R: p.R + Ri }, { f: p.f * f, R: p.R + Rw }]) : paths.map((p) => ({ f: p.f, R: p.R + Ri }));
    return { f, Ri, R: 1 / ((1 - f) / Ri + f / Rw) };
  });
  const upper = 1 / paths.reduce((a, p) => a + p.f / p.R, 0);
  const lower = Rsi + Rse + rows.reduce((a, r) => a + r.R, 0);
  return { rows, upper, lower, R: (upper + lower) / 2 };
}

/** Maanvarainen laatta, EN ISO 13370. Rf on lattian ainekerrosten lämmönvastus. */
export function slab(i: UInput, Rf: number) {
  const B = i.A / (0.5 * i.P), dt = i.w + i.lg * (0.17 + Rf + 0.04);
  const U0 = dt < B ? ((2 * i.lg) / (Math.PI * B + dt)) * Math.log((Math.PI * B) / dt + 1) : i.lg / (0.457 * B + dt);
  let psi = 0;
  if (i.edge !== "ei") {
    const dn = i.dn / 1000, d1 = Math.max(0, (dn / i.ln - dn / i.lg) * i.lg), D = i.edge === "pysty" ? 2 * i.D : i.D;
    psi = -(i.lg / Math.PI) * (Math.log(D / dt + 1) - Math.log(D / (dt + d1) + 1));
  }
  return { B, dt, U0, psi, U: U0 + (2 * psi) / B };
}

/** Tuulettuva ryömintätila, EN ISO 13370, tilan pohja enintään 0,5 m maanpinnan alapuolella. */
export function crawl(i: UInput, Uf: number) {
  const B = i.A / (0.5 * i.P), dg = i.w + i.lg * (0.17 + i.Rg + 0.04);
  const Ug = ((2 * i.lg) / (Math.PI * B + dg)) * Math.log((Math.PI * B) / dg + 1);
  const eps = ((i.open / 1000) * i.A) / i.P;
  const Ux = (2 * i.h * i.Uw) / B + (1450 * eps * i.v * Number(i.fw)) / B;
  return { B, dg, Ug, Ux, U: 1 / (1 / Uf + 1 / (Ug + Ux)) };
}

const GAP = { "0": 0, "1": 0.01, "2": 0.04 };

function solve(part: Part, i: UInput) {
  const { Rsi, Rse } = surfaces(part, i.base, i.vent), r = resistance(i.layers, Rsi, Rse);
  const ins = i.layers.map((l, k) => ({ l, R: r.rows[k].R })).filter((x) => insulating(x.l));
  const framed = ins.filter((x) => x.l.frame), sum = (a: { R: number }[]) => a.reduce((s, x) => s + x.R, 0);
  // Raot: rungon kerrokset, tai kaikki eristeet, jos runkoa ei ole. Kiinnikkeet lävistävät kaikki eristekerrokset.
  const Rgap = sum(framed.length ? framed : ins), Rins = sum(ins), dins = ins.reduce((s, x) => s + x.l.d / 1000, 0);
  const ground = i.base === "maa";
  const dUg = GAP[i.gap] * (Rgap / r.R) ** 2;
  const dUf = !ground && i.fn > 0 && dins > 0 ? ((0.8 * i.fl * Math.PI * (i.fd / 2000) ** 2 * i.fn) / dins) * (Rins / r.R) ** 2 : 0;
  const Uc = 1 / r.R + dUg + dUf;
  const s = ground ? slab(i, 1 / Uc - Rsi - Rse) : null, c = i.base === "ryominta" ? crawl(i, Uc) : null;
  return { Rsi, Rse, ...r, U0: 1 / r.R, dUg, dUf, Uc, slab: s, crawl: c, U: s?.U ?? c?.U ?? Uc };
}

export const round2 = (x: number) => Math.round(x * 100 + 1e-9) / 100;

/** Pienin eristepaksuus (10 mm välein), jolla kahteen desimaaliin pyöristetty U-arvo on enintään tavoite. */
export function thicknessFor(part: Part, i: UInput) {
  for (let d = 10; d <= 1000; d += 10) if (round2(solve(part, { ...i, layers: i.layers.map((l, k) => (k === i.main ? { ...l, d } : l)) }).U) <= i.target) return d;
  return null;
}

export function validateU(i: UInput, num = (k: number) => k + 1): string[] {
  const e = i.layers.flatMap((l, k) => {
    const n = `Kerros ${num(k)}`;
    return [
      ...outOfRange(l, [["d", `${n}, paksuus`, 0.1, 2000], ["l", `${n}, lämmönjohtavuus`, 0.005, 400]]),
      ...(l.frame ? outOfRange(l, [["b", `${n}, puun leveys`, 10, 500], ["s", `${n}, runkojako`, 100, 3000], ["extra", `${n}, muut puut`, 0, 50]]) : []),
      ...(l.frame ? outOfRange({ lw: woodL(l) }, [["lw", `${n}, puun lämmönjohtavuus`, 0.05, 1]]) : []),
      ...(l.frame && woodShare(l) > 0.9 ? [`${n}: puun osuus on yli 90 %. Tarkista leveys ja jako.`] : []),
    ];
  });
  if (!i.layers.length) e.push("Lisää vähintään yksi ainekerros.");
  e.push(...outOfRange(i, [["target", "Tavoiteltu U-arvo", 0.03, 5]]));
  if (i.base !== "maa") e.push(...outOfRange(i, [["fn", "Kiinnikkeiden määrä", 0, 100], ...(i.fn > 0 ? [["fd", "Kiinnikkeen halkaisija", 0.5, 50], ["fl", "Kiinnikkeen lämmönjohtavuus", 0.1, 400]] as const : [])]));
  if (i.base !== "ilma") {
    e.push(...outOfRange(i, [["A", "Lattian pinta-ala", 1, 1e6], ["P", "Ulkoseinien piiri", 1, 1e5], ["lg", "Maan lämmönjohtavuus", 0.3, 6], ["w", "Ulkoseinän paksuus", 0, 2]]));
    // Annetulla alalla pienin mahdollinen piiri on ympyrän piiri. Rivitalon päättyvillä osilla piiri voi olla pienempi, joten vain selvä virhe estetään.
    if (i.A / (0.5 * i.P) > 500) e.push("Lattian pinta-ala ja piiri eivät sovi yhteen.");
  }
  if (i.base === "maa" && i.edge !== "ei") e.push(...outOfRange(i, [["D", "Reunaeristeen leveys tai syvyys", 0.1, 5], ["dn", "Reunaeristeen paksuus", 10, 500], ["ln", "Reunaeristeen lämmönjohtavuus", 0.01, 1]]));
  if (i.base === "ryominta") e.push(...outOfRange(i, [["h", "Lattian korkeus maanpinnasta", 0, 5], ["Uw", "Ryömintätilan seinän U-arvo", 0.05, 6], ["Rg", "Maanpinnan eristeen lämmönvastus", 0, 20], ["open", "Tuuletusaukot", 0, 50], ["v", "Tuulen nopeus", 0, 20]]));
  return e;
}

export function uvalue(part: Part, i: UInput, num = (k: number) => k + 1) {
  const errors = validateU(i, num);
  if (errors.length) return { errors, warnings: [] as string[], values: null };
  const v = solve(part, i), ref = reference(part, i), warnings: string[] = [];
  const over = i.layers.flatMap((l, k) => (l.frame && lambdaRatio(l) > RATIO_MAX + 1e-9 ? [k] : []));
  for (const k of over) warnings.push(`Kerros ${num(k)}: puun ja eristeen lämmönjohtavuuksien suhde on ${lambdaRatio(i.layers[k]).toLocaleString("fi-FI", { maximumFractionDigits: 1 })}, yli 5. Rinnakkaisten osien laskukaava ei sovellu, vaan puu pitää käsitellä kylmäsiltana (RakMk C4 2003, kohta 2.2.5), esimerkiksi numeerisesti (EN ISO 10211).`);
  const rough = over.length > 0 || v.upper / v.lower > 1.5;
  if (v.upper / v.lower > 1.5) warnings.push("Ylä- ja alalikiarvon suhde on yli 1,5. Yksinkertaistettu menetelmä ei sovi rakenteelle, vaan U-arvo pitää laskea numeerisesti (EN ISO 10211).");
  if (v.dUf > 0.2 * v.U0) warnings.push("Kiinnikkeiden vaikutus on yli 20 % U-arvosta. Tarkista määrä ja halkaisija tai laske kylmäsilta numeerisesti.");
  if (i.base === "maa" && i.edge !== "ei" && v.slab!.U <= 0) return { errors: ["Reunaeristeen arvot eivät sovi lattian mittoihin."], warnings, values: null };
  return { errors, warnings, values: { ...v, ref, rough, ok: round2(v.U) <= ref.U, need: i.layers[i.main] ? thicknessFor(part, i) : null } };
}
