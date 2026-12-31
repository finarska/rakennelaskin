import { BARS, STUDS, cone, coneBasic, plateForces, studValues, type AnchorInput, type Stud } from "./anchors";
/**
 * Betoniin valettavat kiinnityslevyt, 2 × 2 tappia. Mitat ja kestävyydet: Peikko WELDA ja WELDA Strong, tekninen ohje
 * (ES 01/2020 taulukot 3 ja 5, CH 06/2018 taulukot 6 ja 8). Laskurissa tuotteiden nimet ovat Kiinnityslevy ja Kiinnityslevy Strong.
 * NRd, VRd [kN], MRd [kNm]: yksi voima kerrallaan, C25/30 halkeillut, kaukana reunoista, ei lisäraudoitusta.
 * MRd,L: vetoparin varsi levyn pituuden L suunnassa, MRd,B leveyden B suunnassa.
 */
export interface Plate {
  id: string; strong: boolean; B: number; L: number; t: number; hef: number; sB: number; sL: number; d: number;
  NRd: number; VRd: number; MRdL: number; MRdB: number;
}
type Row = [name: string, t: number, hef: number, sB: number, sL: number, d: number, NRd: number, VRd: number, MRdL: number, MRdB: number];
const STANDARD: Row[] = [
  ["100x100-68", 8, 61, 60, 60, 10, 17.2, 30.5, 1.1, 1.1],
  ["100x100-108", 8, 101, 60, 60, 10, 39.9, 47.7, 2.6, 2.6],
  ["100x150-70", 10, 63, 60, 90, 10, 20.3, 37.2, 1.8, 1.3],
  ["100x150-110", 10, 103, 60, 90, 10, 44.3, 49.6, 4.1, 2.9],
  ["100x200-72", 12, 64, 70, 120, 13, 23.9, 46.0, 2.5, 1.6],
  ["100x200-112", 12, 104, 70, 120, 13, 49.5, 88.8, 5.6, 3.4],
  ["100x200-162", 12, 154, 70, 120, 13, 79.2, 89.0, 6.4, 5.4],
  ["100x300-165", 15, 157, 60, 180, 16, 87.7, 140.4, 14.3, 5.5],
  ["150x150-70", 10, 63, 90, 90, 10, 22.7, 44.4, 2.0, 2.0],
  ["150x150-110", 10, 103, 90, 90, 10, 47.9, 52.8, 4.5, 4.5],
  ["150x150-162", 12, 154, 90, 90, 13, 77.9, 90.6, 7.5, 7.5],
  ["200x200-72", 12, 64, 120, 120, 13, 28.5, 58.4, 3.1, 3.1],
  ["200x200-112", 12, 104, 120, 120, 13, 55.9, 94.9, 6.4, 6.4],
  ["200x200-162", 12, 154, 120, 120, 16, 86.6, 143.2, 10.4, 10.4],
  ["200x300-165", 15, 157, 120, 180, 16, 97.6, 145.7, 16.5, 12.0],
  ["250x250-165", 15, 157, 170, 170, 16, 104.2, 150.2, 15.7, 15.7],
  ["300x300-165", 15, 157, 180, 180, 16, 107.5, 151.1, 18.2, 18.2],
];
const STRONG: Row[] = [
  ["150x150-220", 25, 216, 90, 90, 16, 120, 142, 11.4, 11.4],
  ["150x150-285", 25, 281, 90, 90, 16, 171, 142, 15.6, 15.6],
  ["150x200-220", 25, 216, 100, 120, 20, 127, 223, 15.3, 12.4],
  ["150x200-355", 25, 351, 100, 120, 20, 239, 227, 30.5, 24.3],
  ["150x250-220", 25, 216, 100, 190, 20, 138, 235, 21.2, 13.4],
  ["150x250-355", 25, 351, 100, 190, 20, 254, 235, 42.7, 25.8],
  ["200x200-220", 25, 216, 120, 120, 20, 130, 233, 16.0, 16.0],
  ["200x200-355", 25, 351, 120, 120, 20, 244, 233, 31.1, 31.1],
  ["200x250-220", 25, 216, 120, 190, 20, 142, 238, 22.7, 17.5],
  ["200x250-355", 25, 351, 120, 190, 20, 259, 238, 44.1, 33.3],
  ["200x300-280", 25, 276, 120, 200, 25, 193, 352, 35.1, 24.4],
  ["200x300-435", 25, 431, 120, 200, 25, 340, 375, 65.2, 43.5],
  ["250x250-220", 25, 216, 190, 190, 20, 155, 247, 25.0, 25.0],
  ["250x250-355", 25, 351, 190, 190, 20, 274, 247, 47.3, 47.3],
  ["300x300-280", 25, 276, 200, 200, 25, 209, 391, 38.7, 38.7],
  ["300x300-435", 25, 431, 200, 200, 25, 359, 391, 70.3, 70.3],
  ["400x400-280", 30, 276, 300, 300, 25, 252, 404, 61.9, 61.9],
  ["400x400-435", 30, 431, 300, 300, 25, 409, 404, 108, 108],
  ["500x500-280", 30, 276, 400, 400, 25, 298, 411, 87.3, 87.3],
  ["500x500-435", 30, 431, 400, 400, 25, 462, 411, 150, 150],
  ["600x600-280", 30, 276, 500, 500, 25, 349, 415, 117, 117],
  ["600x600-435", 30, 431, 500, 500, 25, 518, 415, 197, 197],
];
const plate = (strong: boolean) => ([name, t, hef, sB, sL, d, NRd, VRd, MRdL, MRdB]: Row): Plate => {
  const [B, L] = name.split("-")[0].split("x").map(Number);
  return { id: (strong ? "S" : "") + name, strong, B, L, t, hef, sB, sL, d, NRd, VRd, MRdL, MRdB };
};
export const CAST_PLATES: Plate[] = [...STANDARD.map(plate(false)), ...STRONG.map(plate(true))];
const byId = new Map(CAST_PLATES.map((p) => [p.id, p]));
export const findPlate = (id: string) => byId.get(id);
/** Nimi ilman sarjaa, esim. 300 × 300, tapin pituus 280. */
export const plateSize = (p: Plate) => `${p.B}×${p.L}-${p.id.split("-")[1]}`;
export const plateName = (p: Plate) => `Kiinnityslevy ${p.strong ? "Strong " : ""}${plateSize(p)}`;
export const studOf = (p: Plate): Stud => (p.strong ? BARS : STUDS)[p.d];
/** Pienin reunaetäisyys ja tappiväli, tekninen ohje taulukko 1. */
export const plateMin = (p: Plate) => (p.d <= 16 ? 50 : 70);

const cache = new Map<string, { cone: number; shear: number }>();
/**
 * Taulukkoarvojen ja EN 1992-4:n mukaan lasketun kestävyyden suhde taulukon oloissa (C25/30 halkeillut, reunat kaukana), enintään 1.
 * Laskettu kartion ja leikkauksen kestävyys kerrotaan tällä, joten levy ei saa taulukkoa suurempaa arvoa.
 */
export function tableFactors(p: Plate, denseRebar: boolean) {
  const key = `${p.id}/${denseRebar}`, hit = cache.get(key);
  if (hit) return hit;
  const v = studValues(p.d, p.hef, true, 25, studOf(p)), a = { ...v, cracked: true, denseRebar } as unknown as AnchorInput, far = 1e5;
  const cap = (s1: number, s2: number, rows: { top: number; bot: number }) => cone(coneBasic(a, 25), 1.5 * p.hef, rows, a, { s1, s2, cTop: far, cBot: far, cSide: far, h: far, fck: 25 }).R / 1.5e3;
  // Yksikkömomentin 1 kNm vetovoima tapeille ja sitä vastaava kartion momenttikestävyys.
  const mom = (s1: number, s2: number, hb: number, bb: number) => {
    const f = plateForces(0, 1e6, { hb, bb, s1, As: v.As, Ec: 31000 });
    return (cap(s1, s2, { top: f.Ttop, bot: f.Tbot }) * 1e3) / (f.Ttop + f.Tbot);
  };
  const all = cap(p.sB, p.sL, { top: 1, bot: 1 });
  const k = Math.min(1, p.NRd / all, p.MRdL / mom(p.sL, p.sB, p.L, p.B), p.MRdB / mom(p.sB, p.sL, p.B, p.L));
  const shear = Math.min(1, p.VRd / Math.min((4 * v.VRks) / v.gMsV, v.k8 * k * all));
  const out = { cone: k, shear };
  cache.set(key, out);
  return out;
}
