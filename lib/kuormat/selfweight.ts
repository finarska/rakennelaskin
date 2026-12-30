import { findProfile, type AnySeries } from "../teras/profiles";
import { G, material } from "./materials";

/** Kerros: t mm, g kN/m³ tai kN/m². ribs = puut tai rivat, leveys b ja jako k (mm). flat = vaakatasossa kaltevassa katossa. */
export interface Layer { m: string; t: number; g: number; ribs: boolean; b: number; k: number; flat: boolean }
export type Kind = "taso" | "seina" | "katto";
export interface StructureInput { kind: Kind; layers: Layer[]; slope: number; L: number }
export const KINDS: Record<Kind, string> = { taso: "Laatta tai tasokatto", seina: "Seinä", katto: "Kalteva katto" };

export const layerOf = (id: string, t?: number, ribs?: [b: number, k: number]): Layer => {
  const m = material(id)!;
  return { m: id, t: t ?? m.t, g: m.g, ribs: !!ribs, b: ribs?.[0] ?? 48, k: ribs?.[1] ?? 600, flat: id === "ristikko" };
};
const flat = (l: Layer): Layer => ({ ...l, flat: true });

export const PRESETS: { id: string; name: string; kind: Kind; L: number; layers: Layer[] }[] = [
  { id: "vp", name: "Ontelolaattavälipohja", kind: "taso", L: 6, layers: [layerOf("parketti"), layerOf("sem", 40), layerOf("o32"), layerOf("tate")] },
  { id: "tbvp", name: "Paikallavaluvälipohja", kind: "taso", L: 6, layers: [layerOf("parketti"), layerOf("sem", 30), layerOf("tb", 250), layerOf("tate")] },
  { id: "puuvp", name: "Puuvälipohja", kind: "taso", L: 4, layers: [layerOf("parketti"), layerOf("lastu"), layerOf("kerto", 300, [45, 400]), layerOf("kvpehmea", 100), layerOf("c24", 48, [48, 400]), layerOf("gn13"), layerOf("gn13")] },
  { id: "yp", name: "Ontelolaattayläpohja, kermikate", kind: "taso", L: 6, layers: [layerOf("pkermi"), layerOf("akermi"), layerOf("kvpinta"), layerOf("kvkatto", 380), layerOf("o27"), layerOf("tate")] },
  { id: "puuyp", name: "Puuyläpohja, tiilikate", kind: "katto", L: 5, layers: [layerOf("btiili"), layerOf("c24", 48, [48, 350]), layerOf("c24", 25, [48, 900]), layerOf("ristikko"), flat(layerOf("lasip", 450)), flat(layerOf("c24", 48, [48, 400])), flat(layerOf("gn13"))] },
  { id: "sw", name: "Betonisandwich-seinä", kind: "seina", L: 3, layers: [layerOf("tb", 80), layerOf("kvelem", 220), layerOf("tb", 150)] },
  { id: "tiiliulko", name: "Tiiliverhottu betoniseinä", kind: "seina", L: 3, layers: [layerOf("reika", 130), layerOf("kvjulk", 200), layerOf("tb", 180)] },
  { id: "puuus", name: "Puurunkoseinä, puuverhous", kind: "seina", L: 2.7, layers: [layerOf("c24", 23), layerOf("c24", 22, [100, 600]), layerOf("gtx9"), layerOf("c24", 198, [48, 600]), layerOf("kvpehmea", 198), layerOf("c24", 48, [48, 600]), layerOf("kvpehmea", 48), layerOf("gn13")] },
  { id: "vs", name: "Kevyt kipsilevyväliseinä", kind: "seina", L: 2.7, layers: [layerOf("gn13"), layerOf("c24", 66, [42, 600]), layerOf("kvpehmea", 50), layerOf("gn13")] },
  { id: "tiilivs", name: "Rapattu tiiliväliseinä", kind: "seina", L: 2.7, layers: [layerOf("ks", 10), layerOf("kahi", 130), layerOf("ks", 10)] },
];
const copy = (l: Layer[]) => l.map((x) => ({ ...x }));
export const fromPreset = (id: string): StructureInput => { const p = PRESETS.find((x) => x.id === id)!; return { kind: p.kind, layers: copy(p.layers), slope: p.kind === "katto" ? 20 : 0, L: p.L }; };
export const STRUCTURE_DEFAULT = fromPreset("vp");

const within = (x: number, lo: number, hi: number) => Number.isFinite(x) && x >= lo && x <= hi;
export function validateStructure(i: StructureInput): string[] {
  const e: string[] = [];
  if (!i.layers.length) e.push("Lisää ainakin yksi kerros.");
  i.layers.forEach((l, n) => {
    const m = material(l.m), at = `Kerros ${n + 1}`;
    if (!m) { e.push(`${at}: tuntematon materiaali.`); return; }
    if (m.unit === "vol" && !within(l.t, 0.1, 5000)) e.push(`${at}: anna paksuus väliltä 0,1–5 000 mm.`);
    if (!within(l.g, 0, 200)) e.push(`${at}: anna paino väliltä 0–200.`);
    if (m.unit === "vol" && l.ribs && !(within(l.b, 1, 5000) && within(l.k, 1, 5000) && l.b <= l.k)) e.push(`${at}: leveyden on oltava yli 0 ja enintään jaon suuruinen.`);
  });
  if (i.kind === "katto" && !within(i.slope, 0, 75)) e.push("Katon kaltevuus: anna arvo väliltä 0–75.");
  if (!within(i.L, 0, 100)) e.push(`${i.kind === "seina" ? "Seinän korkeus" : "Kuormitusleveys"}: anna arvo väliltä 0–100.`);
  return e;
}

/** Kerroksen paino kN/m² omassa tasossaan. */
export const layerWeight = (l: Layer) => (material(l.m)!.unit === "area" ? l.g : (l.g * l.t) / 1000 * (l.ribs ? l.b / l.k : 1));

export function structure(i: StructureInput) {
  const errors = validateStructure(i);
  if (errors.length) return { errors, values: null };
  const cos = i.kind === "katto" ? Math.cos((i.slope * Math.PI) / 180) : 1;
  // Lappeen suuntaiset kerrokset jaetaan cos α:lla, vaakatasossa olevat (ristikko, alapaarteen kerrokset) eivät.
  const rows = i.layers.map((l) => ({ name: material(l.m)!.name, g: layerWeight(l) / (l.flat ? 1 : cos) }));
  const sum = rows.reduce((s, r) => s + r.g, 0);
  return { errors, values: { rows, g: sum, kg: (sum * 1000) / G, line: sum * i.L } };
}

export type Shape = "suorakaide" | "pyorea" | "profiili";
export interface MemberInput { shape: Shape; m: string; g: number; b: number; h: number; series: AnySeries; profile: string; L: number }
export const MEMBER_DEFAULT: MemberInput = { shape: "suorakaide", m: "tb", g: 25, b: 380, h: 580, series: "HEA", profile: "HEA 200", L: 6 };
export function validateMember(i: MemberInput): string[] {
  const e: string[] = [], steel = i.shape === "profiili";
  if (steel) { if (!findProfile(i.series, i.profile)) e.push("Valitse profiili."); } else {
    if (material(i.m)?.unit !== "vol") e.push("Valitse materiaali.");
    if (!within(i.g, 0, 200)) e.push("Tilavuuspaino: anna arvo väliltä 0–200.");
    if (!within(i.b, 1, 5000)) e.push(`${i.shape === "pyorea" ? "Halkaisija" : "Leveys b"}: anna arvo väliltä 1–5 000.`);
    if (i.shape === "suorakaide" && !within(i.h, 1, 5000)) e.push("Korkeus h: anna arvo väliltä 1–5 000.");
  }
  if (!within(i.L, 0, 200)) e.push("Pituus: anna arvo väliltä 0–200.");
  return e;
}
/** Palkin tai pilarin paino kN/m ja koko sauvalle kN. */
export function member(i: MemberInput) {
  const errors = validateMember(i);
  if (errors.length) return { errors, values: null };
  const g = i.shape === "profiili" ? (findProfile(i.series, i.profile)!.mass * G) / 1000
    : (i.g * (i.shape === "pyorea" ? (Math.PI / 4) * i.b ** 2 : i.b * i.h)) / 1e6;
  return { errors, values: { g, kg: (g * 1000) / G, total: g * i.L } };
}
