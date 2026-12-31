import { REF, type Base, type Layer, type Part, type UInput } from "./calc";
import { MATERIALS, WOOD, type MaterialId } from "./materials";

export const layer = (m: MaterialId, d: number, frame?: [b: number, s: number, extra?: number]): Layer =>
  ({ m, name: MATERIALS[m].name, d, l: MATERIALS[m].l, frame: !!frame, b: frame?.[0] ?? 48, s: frame?.[1] ?? 600, extra: frame?.[2] ?? 0, lw: WOOD });

/** Laskennan ulkopuolinen kerros, joka vain piirretään. d mm on piirroksen mitta. */
export type Outer = { kind: "tiili" | "verhous" | "rako" | "kate" | "maa"; name: string; d: number };
const rako = (d = 30): Outer => ({ kind: "rako", name: "Tuuletusväli", d });
// Järjestys ulkoa sisälle.
const TIILI: Outer[] = [{ kind: "tiili", name: "Tiiliverhous", d: 130 }, rako(40)];
const VERHOUS: Outer[] = [{ kind: "verhous", name: "Ulkoverhous", d: 23 }, rako()];
const LEVY: Outer[] = [{ kind: "verhous", name: "Levyverhous", d: 12 }, rako()];
const ULLAKKO: Outer[] = [{ kind: "kate", name: "Vesikate", d: 20 }, { kind: "rako", name: "Tuulettuva ullakko", d: 150 }];
const KATE: Outer[] = [{ kind: "kate", name: "Vesikate", d: 20 }, rako(100)];

/** Rakennetyyppi. outer: tuuletusvälin ulkopuolinen osa, jota ei lasketa. main: kerros, jonka paksuus mitoitetaan. */
type Type = { id: string; group: string; name: string; layers: Layer[]; main: number; base?: Base; outer?: Outer[]; gap?: "0" | "1"; fn?: number; fd?: number };
const L = layer;
// Ansas k600, vinotangot 300 mm välein: 1/(0,6·0,3) = 5,6 kpl/m². Ala- ja yläohjauspuu 2·48/2600 ≈ 4 %.
const ansas = { fn: 5.6, fd: 5 }, side = { fn: 4, fd: 4 };

export const TYPES: Record<Part, Type[]> = {
  seina: [
    { id: "sw-eps", group: "Betoniseinät", name: "Betonisandwich, grafiitti-EPS", layers: [L("tb", 150), L("epsg", 200), L("tb", 80)], main: 1, ...ansas },
    { id: "sw-eps100", group: "Betoniseinät", name: "Betonisandwich, EPS", layers: [L("tb", 150), L("eps", 230), L("tb", 80)], main: 1, ...ansas },
    { id: "sw-villa", group: "Betoniseinät", name: "Betonisandwich, mineraalivilla", layers: [L("tb", 150), L("villa", 230), L("tb", 80)], main: 1, ...ansas },
    { id: "sw-pir", group: "Betoniseinät", name: "Betonisandwich, PIR", layers: [L("tb", 150), L("pir", 150), L("tb", 80)], main: 1, ...ansas },
    { id: "b-rappaus", group: "Betoniseinät", name: "Betoni, EPS-eristerappaus", layers: [L("tb", 150), L("epsg", 180), L("tasoite", 8)], main: 1 },
    { id: "b-villarappaus", group: "Betoniseinät", name: "Betoni, villaeristerappaus", layers: [L("tb", 150), L("kattovilla", 220), L("tasoite", 10)], main: 1, ...side },
    { id: "b-tiili", group: "Betoniseinät", name: "Betoni, mineraalivilla, tiiliverhous", layers: [L("tb", 150), L("villa", 180), L("tuulivilla", 30)], main: 1, outer: TIILI, ...side },
    { id: "b-levy", group: "Betoniseinät", name: "Betoni, PIR, tuuletettu levyverhous", layers: [L("tb", 150), L("pir", 140)], main: 1, outer: LEVY, ...side },
    { id: "p-villa", group: "Puurunkoseinät", name: "Puurunko, villa ja ristikoolaus", layers: [L("kipsi", 13), L("villa", 48, [48, 600]), L("villa", 198, [48, 600, 4]), L("tuulivilla", 30)], main: 2, outer: VERHOUS, gap: "1" },
    { id: "p-yksi", group: "Puurunkoseinät", name: "Puurunko, villa ja tuulensuojavilla", layers: [L("kipsi", 13), L("villa", 198, [48, 600, 4]), L("tuulivilla", 50)], main: 1, outer: VERHOUS, gap: "1" },
    { id: "p-sellu", group: "Puurunkoseinät", name: "Puurunko, selluvilla ja puukuitulevy", layers: [L("kipsi", 13), L("sellu", 48, [48, 600]), L("sellu", 223, [48, 600, 4]), L("puukuitu", 25)], main: 2, outer: VERHOUS },
    { id: "p-pir", group: "Puurunkoseinät", name: "Puurunko, villa ja sisäpuolinen PIR", layers: [L("kipsi", 13), L("pir", 50), L("villa", 173, [48, 600, 4]), L("kipsi", 9)], main: 2, outer: VERHOUS, gap: "1" },
    { id: "p-tiili", group: "Puurunkoseinät", name: "Puurunko, villa, tiiliverhous", layers: [L("kipsi", 13), L("villa", 48, [48, 600]), L("villa", 198, [48, 600, 4]), L("tuulivilla", 30)], main: 2, outer: TIILI, gap: "1" },
    { id: "clt", group: "Massiivipuuseinät", name: "CLT ja mineraalivilla", layers: [L("clt", 100), L("villa", 200, [48, 600]), L("tuulivilla", 30)], main: 1, outer: VERHOUS, gap: "1" },
    { id: "hirsi", group: "Massiivipuuseinät", name: "Massiivihirsi", layers: [L("clt", 300)], main: 0 },
  ],
  alapohja: [
    { id: "m-eps", group: "Maanvaraiset", name: "Maanvarainen laatta, EPS", base: "maa", layers: [L("tb", 100), L("eps", 200)], main: 1 },
    { id: "m-epsg", group: "Maanvaraiset", name: "Maanvarainen laatta, grafiitti-EPS", base: "maa", layers: [L("tb", 100), L("epsg", 150)], main: 1 },
    { id: "m-xps", group: "Maanvaraiset", name: "Maanvarainen laatta, XPS", base: "maa", layers: [L("tb", 100), L("xps", 200)], main: 1 },
    { id: "r-ontelo", group: "Ryömintätilaiset", name: "Ontelolaatta, EPS alapinnassa", base: "ryominta", layers: [L("tasoite", 50), L("ontelo", 265), L("epsg", 200)], main: 2 },
    { id: "r-puu", group: "Ryömintätilaiset", name: "Puupalkisto ja mineraalivilla", base: "ryominta", layers: [L("lastu", 22), L("villa", 250, [48, 400]), L("tuulivilla", 30)], main: 1, gap: "1" },
    { id: "u-betoni", group: "Ulkoilmaan rajoittuvat", name: "Betonilaatta, mineraalivilla", base: "ilma", layers: [L("tb", 250), L("villa", 380), L("tasoite", 10)], main: 1, ...side },
    { id: "u-puu", group: "Ulkoilmaan rajoittuvat", name: "Puupalkisto ja mineraalivilla", base: "ilma", layers: [L("lastu", 22), L("villa", 400, [48, 600]), L("tuulivilla", 50)], main: 1, outer: VERHOUS, gap: "1" },
  ],
  ylapohja: [
    { id: "ristikko", group: "Puurakenteiset", name: "Ristikko, puhallusvilla", layers: [L("kipsi", 13), L("villa", 123, [42, 900]), L("puhallus", 350)], main: 2, outer: ULLAKKO, gap: "1" },
    { id: "ristikko-sellu", group: "Puurakenteiset", name: "Ristikko, selluvilla", layers: [L("kipsi", 13), L("sellu", 123, [42, 900]), L("sellu", 350)], main: 2, outer: ULLAKKO },
    { id: "palkki", group: "Puurakenteiset", name: "Vino palkkikatto, mineraalivilla", layers: [L("kipsi", 13), L("villa", 48, [48, 400]), L("villa", 400, [51, 900]), L("tuulivilla", 30)], main: 2, outer: KATE, gap: "1" },
    { id: "palkki-pir", group: "Puurakenteiset", name: "Vino palkkikatto, villa ja PIR", layers: [L("kipsi", 13), L("pir", 100), L("villa", 300, [51, 900]), L("tuulivilla", 30)], main: 2, outer: KATE, gap: "1" },
    { id: "o-eps", group: "Betonirakenteiset", name: "Ontelolaatta, EPS ja kattovilla", layers: [L("ontelo", 265), L("eps", 380), L("kattovilla", 30), L("kermi", 8)], main: 1 },
    { id: "o-villa", group: "Betonirakenteiset", name: "Ontelolaatta, kattovilla", layers: [L("ontelo", 265), L("kattovilla", 410), L("kermi", 8)], main: 1 },
    { id: "o-pir", group: "Betonirakenteiset", name: "Ontelolaatta, PIR", layers: [L("ontelo", 265), L("pir", 250), L("kermi", 8)], main: 1 },
    { id: "b-puhallus", group: "Betonirakenteiset", name: "Betonilaatta, puhallusvilla ja ullakko", layers: [L("tb", 200), L("puhallus", 460)], main: 1, outer: ULLAKKO },
    { id: "poimulevy", group: "Teräsrakenteiset", name: "Kantava poimulevy, kattovilla", layers: [L("kattovilla", 420), L("kermi", 8)], main: 0 },
  ],
};
export const typeOf = (part: Part, id: string) => TYPES[part].find((t) => t.id === id);

/** Laskennan ulkopuoliset kerrokset ulkoa sisälle. */
export function outerLayers(part: Part, i: Pick<UInput, "type" | "base" | "vent">): Outer[] {
  if (i.base === "maa") return [{ kind: "maa", name: "Maapohja", d: 150 }];
  if (i.base === "ryominta") return [{ kind: "maa", name: "Maapohja", d: 100 }, { kind: "rako", name: "Tuulettuva ryömintätila", d: 200 }];
  return i.vent ? typeOf(part, i.type)?.outer ?? VERHOUS : [];
}

const COMMON = {
  use: "lammin", fl: 17, A: 120, P: 46, lg: 2, w: 0.4, edge: "ei", D: 1, dn: 100, ln: 0.037, h: 0.6, Uw: 0.3, Rg: 0, open: 4, v: 3, fw: "0.05",
} satisfies Partial<UInput>;
/** Lähtötiedot rakennetyypille. Aiemmat kohdetiedot (käyttötarkoitus, lattian mitat, maa) säilyvät. */
export function fromType(part: Part, id: string, keep?: UInput): UInput {
  const t = typeOf(part, id) ?? TYPES[part][0], base = t.base ?? "ilma", use = keep?.use ?? "lammin", r = REF[use];
  const target = part === "seina" ? (t.id === "hirsi" ? r.log : r.wall) : part === "ylapohja" || base === "ilma" ? r.air : base === "maa" ? r.ground : r.crawl;
  return { ...COMMON, ...keep, use, target, type: t.id, base, vent: !!t.outer, layers: t.layers.map((l) => ({ ...l })), main: t.main, gap: t.gap ?? "0", fn: t.fn ?? 0, fd: t.fd ?? 5 };
}
