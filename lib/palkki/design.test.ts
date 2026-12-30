import { describe, expect, it } from "vitest";
import { ulsCombos } from "../seina/loads";
import { beamEffects, deflectionShape, effect, type BeamLoad, type System } from "./statics";
import { cracked, momentResistance, uncracked, type TSection } from "./section";
import { arrange, DEFAULT_INPUT, designBeam, fireAxis, fireExtra, shrinkage, suggest, type BeamInput } from "./design";

const beam = (p: Partial<BeamInput>): BeamInput => ({ ...DEFAULT_INPUT, ...p });
const load = (p: Partial<BeamLoad>): BeamLoad => ({ name: "", type: "G", q: 0, P: 0, a: 0, ...p });
const check = (i: BeamInput, id: string) => designBeam(i).checks.find((c) => c.id === id)!;

describe("rasitukset", () => {
  const L = 6;
  it("tasainen kuorma, kaikki tuentatavat", () => {
    const l = { q: 10, P: 0, a: 0 };
    expect(effect("simple", l, L, 3).M).toBeCloseTo(45);
    expect(effect("simple", l, L, 0).V).toBeCloseTo(30);
    expect(effect("cantilever", l, L, 0)).toEqual({ M: -180, V: 60 });
    expect(effect("propped", l, L, 0).M).toBeCloseTo(-45);
    expect(effect("propped", l, L, 0).V).toBeCloseTo((5 / 8) * 60);
    expect(effect("propped", l, L, 6).V).toBeCloseTo((-3 / 8) * 60);
    expect(effect("fixed", l, L, 3).M).toBeCloseTo(15);
  });
  it("pistekuorma keskellä: PL/4, 3PL/16, PL/8", () => {
    const l = { q: 0, P: 40, a: 3000 };
    expect(effect("simple", l, L, 3).M).toBeCloseTo(60);
    expect(effect("propped", l, L, 0).M).toBeCloseTo(-45);
    expect(effect("fixed", l, L, 0).M).toBeCloseTo(-30);
    expect(effect("fixed", l, L, 3).M).toBeCloseTo(30);
  });
  it("kuorma suoraan tuella ei rasita palkkia", () => {
    expect(effect("simple", { q: 0, P: 40, a: 0 }, L, 0)).toEqual({ M: 0, V: 0 });
  });
  it("taipumat vastaavat taulukkokaavoja", () => {
    const xs = Array.from({ length: 401 }, (_, k) => (k * L) / 400);
    const max = (s: System, l: { q: number; P: number; a: number }) => Math.max(...deflectionShape(s, xs, xs.map((x) => effect(s, l, L, x).M)));
    const q = { q: 10, P: 0, a: 0 }, P = { q: 0, P: 40, a: 3000 };
    expect(max("simple", q)).toBeCloseTo((5 * 10 * L ** 4) / 384, 1);
    expect(max("cantilever", q)).toBeCloseTo((10 * L ** 4) / 8, 1);
    expect(max("fixed", q)).toBeCloseTo((10 * L ** 4) / 384, 1);
    expect(max("propped", q)).toBeCloseTo((10 * L ** 4) / 184.6, 1);
    expect(max("simple", P)).toBeCloseTo((40 * L ** 3) / 48, 1);
  });
  it("verhokäyrä on sama kuin kaikkien yhdistelmien läpikäynti", () => {
    const loads = [load({ q: 8 }), load({ type: "A", q: 10 }), load({ type: "S1", P: 25, a: 1500 }), load({ type: "W", q: -12 }), load({ type: "A", P: -9, a: 4000 })];
    for (const KFI of [0.9, 1, 1.1]) for (const sys of ["simple", "propped", "fixed", "cantilever"] as System[]) {
      const e = beamEffects(sys, 6000, 3.75, loads, KFI);
      const combos = ulsCombos(loads.map((l) => ({ name: "", type: l.type, N: 0, eTop: 0, eBot: 0, qTop: 0, qBot: 0 })), KFI);
      for (const k of [0, 37, 80, 120, e.xs.length - 1]) {
        const g = effect(sys, { q: 3.75, P: 0, a: 0 }, 6, e.xs[k]), r = loads.map((l) => effect(sys, l, 6, e.xs[k]));
        const M = combos.map((c) => c.gSelf * g.M + r.reduce((t, x, j) => t + c.f[j] * x.M, 0));
        const V = combos.map((c) => c.gSelf * g.V + r.reduce((t, x, j) => t + c.f[j] * x.V, 0));
        expect(e.Mmax[k]).toBeCloseTo(Math.max(...M), 6);
        expect(e.Mmin[k]).toBeCloseTo(Math.min(...M), 6);
        expect(e.Vmax[k]).toBeCloseTo(Math.max(...V), 6);
        expect(e.Vmin[k]).toBeCloseTo(Math.min(...V), 6);
      }
    }
  });
});

describe("poikkileikkaus", () => {
  const s: TSection = { h: 500, bw: 300, bf: 300, hf: 0, tension: [{ y: 457, As: 1256.64 }], compression: [] };
  const fcd = 17, fyd = 500 / 1.15;
  it("suorakaide käsin: As·fyd·(d − a/2)", () => {
    const F = 1256.64 * fyd, a = F / (300 * fcd);
    expect(momentResistance(s, fcd, fyd).M).toBeCloseTo(F * (457 - a / 2), -3);
  });
  it("T-poikkileikkaus: puristus laipassa ja laipan alapuolella", () => {
    const F = 1256.64 * fyd;
    expect(momentResistance({ ...s, bf: 1200, hf: 150 }, fcd, fyd).M).toBeCloseTo(F * (457 - F / (1200 * fcd) / 2), -3);
    const Ff = (400 - 300) * 50 * fcd, a = (F - Ff) / (300 * fcd);
    expect(a).toBeGreaterThan(50);
    expect(momentResistance({ ...s, bf: 400, hf: 50 }, fcd, fyd).M).toBeCloseTo(Ff * (457 - 25) + (F - Ff) * (457 - a / 2), -3);
  });
  it("puristusteräs kasvattaa kestävyyttä ylijäykässä poikkileikkauksessa", () => {
    const o = { ...s, tension: [{ y: 440, As: 5000 }] };
    const a = momentResistance(o, fcd, fyd), b = momentResistance({ ...o, compression: [{ y: 45, As: 1500 }] }, fcd, fyd);
    expect(a.epsS).toBeLessThan(fyd / 200000);
    expect(b.M).toBeGreaterThan(1.1 * a.M);
  });
  it("haljennut poikkileikkaus: toisen asteen yhtälö", () => {
    const ae = 15, n = ae * 1256.64, x = (-n + Math.sqrt(n * n + 2 * 300 * n * 457)) / 300;
    const c = cracked(s, ae);
    expect(c.x).toBeCloseTo(x, 3);
    expect(c.I).toBeCloseTo((300 * x ** 3) / 3 + n * (457 - x) ** 2, -3);
  });
  it("halkeilematon ilman raudoituksen vaikutusta: bh³/12", () => {
    expect(uncracked(s, 1).I).toBeCloseTo((300 * 500 ** 3) / 12, 0);
  });
});

describe("palkki", () => {
  it("esimerkkipalkki: momentti ja leikkaus käsin", () => {
    const r = designBeam(DEFAULT_INPUT), p = 1.15 * (15 + 3.75) + 1.5 * 10;
    expect(r.ok).toBe(true);
    expect(Math.max(...r.effects!.Mmax)).toBeCloseTo((p * 36) / 8, 3);
    expect(Math.abs(r.values!.VEd - p * (3 - 0.457))).toBeLessThan(p * 0.03); // enintään yhden laskentavälin verran varmalla puolella
    expect(r.values!.VEd).toBeGreaterThanOrEqual(p * (3 - 0.457));
    expect(r.values!.VRds).toBeCloseTo(((2 * 50.265) / 200) * 0.9 * 457 * (500 / 1.15) * 2.5 / 1000, 1);
    const k = 1 + Math.sqrt(200 / 457), rho = 1256.64 / (300 * 457);
    expect(r.values!.VRdc).toBeCloseTo((0.12 * k * Math.cbrt(100 * rho * 30) * 300 * 457) / 1000, 1);
  });
  it("pistekuorma lähellä tukea: leikkausta ei vähennetä etäisyydelle d", () => {
    const r = designBeam(beam({ loads: [load({ P: 200, a: 300 })] }));
    expect(r.values!.VEd).toBeCloseTo(Math.max(...r.effects!.Vmax), 6);
  });
  it("suuri leikkaus loiventaa cot θ:n arvoa, ja liian suuri ylittää VRd,max:n", () => {
    const r = designBeam(beam({ L: 3000, phiS: 12, sS: 75, loads: [load({ q: 250 })] }));
    expect(r.values!.cot).toBeLessThan(2.5);
    expect(r.values!.cot).toBeGreaterThan(1);
    expect(check(beam({ L: 3000, loads: [load({ q: 500 })] }), "vmax").ok).toBe(false);
  });
  it("halkeamaleveys käsin", () => {
    const i = DEFAULT_INPUT, r = designBeam(i), v = r.values!;
    const ae = 200000 / v.EcEff, As = v.AsB, b = 300, d = 457;
    const x = (-ae * As + Math.sqrt((ae * As) ** 2 + 2 * b * ae * As * d)) / b, I = (b * x ** 3) / 3 + ae * As * (d - x) ** 2;
    const Mqp = ((15 + 3.75 + 0.3 * 10) * 36) / 8, ss = (ae * Mqp * 1e6 * (d - x)) / I;
    const hc = Math.min(2.5 * 43, (500 - x) / 3), rho = As / (b * hc);
    const sr = 3.4 * 33 + (0.17 * 20) / rho;
    const de = Math.max((ss - ((0.4 * v.fctm) / rho) * (1 + (200000 / v.Ecm) * rho)) / 200000, (0.6 * ss) / 200000);
    expect(check(i, "wkB").util! * 0.4).toBeCloseTo(sr * de, 4);
  });
  it("taipuma on halkeilemattoman ja haljenneen ääriarvon välissä", () => {
    const v = designBeam(DEFAULT_INPUT).values!, M = 97.9;
    const lo = (5 / 48) * M * 1e6 * 36e6 / (v.EcEff * 3.6e9);
    expect(v.w - v.wShrink).toBeGreaterThan(lo * 0.9);
    expect(v.zeta).toBeGreaterThan(0.5);
    expect(designBeam(beam({ h: 900 })).values!.w).toBeLessThan(v.w / 3);
  });
  it("uloke tarvitsee yläteräkset, ei alapinnan mitoitusta", () => {
    const r = designBeam(beam({ system: "cantilever", L: 2500 }));
    expect(r.checks.some((c) => c.id === "mpos")).toBe(false);
    expect(r.checks.find((c) => c.id === "mneg")!.ok).toBe(false);
  });
  it("tangot jakautuvat kerroksiin, ja painopiste nousee", () => {
    const one = arrange(4, 20, DEFAULT_INPUT), two = arrange(8, 20, DEFAULT_INPUT);
    expect(one.layers).toHaveLength(1);
    expect(one.a).toBe(43);
    expect(two.layers.map((l) => l.n)).toEqual([6, 2]);
    expect(two.a).toBeCloseTo((6 * 43 + 2 * 83) / 8);
    expect(two.clear).toBeGreaterThanOrEqual(20);
  });
  it("palotaulukko 5.5 interpoloidaan ja nurkkatangon lisä huomioidaan", () => {
    expect(fireAxis("R 60", 300, true)).toBe(25);
    expect(fireAxis("R 60", 250, true)).toBe(27.5);
    expect(fireAxis("R 60", 200, true)).toBe(40);
    expect(fireAxis("R 60", 200, false)).toBe(30);
    expect(fireAxis("R 90", 140, true)).toBeNull();
  });
  it("palotilanne: ψ1 lumelle, ja suuri teräsjännitys kasvattaa keskiöetäisyyttä", () => {
    const e = beamEffects("simple", 6000, 0, [load({ q: 10 }), load({ type: "S2", q: 10 }), load({ type: "A", q: 10 })], 1);
    expect(e.MfiMax).toBeCloseTo(((10 + 5 + 3) * 36) / 8);
    expect(fireExtra(0.5)).toBe(0);
    expect(fireExtra(0.7)).toBeCloseTo(3.75);
    expect(fireExtra(1)).toBeCloseTo(15);
  });
  it("kutistuma: C20/25, RH 40 %, sementti N, taulukko 3.2 (0,58 ‰)", () => {
    expect((shrinkage(20, 100, 40, "N") - 25e-6) * 1000).toBeCloseTo(0.58, 1);
  });
  it("virheelliset lähtötiedot hylätään", () => {
    for (const p of [{ h: NaN }, { nB: 2.5 }, { flange: true, bf: 200 }, { nB: 40 }, { loads: [load({ P: 5, a: 7000 })] }] as Partial<BeamInput>[])
      expect(designBeam(beam(p)).errors.length).toBeGreaterThan(0);
    expect(designBeam(beam({ loads: [] })).errors).toEqual([]);
  });
});

describe("ehdotus", () => {
  it("täyttää raudoituksen tarkistukset kaikilla tuentatavoilla", () => {
    for (const system of ["simple", "cantilever", "propped", "fixed"] as System[]) for (const flange of [false, true]) {
      const s = suggest(beam({ system, flange, L: system === "cantilever" ? 2500 : 6000 }))!;
      expect(s).not.toBeNull();
      expect(designBeam(s).checks.filter((c) => !c.ok).map((c) => c.id)).toEqual([]);
    }
  });
  it("palauttaa null, kun palkki on liian pieni", () => {
    expect(suggest(beam({ L: 12000, h: 300 }))).toBeNull();
  });
});
