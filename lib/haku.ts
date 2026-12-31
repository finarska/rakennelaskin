/**
 * Pienimmän riittävän ratkaisun haku. Betonirakenteissa haetaan ensin pienin poikkileikkaus ja sille kevein raudoitus,
 * teräsrakenteissa kunkin profiilisarjan kevein profiili. Haut ovat generaattoreita, jotta käyttöliittymä voi
 * päivittyä kokojen välissä.
 */
import * as beam from "./palkki/design";
import * as column from "./pilari/design";
import * as wall from "./seina/design";
import * as sBeam from "./teraspalkki/design";
import * as sColumn from "./teraspilari/design";
import { profilesOf, SERIES_LABEL, type AnySeries } from "./teras/profiles";

export interface Option<T> {
  input: T;
  size: string; // poikkileikkaus tai profiili
  detail: string; // raudoitus tai profiilin korkeus
  steel: number; // terästä kg/m, seinässä kg/m²
  util: number;
}
/** Tuottaa edistymisen 0–1 ja palauttaa ratkaisut pienimmästä alkaen. */
export type Search<T> = Generator<number, Option<T>[], void>;

const KG = 7850e-9; // kg/mm³
const area = (p: number) => (Math.PI * p * p) / 4;
const MAX_COVER = 80;

interface Kind<T> {
  loose(i: T): T | null; // kevein raudoitus; peite tai palo voi jäädä täyttymättä
  strict?(i: T): T | null; // kevein raudoitus, jolla kaikki täyttyy
  design(i: T): { ok: boolean; maxUtil: number; warnings: string[]; checks: { id: string; ok: boolean }[] };
  usable(i: T, warnings: string[]): boolean;
  steel(i: T): number;
  coverMatters(i: T): boolean;
}

/** Kevein kaikki ehdot täyttävä raudoitus. Betonipeitettä kasvatetaan 5 mm:n välein vain, jos peite tai palo sitä vaatii. */
function reinforce<T extends { cover: number }>(k: Kind<T>, base: T): T | null {
  let best: T | null = null;
  const passes = (c: T | null): c is T => { if (!c) return false; const r = k.design(c); return r.ok && k.usable(c, r.warnings); };
  const keep = (c: T | null) => { if (passes(c) && (!best || k.steel(c) < k.steel(best) - 1e-9)) best = c; };
  for (let cover = base.cover; ; cover = Math.floor(cover / 5) * 5 + 5) {
    const c = { ...base, cover }, s = k.loose(c);
    if (!s) break;
    const bad = k.design(s).checks.filter((x) => !x.ok).map((x) => x.id);
    if (!bad.length) { keep(s); break; }
    if (bad.some((x) => x !== "cover" && x !== "fire")) break; // muu ehto ei täyty millään raudoituksella
    if (!bad.includes("cover") && k.strict) keep(k.strict(c));
    if (!k.coverMatters(base) || cover + 5 > MAX_COVER) break;
  }
  return best;
}

/**
 * Käy koot läpi pienimmästä alkaen. Ensimmäinen osuma on pienin; sen jälkeen mukaan otetaan enintään 1,5-kertaisia
 * kokoja, jos ne vähentävät terästä vähintään 5 %.
 */
function* scan<T extends { cover: number }>(k: Kind<T>, sizes: number[], at: (s: number) => T, describe: (i: T) => { size: string; detail: string }): Search<T> {
  const out: Option<T>[] = [];
  let first = 0;
  for (const [n, s] of sizes.entries()) {
    if (first && (s > 1.5 * first || out.length >= 5)) break;
    yield n / sizes.length;
    const c = reinforce(k, at(s));
    if (!c) continue;
    first ||= s;
    const steel = k.steel(c);
    if (out.length && steel > 0.95 * out[out.length - 1].steel) continue;
    out.push({ input: c, ...describe(c), steel, util: k.design(c).maxUtil });
  }
  return out;
}

const range = (a: number, b: number, step: number) => {
  const out: number[] = [];
  for (let x = Math.ceil(a / step) * step; x <= b; x += step) out.push(x);
  return out;
};

const WALL: Kind<wall.WallInput> = {
  loose: (i) => wall.suggest(i), strict: (i) => wall.suggest(i, true), design: wall.designWall,
  usable: (i) => (i.twoLayers ? 2 : 1) * area(i.phiV) * (1000 / i.sV) <= 0.02 * 1000 * i.h, // yli 2 % vaatisi haat
  steel: (i) => (i.twoLayers ? 2 : 1) * (area(i.phiV) / i.sV + area(i.phiH) / i.sH) * 1e6 * KG,
  coverMatters: (i) => i.twoLayers,
};
export function searchWall(i: wall.WallInput, step: number): Search<wall.WallInput> {
  const max = i.L >= 400 ? Math.min(600, i.L / 4) : 600; // lyhyempi kuin 4h on pilari
  const min = i.fire === "-" ? 100 : wall.FIRE_TABLE[i.fire][i.fireSides - 1][0]; // ohuin taulukon 5.4 sallima
  return scan(WALL, range(min, max, step), (h) => ({ ...i, h }), (c) => ({
    size: `h = ${c.h} mm`, detail: `pysty T${c.phiV} k${c.sV}, vaaka T${c.phiH} k${c.sH}, peite ${c.cover} mm`,
  }));
}

export type ColumnVary = "both" | "h" | "b";
/** Menetelmä A ei sovellu millään poikkileikkauksella: haku tehdään ilman paloa ja palonkesto jää käyttäjälle. */
export const columnFireOpen = (i: column.ColumnInput) =>
  i.fire !== "-" && (i.cantilever || (Math.max(i.betaH, i.round ? 0 : i.betaB) * i.l) / 1000 > 6);

export function* searchColumn(i: column.ColumnInput, step: number, vary: ColumnVary): Search<column.ColumnInput> {
  const open = columnFireOpen(i), RHO = 0.04; // enimmäismäärä jatkosten ulkopuolella, EC2:n suositus
  const Ac = (c: column.ColumnInput) => (c.round ? area(c.h) : c.b * c.h);
  const kind: Kind<column.ColumnInput> = {
    loose: (c) => (hopeless(c) ? null : column.suggest(c, RHO)), design: column.designColumn,
    usable: (c) => column.barCount(c) * area(c.phi) < RHO * Ac(c),
    steel: (c) => {
      const link = c.round ? Math.PI * (c.h - 2 * c.cover) : 2 * (c.b + c.h) - 8 * c.cover;
      return (column.barCount(c) * area(c.phi) + (area(c.phiL) * link) / c.sL) * 1000 * KG;
    },
    coverMatters: () => true,
  };
  const other = vary === "h" ? i.b : i.h;
  const max = i.round || vary === "both" ? 1200 : Math.min(1200, 4 * other);
  const at = (s: number) => ({ ...i, ...(open ? { fire: "-" as const } : {}), ...(i.round || vary === "h" ? { h: s } : vary === "b" ? { b: s } : { h: s, b: s }) });
  const out = yield* scan(kind, range(i.round || vary === "both" ? 160 : Math.max(160, other / 4), max, step), at, (c) => ({
    size: c.round ? `ø ${c.h} mm` : `${c.h} × ${c.b} mm`,
    detail: `${column.barCount(c)}T${c.phi}, haat T${c.phiL} k${c.sL}, peite ${c.cover} mm`,
  }));
  return open ? out.map((o) => ({ ...o, input: { ...o.input, fire: i.fire } })) : out;
}
/** Nopea karsinta: ylittyykö N–M-kestävyys selvästi (yli 15 %) vielä silloinkin, kun tankoja on joka koossa enimmäismäärä. */
function hopeless(i: column.ColumnInput) {
  return [12, 16, 20, 25, 32].every((phi) => {
    const r = column.designColumn({ ...i, phi, phiL: 8, nB: 6, nH: 6, nRound: 16, fire: "-" });
    return r.errors.length > 0 || r.checks.some((c) => (c.id.startsWith("nm") || c.id === "biax") && (c.util ?? 0) > 1.15);
  });
}

const BEAM: Kind<beam.BeamInput> = {
  loose: (i) => beam.suggest(i), strict: (i) => beam.suggest(i, true), design: beam.designBeam,
  usable: (_, w) => !w.some((x) => x.startsWith("Vetoteräs ei myödä")),
  steel: (i) => (i.nB * area(i.phiB) + i.nT * area(i.phiT)
    + (area(i.phiS) * (2 * (i.bw - 2 * i.cover) + i.legs * (i.h - 2 * i.cover))) / i.sS) * 1000 * KG,
  coverMatters: () => true,
};
export function searchBeam(i: beam.BeamInput, step: number, vary: "h" | "b"): Search<beam.BeamInput> {
  // Rajat, joiden yli rakenne olisi seinämäinen palkki tai laatta (EC2 5.3.1)
  const bMin = i.fire === "-" ? 120 : beam.FIRE_TABLE[i.fire][0][0];
  // Suora ankkurointi on vähintään 10ø, ja ohuin kokeiltava alatanko on T12 (8.4.4)
  const never = (vary === "h" && i.fire !== "-" && i.bw < bMin) || ((i.system === "simple" || i.system === "propped") && i.lbd < 120);
  const sizes = never ? [] : vary === "h"
    ? range(Math.max(160, i.bw / 5), Math.min(1500, i.L / (i.system === "cantilever" ? 1.5 : 3)), step)
    : range(bMin, Math.min(1000, 5 * i.h, i.flange ? i.bf : Infinity), step);
  return scan(BEAM, sizes, (s) => ({ ...i, ...(vary === "h" ? { h: s } : { bw: s }) }), (c) => ({
    size: `${c.bw} × ${c.h} mm`,
    detail: `alhaalla ${c.nB}T${c.phiB}, ylhäällä ${c.nT}T${c.phiT}, haat T${c.phiS} k${c.sS}, peite ${c.cover} mm`,
  }));
}

function* bySeries<T extends { series: AnySeries; profile: string; forming: "cold" | "hot" }>(i: T, suggest: (i: T) => T | null, util: (i: T) => number): Search<T> {
  const all = Object.keys(SERIES_LABEL) as AnySeries[], out: Option<T>[] = [];
  for (const [n, series] of all.entries()) {
    yield n / all.length;
    const s = suggest({ ...i, series });
    if (!s) continue;
    const p = profilesOf(series, i.forming).find((x) => x.name === s.profile)!;
    out.push({ input: series === i.series && s.profile === i.profile ? i : s, size: p.kind === "I" ? p.name : `${SERIES_LABEL[series]} ${p.name}`, detail: `${p.h.toLocaleString("fi-FI")} mm`, steel: p.mass, util: util(s) });
  }
  return out.sort((a, b) => a.steel - b.steel);
}
export const searchSteelBeam = (i: sBeam.SteelBeamInput) => bySeries(i, sBeam.suggest, (c) => sBeam.designSteelBeam(c).maxUtil);
export const searchSteelColumn = (i: sColumn.SteelColumnInput) => bySeries(i, sColumn.suggest, (c) => sColumn.designSteelColumn(c).maxUtil);

export function finish<T>(g: Search<T>): Option<T>[] {
  for (;;) { const n = g.next(); if (n.done) return n.value; }
}
