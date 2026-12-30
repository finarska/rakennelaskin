import { describe, expect, it } from "vitest";
import { EARTH_DEFAULT, K0, Kah, earth, type EarthInput } from "./earth";
import { SNOW_DEFAULT, exposureCoef, mu1, mu2, muwLimit, snow, type SnowInput } from "./snow";
import { WIND_DEFAULT, cpeA, gust, roofCpe, strips, wallCpe, wind, type WindInput } from "./wind";

const W = (p: Partial<WindInput>) => wind({ ...WIND_DEFAULT, ...p }).values!;
const S = (p: Partial<SnowInput>) => snow({ ...SNOW_DEFAULT, ...p }).values!;
const E = (p: Partial<EarthInput>) => earth({ ...EARTH_DEFAULT, ...p }).values!;
const soil = { name: "", t: 3, g: 19, gsat: 21, phi: 36, c: 0 };

describe("tuuli", () => {
  it("puuskanopeuspaine käsin laskettuna, z = 10 m, vb = 21 m/s", () => {
    // II: cr = 0,19·ln200 = 1,0067; Iv = 1/ln200 = 0,1887; qp = (1 + 1,3212)·0,625·21,14² = 648 N/m²
    expect(gust(10, "II").qp).toBeCloseTo(0.648, 3);
    // 0: kr = 0,18 (FI); cr = 0,18·ln(3333) = 1,460; Iv = 0,1233
    expect(gust(10, "0").cr).toBeCloseTo(1.46, 3);
    expect(gust(10, "0").qp).toBeCloseTo(1.094, 2);
    // III: kr = 0,19·6^0,07 = 0,2154; ln(33,33) = 3,5066
    expect(gust(10, "III").qp).toBeCloseTo((1 + 7 / 3.5066) * 0.000625 * (0.21539 * 3.5066 * 21) ** 2, 3);
    expect(gust(1, "IV").qp).toBe(gust(10, "IV").qp); // zmin
  });
  it("painekertoimet taulukosta 7.1 ja kuvasta 7.2", () => {
    expect(wallCpe("E", 1)[0]).toBeCloseTo(-0.5); expect(wallCpe("E", 9)[0]).toBeCloseTo(-0.7); expect(wallCpe("D", 0.625)[0]).toBeCloseTo(0.75);
    expect(cpeA(-1.2, -1.4, 1)).toBeCloseTo(-1.4); expect(cpeA(-1.2, -1.4, Math.sqrt(10))).toBeCloseTo(-1.3); expect(cpeA(-1.2, -1.4, 50)).toBeCloseTo(-1.2);
    expect(roofCpe("F", 0)).toEqual([-1.8, -2.5]); expect(roofCpe("G", 0.075)[0]).toBeCloseTo(-0.85);
  });
  it("korkeusvyöhykkeet kuvan 7.4 mukaan", () => {
    expect(strips(8, 10)).toEqual([[0, 8]]); expect(strips(15, 10)).toEqual([[0, 10], [10, 15]]);
    expect(strips(35, 10)).toEqual([[0, 10], [10, 17.5], [17.5, 25], [25, 35]]);
  });
  it("vyöhykejaon rajat h = b ja h = 2b, paine vyöhykkeen yläreunasta", () => {
    expect(strips(10, 10)).toEqual([[0, 10]]); expect(strips(20, 10)).toEqual([[0, 10], [10, 20]]); expect(strips(21, 10)).toHaveLength(3);
    const [x, y] = W({ x: 30, y: 10, h: 18 }).dirs, q = (z: number) => gust(z, "II").qp;
    expect(x.strips.map((s) => s.qp)).toEqual([q(18)]); expect(y.strips.map((s) => s.qp)).toEqual([q(10), q(18)]);
    // Sivu- ja suojanpuoleisilla seinillä samat vyöhykkeet (FI)
    for (const id of ["A", "D", "E"]) expect(y.rows.filter((r) => r.id === id).map((r) => r.ze)).toEqual([10, 18]);
  });
  it("vyöhykkeiden leveydet: 20 × 12 × 8 m", () => {
    const [x, y] = W({}).dirs, w = (d: typeof x) => Object.fromEntries(d.zones.map((z) => [z.id, z.width]));
    expect(x.e).toBe(16); expect(w(x).A).toBeCloseTo(3.2); expect(w(x).B).toBeCloseTo(8.8); expect(w(x).C).toBeUndefined();
    expect(y.e).toBe(12); expect(w(y).A).toBeCloseTo(2.4); expect(w(y).B).toBeCloseTo(9.6); expect(w(y).C).toBeCloseTo(8);
  });
  it("nettopaine ja kokonaisvoima käsin laskettuna", () => {
    const v = W({}), q = gust(8, "II").qp, d = v.dirs[0];
    expect(d.rows.find((r) => r.id === "A")!.suct).toBeCloseTo(-1.4 * q); // −1,2 − 0,2
    const cD = 0.7 + (0.1 * (8 / 12 - 0.25)) / 0.75, cE = 0.3 + (0.2 * (8 / 12 - 0.25)) / 0.75;
    expect(d.rows.find((r) => r.id === "D")!.press).toBeCloseTo((cD + 0.3) * q);
    expect(d.F).toBeCloseTo(0.85 * (cD + cE) * q * 160); expect(d.M).toBeCloseTo(d.F * 4);
  });
  it("korkea rakennus: alaosa pienemmällä paineella, ja cscd varoitus", () => {
    const r = wind({ ...WIND_DEFAULT, x: 10, y: 10, h: 45 });
    expect(r.values!.dirs[0].strips[0].qp).toBeCloseTo(gust(10, "II").qp); expect(r.warnings.some((w) => w.includes("cscd"))).toBe(true);
  });
  it("tasakaton vyöhykkeet täyttävät katon", () => {
    const area = W({}).dirs[1].roof.filter((r) => r.c < 0).reduce((s, r) => s + r.size.split(" × ").reduce((p, x) => p * Number(x.replace(",", ".")), 1), 0);
    expect(area).toBeCloseTo(240, 0);
  });
});

describe("lumi", () => {
  it("muotokertoimet taulukosta 5.2", () => {
    expect([0, 30, 45, 60, 80].map((a) => mu1(a))).toEqual([0.8, 0.8, 0.4, 0, 0].map((x) => expect.closeTo(x)));
    expect([0, 15, 30, 70].map(mu2)).toEqual([0.8, 1.2, 1.6, 1.6].map((x) => expect.closeTo(x))); expect(mu1(50, true)).toBe(0.8);
  });
  it("Ce ja suuren katon korotus (FI)", () => {
    expect(exposureCoef("tuulinen", 20, 40).Ce).toBe(0.8); expect(exposureCoef("suojainen", 20, 40).Ce).toBe(1.2);
    expect(exposureCoef("tuulinen", 75, 75).Ce).toBeCloseTo(1.1); expect(exposureCoef("normaali", 100, 300).Ce).toBeCloseTo(1.25);
  });
  it("μw:n yläraja alemman katon alasta (FI)", () => {
    expect([0.5, 1, 1.5, 2, 4, 6, 50].map(muwLimit)).toEqual([0.8, 0.8, 1.15, 1.5, 2, 2.5, 2.5].map((x) => expect.closeTo(x)));
  });
  it("korkeampi rakennus vieressä: Dlubalin esimerkki 001611", () => {
    // sk = 0,85, b1 = 10, b2 = 5, h = 3, α = 30°: ls = 6, μs = 0,67, μw = 2,50
    const v = S({ sk: 0.85, h: 3, b1: 10, b2: 5, L: 100, aUp: 30, bUp: 5 });
    expect(v.ls).toBe(6); expect(v.cases[1].pts[0].mu).toBeCloseTo(3.17, 2);
    expect(v.cases[1].pts[1].mu).toBeCloseTo(3.167 + (0.8 - 3.167) * (5 / 6), 2);
  });
  it("oletusesimerkki käsin: μw = min(20/6; 2·3/2,5; 2,5) = 2,4", () => {
    const v = S({});
    expect(v.max).toBeCloseTo(2.4 * 2.5); expect(v.cases[1].pts.map((p) => p.x)).toEqual([0, 6, 8]);
  });
  it("lumieste estää liukuvan lumen", () => {
    expect(S({ aUp: 30, guardUp: true }).cases[1].pts[0].mu).toBeCloseTo(2.4);
  });
  it("kaide: γh/sk rajoilla 0,8–2,0 ja ls vähintään 2 m", () => {
    const v = S({ shape: "este", h: 0.6, sk: 2 }); // 2·0,6/2 = 0,6 → 0,8
    expect(v.max).toBeCloseTo(1.6); expect(v.ls).toBe(2); expect(S({ shape: "este", h: 5 }).max).toBeCloseTo(5);
  });
  it("harjakatto ja sisätaite", () => {
    expect(S({ shape: "harja", a1: 45, a2: 20 }).cases[1].pts.map((p) => p.mu)).toEqual([0.2, 0.2, 0.8, 0.8].map((x) => expect.closeTo(x)));
    expect(S({ shape: "saha", a1: 30, a2: 30 }).cases[1].pts[3].mu).toBeCloseTo(1.6);
  });
});

describe("maanpaine", () => {
  it("kertoimet", () => {
    expect(K0(30)).toBeCloseTo(0.5); expect(K0(30, 30)).toBeCloseTo(0.75);
    expect(Kah(30)).toBeCloseTo(1 / 3); expect(Kah(30, 20)).toBeCloseTo(0.2973 * Math.cos((20 * Math.PI) / 180), 3); 
    // Coulomb arvolla δ = β on Rankinen kalteva täyttö: Ka = 0,373 luiskan suuntaan; δ = 0 käsin: 0,75/1,366²
    expect(Kah(30, 15, 15)).toBeCloseTo(0.3729 * Math.cos((15 * Math.PI) / 180), 3); expect(Kah(30, 0, 15)).toBeCloseTo(0.4019, 3);
  });
  it("lepopaine ja pintakuorma, H = 3 m", () => {
    const v = E({}), K = K0(36);
    expect(v.soil.E).toBeCloseTo((K * 19 * 9) / 2); expect(v.soil.M).toBeCloseTo((K * 19 * 27) / 6);
    expect(v.surcharge.E).toBeCloseTo(K * 15); expect(v.surcharge.M).toBeCloseTo(K * 22.5);
    expect(v.design[0].E).toBeCloseTo(1.35 * v.soil.E); expect(v.design[1].E).toBeCloseTo(1.15 * v.soil.E + 1.5 * v.surcharge.E);
  });
  it("pohjavesi 2 m syvyydessä", () => {
    const v = E({ water: true, q: 0 }), K = K0(36), last = v.levels.at(-1)!;
    expect(last.sv).toBeCloseTo(38 + 11); expect(last.u).toBeCloseTo(10); expect(v.water.E).toBeCloseTo(5); expect(v.water.M).toBeCloseTo(5 / 3);
    expect(v.soil.E).toBeCloseTo(K * (38 + (38 + 49) / 2));
  });
  it("kaksi kerrosta: jännitys jatkuu ja kerroin vaihtuu rajalla", () => {
    const v = E({ q: 0, soils: [{ ...soil, t: 1, g: 18, phi: 30 }, soil] });
    expect(v.levels.map((l) => l.e)).toEqual([0, 9, 18 * K0(36), 56 * K0(36)].map((x) => expect.closeTo(x)));
  });
  it("viimeinen kerros jatkuu alareunaan, ja sama maa kahtena kerroksena ei muuta tulosta", () => {
    const one = E({}).total;
    expect(E({ soils: [{ ...soil, t: 1 }] }).total.M).toBeCloseTo(one.M); expect(E({ soils: [{ ...soil, t: 1.3 }, soil] }).total.M).toBeCloseTo(one.M);
  });
  it("koheesio: vetovyöhyke jää pois", () => {
    // K = 1/3, c = 5: nolla syvyydellä 2c/(γ√K); E = K·γ·(H − z0)²/2
    const v = E({ state: "aktiivi", q: 0, soils: [{ ...soil, phi: 30, c: 5 }] }), z0 = 10 / (19 * Math.sqrt(1 / 3));
    expect(v.soil.E).toBeCloseTo(((19 / 3) * (3 - z0) ** 2) / 2); expect(v.soil.M).toBeCloseTo(((19 / 3) * (3 - z0) ** 3) / 6);
  });
  it("tiivistyspaine on alaraja", () => {
    const v = E({ q: 0, comp: 10 }), K = K0(36), z = 10 / (K * 19);
    expect(v.soil.E).toBeCloseTo((K * 19 * 9) / 2 + (10 * z) / 2); expect(v.levels[0].e).toBe(10);
  });
  it("tiivistyspaineen taite näkyy painekuviossa", () => {
    expect(E({ q: 0, comp: 10 }).levels.map((l) => l.z)).toEqual([0, 10 / (K0(36) * 19), 3].map((x) => expect.closeTo(x)));
  });
  it("tasaava paine 1 m korkeudelta", () => {
    const v = E({ q: 0, bal: true }), K = K0(36), one = K * 9.5; // K·19·1²/2, momenttivarsi 1/3 m
    expect(v.bal!.off.E).toBeCloseTo(one); expect(v.bal!.off.M).toBeCloseTo(one / 3);
    expect(v.total.E).toBeCloseTo(K * 9.5 * 9 - one); expect(v.design[0].E).toBeCloseTo(1.35 * K * 85.5 - 0.9 * one); expect(v.alone[0].E).toBeCloseTo(1.35 * K * 85.5);
    expect(v.net.map((n) => [n.z, n.main - n.bal])).toEqual([[0, 0], [2, K * 38], [3, K * 38]].map(([a, b]) => [a, expect.closeTo(b)]));
  });
  it("sama maa ja vesi molemmin puolin kumoavat toisensa", () => {
    const v = E({ q: 0, water: true, zw: 1, bal: true, H2: 3, hw2: 2 });
    expect(v.total.E).toBeCloseTo(0); expect(v.total.M).toBeCloseTo(0); v.net.forEach((n) => expect(n.main).toBeCloseTo(n.bal));
  });
  it("toisella puolella vesi maanpinnan yläpuolella", () => {
    const v = E({ bal: true, H2: 1, hw2: 2 }), b = v.bal!; // vesi 10·2²/2, maa K·11·1²/2
    expect(b.water.E).toBeCloseTo(20); expect(b.soil.E).toBeCloseTo((K0(36) * 11) / 2);
    expect(earth({ ...EARTH_DEFAULT, bal: true, H2: 4 }).values).toBeNull();
  });
  it("nettopaineen pinta-ala vastaa nettoresultanttia, kerrokset ja vesi mukana", () => {
    const v = E({ soils: [{ ...soil, t: 1.2, phi: 30 }, soil], water: true, zw: 2, comp: 6, bal: true, H2: 1.4, hw2: 0.5, state2: "aktiivi" });
    const A = v.net.slice(1).reduce((s, n, k) => s + ((n.main - n.bal + v.net[k].main - v.net[k].bal) / 2) * (n.z - v.net[k].z), 0);
    expect(A).toBeCloseTo(v.total.E, 3);
  });
  it("virheelliset syötteet", () => {
    expect(earth({ ...EARTH_DEFAULT, beta: 40 }).errors.length).toBe(1); expect(earth({ ...EARTH_DEFAULT, H: NaN }).values).toBeNull();
    expect(wind({ ...WIND_DEFAULT, h: NaN }).values).toBeNull(); expect(snow({ ...SNOW_DEFAULT, sk: 0 }).values).toBeNull();
  });
});
