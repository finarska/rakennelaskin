import { describe, expect, it } from "vitest";
import { displayOrder, reference, resistance, round2, slab, uvalue, validateU, type Part, type UInput } from "./calc";
import { TYPES, fromType, layer } from "./types";

const V = (p: Part, i: UInput) => uvalue(p, i).values!;

describe("U-arvo", () => {
  it("Puuinfon esimerkki: ristikkoyläpohja, 42x123 k900 ja 400 mm puhallusvilla", () => {
    const muovi = { ...layer("muu", 0.2), l: 0.33 };
    const v = V("ylapohja", { ...fromType("ylapohja", "ristikko"), layers: [muovi, layer("villa", 123, [42, 900]), layer("puhallus", 400)] });
    expect(v.upper).toBeCloseTo(13.23, 1); expect(v.lower).toBeCloseTo(13.0, 1); expect(v.R).toBeCloseTo(13.116, 1);
    expect(v.dUg).toBeCloseTo(0.0005, 4); expect(v.U).toBeCloseTo(0.077, 3);
  });
  it("VTT-R-07901-11: betonisandwich 70 + 240 + 80, λ = 0,036", () => {
    const c = (d: number) => ({ ...layer("betoni", d) });
    const i = { ...fromType("seina", "sw-villa"), layers: [c(80), layer("villa", 240), c(70)] };
    expect(V("seina", { ...i, fn: 0 }).U).toBeCloseTo(0.1447, 4);
    // Vinoansas k600, 5 mm RST: numeerisesti ΔU = 0,0051; standardin likikaava antaa hieman varman puolella.
    const d = V("seina", { ...i, fn: 1 / 0.18, fd: 5 }).dUf;
    expect(d).toBeGreaterThan(0.0051); expect(d).toBeLessThan(0.0065);
  });
  it("RT-mallirakenne: betoni 150 ja EPS 180, λ = 0,031, U = 0,17", () => expect(round2(V("seina", fromType("seina", "b-rappaus")).U)).toBe(0.17));
  it("ristikkäiset rungot: neljä lämpövirran reittiä käsin", () => {
    const r = resistance([layer("villa", 36, [100, 1000]), layer("villa", 72, [100, 500])], 0.13, 0.04);
    const a = 1 / 0.13, up = 0.9 * 0.8 / (0.17 + 3) + 0.9 * 0.2 / (0.17 + 1 + 0.072 * a) + 0.1 * 0.8 / (0.17 + 0.036 * a + 2) + 0.1 * 0.2 / (0.17 + 0.108 * a);
    expect(r.upper).toBeCloseTo(1 / up, 6); expect(r.upper).toBeGreaterThan(r.lower);
  });
  it("maanvarainen laatta käsin laskettuna", () => {
    // B = 100/20 = 5; dt = 0,3 + 2·(0,21 + 1,04) = 2,8; U = 4/(5π + 2,8)·ln(5π/2,8 + 1) = 0,4077
    const i = { ...fromType("alapohja", "m-eps"), A: 100, P: 40, lg: 2, w: 0.3 };
    expect(slab(i, 1.04).U).toBeCloseTo(0.4077, 3);
    // Haarat yhtyvät kohdassa dt = B.
    const Rb = (x: number) => (x - 0.3) / 2 - 0.21;
    expect(slab(i, Rb(4.9999)).U).toBeCloseTo(slab(i, Rb(5.0001)).U, 3);
    // Pysty D = 0,5 m vastaa vaakaa D = 1 m; eriste pienentää U-arvoa.
    const e = { ...i, dn: 100, ln: 0.036 };
    expect(slab({ ...e, edge: "pysty", D: 0.5 }, 1.04).U).toBeCloseTo(slab({ ...e, edge: "vaaka", D: 1 }, 1.04).U, 9);
    expect(slab({ ...e, edge: "vaaka", D: 1 }, 1.04).psi).toBeLessThan(0);
  });
  it("ryömintätila käsin laskettuna", () => {
    const v = V("alapohja", { ...fromType("alapohja", "r-ontelo"), A: 100, P: 40, w: 0.3, h: 0.5, Uw: 0.5, open: 4 });
    // dg = 0,72; Ug = 4/(15,708 + 0,72)·ln(22,817) = 0,7614; ε = 0,01; Ux = 0,1 + 1450·0,01·3·0,05/5 = 0,535
    expect(v.crawl!.Ug).toBeCloseTo(0.7614, 3); expect(v.crawl!.Ux).toBeCloseTo(0.535, 6);
    expect(v.U).toBeCloseTo(1 / (1 / v.Uc + 1 / (0.7614 + 0.535)), 4); expect(v.U).toBeLessThan(v.Uc);
  });
  it("tuuletetun verhouksen takana Rse = Rsi", () => {
    const i = fromType("seina", "b-tiili");
    expect(V("seina", i).Rse).toBe(0.13); expect(V("seina", { ...i, vent: false }).Rse).toBe(0.04);
  });
  it("vertailuarvot", () => {
    expect(reference("seina", fromType("seina", "hirsi")).U).toBe(0.4); expect(reference("seina", fromType("seina", "clt")).U).toBe(0.17);
    expect(reference("alapohja", fromType("alapohja", "m-eps")).U).toBe(0.16); expect(reference("alapohja", fromType("alapohja", "u-puu")).U).toBe(0.09);
  });
  it("jokainen valmis rakennetyyppi on kelvollinen ja täyttää vertailuarvon", () => {
    for (const p of Object.keys(TYPES) as Part[]) for (const t of TYPES[p]) {
      const i = fromType(p, t.id), r = uvalue(p, i);
      expect(r.errors, t.id).toEqual([]); expect(r.warnings, t.id).toEqual([]);
      expect.soft(r.values!.ok, `${p} ${t.id} U = ${r.values!.U.toFixed(4)} tarve ${r.values!.need}`).toBe(true);
    }
  });
  it("λ-suhde yli 5 antaa varoituksen", () => {
    const i = fromType("seina", "p-yksi"), w = (l: number, lw?: number) => uvalue("seina", { ...i, layers: i.layers.map((x) => (x.frame ? { ...x, l, lw } : x)) });
    expect(w(0.033, 0.12).values!.rough).toBe(false);
    expect(w(0.024, 0.12).warnings).toEqual([]); // suhde tasan 5
    const pir = w(0.022, 0.13);
    expect(pir.values!.rough).toBe(true); expect(pir.warnings[0]).toContain("5,9");
  });
  it("puun λ vaikuttaa: käyttäjän esimerkki 50/600, villa 148 mm, λ 0,12 ja 0,033", () => {
    const seina = (lw?: number) => V("seina", { ...fromType("seina", "p-yksi"), vent: false, gap: "0", layers: [{ ...layer("tb", 160), l: 1.7 }, { ...layer("villa", 148, [50, 600]), l: 0.033, lw }, { ...layer("kipsi", 9), l: 0.22 }] });
    expect(seina(0.12).rows[1].R).toBeCloseTo(3.677, 3); expect(1 / seina(0.12).lower).toBeCloseTo(0.251, 3);
    expect(seina(0.12).U).toBeCloseTo(0.2483, 4);
    expect(seina(undefined).U).toBeCloseTo(seina(0.13).U, 12); // vanha tallennus ilman puun λ-arvoa
  });
  it("numerointi kuvan järjestyksessä", () => {
    expect([0, 1, 2].map(displayOrder("seina", 3, 2).num)).toEqual([5, 4, 3]); expect([0, 1].map(displayOrder("alapohja", 2, 1).num)).toEqual([1, 2]);
  });
  it("eristepaksuus on pienin riittävä", () => {
    const i = { ...fromType("seina", "sw-eps"), target: 0.15 }, d = V("seina", i).need!;
    const U = (x: number) => round2(V("seina", { ...i, layers: i.layers.map((l, k) => (k === 1 ? { ...l, d: x } : l)) }).U);
    expect(U(d)).toBeLessThanOrEqual(0.15); expect(U(d - 10)).toBeGreaterThan(0.15);
  });
  it("vialliset lähtötiedot hylätään", () => {
    const i = fromType("seina", "p-villa");
    expect(validateU({ ...i, layers: [] }).length).toBe(1);
    expect(validateU({ ...i, layers: [{ ...i.layers[0], d: NaN }] })[0]).toContain("Kerros 1");
    expect(validateU({ ...i, layers: [layer("villa", 100, [580, 600])] }).length).toBeGreaterThan(0);
  });
});
