import { describe, expect, it } from "vitest";
import { E_STEEL, G_STEEL, strength } from "./materials";
import { findProfile, hollowProfiles, I_PROFILES, makeCHS, makeRHS, type Profile } from "./profiles";
import { classify, effectiveArea, mRdY, patchRd, vBwRd, vPlRd } from "./section";
import { chi, chiLT, ltbFactor, mbRd } from "./stability";

const I = (n: string) => I_PROFILES.find((p) => p.name === n)!;
const near = (a: number, b: number, rel: number) => expect(Math.abs(a / b - 1), `${a} vs ${b}`).toBeLessThan(rel);

describe("profiilit", () => {
  // Valmistajien taulukkoarvot: A mm², Iy 1e6, Wpl,y 1e3, Iz 1e6, Wpl,z 1e3, It 1e3, Iw 1e9
  const T: [string, ...number[]][] = [
    ["IPE 100", 1032.0, 1.71, 39.41, 0.159, 9.15, 12, 0.35],
    ["IPE 200", 2848, 19.43, 220.6, 1.424, 44.61, 69.8, 12.99],
    ["IPE 300", 5381, 83.56, 628.4, 6.038, 125.2, 201.2, 125.9],
    ["IPE 400", 8446, 231.3, 1307, 13.18, 229, 510.8, 490],
    ["IPE 600", 15600, 920.8, 3512, 33.87, 485.6, 1654, 2846],
    ["HEA 100", 2124, 3.492, 83.01, 1.338, 41.14, 52.4, 2.58],
    ["HEA 200", 5383, 36.92, 429.5, 13.36, 203.8, 209.8, 108],
    ["HEA 300", 11250, 182.6, 1383, 63.1, 641.2, 851.7, 1200],
    ["HEA 500", 19750, 869.7, 3949, 103.7, 1059, 3093, 5643],
    ["HEA 1000", 34680, 5538, 12820, 140, 1470, 8224, 32070],
    ["HEB 160", 5425, 24.92, 354, 8.892, 170, 312.4, 47.94],
    ["HEB 260", 11840, 149.2, 1283, 51.35, 602.2, 1238, 753.7],
    ["HEB 400", 19780, 576.8, 3232, 108.2, 1104, 3557, 3817],
    ["HEB 900", 37130, 4941, 12580, 158.2, 1658, 11370, 29460],
    ["HEM 100", 5324, 11.43, 235.8, 3.992, 116.3, 682.1, 9.93],
    ["HEM 300", 30310, 592, 4078, 194, 1913, 14080, 4386],
    ["HEM 600", 36370, 2374, 8772, 189.8, 1930, 15640, 15910],
  ];
  it.each(T)("%s vastaa taulukkoa", (n, A, Iy, Wy, Iz, Wz, It, Iw) => {
    const p = I(n);
    near(p.A, A, 0.003); near(p.Iy, Iy * 1e6, 0.004); near(p.Wply, Wy * 1e3, 0.004);
    near(p.Iz, Iz * 1e6, 0.004); near(p.Wplz, Wz * 1e3, 0.004); near(p.It, It * 1e3, 0.02); near(p.Iw, Iw * 1e9, 0.01);
  });
  it("leikkausala Avz", () => { near(I("HEA 200").Avz, 1808, 0.003); near(I("IPE 300").Avz, 2568, 0.003); });
  it("putket", () => {
    const s = makeRHS(100, 100, 5);
    near(s.A, 1836, 0.002); near(s.Iy, 271e4, 0.003); near(s.Wply, 64.6e3, 0.003); near(s.It, 439e4, 0.01);
    const r = makeRHS(200, 100, 6);
    near(r.A, 3363, 0.002); near(r.Iy, 1703e4, 0.003); near(r.Iz, 577e4, 0.003);
    const hot = makeRHS(100, 100, 5, "hot"); near(hot.A, 1873, 0.002); near(hot.Iy, 279e4, 0.003);
    const c = makeCHS(114.3, 5); near(c.A, 1717, 0.002); near(c.Iy, 257e4, 0.003); near(c.Wply, 59.8e3, 0.003);
  });
  it("nimet ovat yksilöllisiä ja löytyvät", () => {
    for (const s of ["SHS", "RHS", "CHS"] as const) { const n = hollowProfiles(s).map((p) => p.name); expect(new Set(n).size).toBe(n.length); }
    expect(findProfile("CHS", "114,3x5")!.h).toBe(114.3);
  });
});

describe("lujuus ja luokitus", () => {
  it("fy paksuuden mukaan", () => { expect(strength("S355", 40).fy).toBe(355); expect(strength("S355", 41).fy).toBe(335); });
  it("taulukkoluokat S355", () => {
    expect(classify(I("IPE 300"), 355, { My: 1 }).cls).toBe(1);
    expect(classify(I("IPE 300"), 355, { N: 1 }).cls).toBe(4);
    expect(classify(I("HEA 300"), 355, { My: 1 }).cls).toBe(3);
    expect(classify(I("HEB 300"), 355, { N: 1 }).cls).toBe(1);
    expect(classify(I("HEA 300"), 235, { My: 1 }).cls).toBe(1);
  });
  it("puristus nostaa uuman luokkaa kohti pelkän puristuksen arvoa", () => {
    const p = I("IPE 400"), c = [0, 3e5, 8e5, 3e6].map((N) => classify(p, 355, { N, My: 1 }).parts[1].limits[0]);
    for (let k = 1; k < 4; k++) expect(c[k]).toBeLessThan(c[k - 1]);
    near(c[3], classify(p, 355, { N: 1 }).parts[1].limits[0], 0.001);
  });
  it("putken seinämät: My puristaa laipan, Mz uuman", () => {
    const p = makeRHS(200, 100, 4);
    expect(classify(p, 355, { My: 1 }).cls).toBe(1);
    expect(classify(p, 355, { Mz: 1 }).cls).toBe(4);
    expect(classify(makeCHS(457, 8), 355, { My: 1 }).cls).toBe(3);
  });
  it("tehollinen ala pienenee vain luokassa 4", () => {
    expect(effectiveArea(I("HEB 200"), 355)).toBe(I("HEB 200").A);
    const a = effectiveArea(I("IPE 500"), 355)!; expect(a).toBeLessThan(I("IPE 500").A); expect(a).toBeGreaterThan(0.85 * I("IPE 500").A);
  });
});

describe("kestävyydet", () => {
  it("HEA 200 S355: leikkaus ja taivutus", () => {
    const p = I("HEA 200");
    near(vPlRd(p, 355, "z"), 370.6e3, 0.003);
    near(mRdY(p, 355, 2)!, 152.5e6, 0.003);
    expect(mRdY(p, 355, 2, 0.4 * 370e3)).toBe(mRdY(p, 355, 2));
    expect(mRdY(p, 355, 2, 0.9 * 370e3)!).toBeLessThan(mRdY(p, 355, 2)!);
  });
  it("leikkauslommahdus tulee mukaan vasta hoikalla uumalla", () => {
    expect(vBwRd(I("IPE 600"), 355)).toBeNull();
    expect(vBwRd(I("HEA 1000"), 460)).toBeGreaterThan(0);
  });
  it("pistekuorma: tuki palkin päässä kestää vähemmän kuin kuorma kentässä, ja tukipinta auttaa", () => {
    const p = I("IPE 300");
    expect(patchRd(p, 355, 100, true)!).toBeLessThan(patchRd(p, 355, 100, false)!);
    expect(patchRd(p, 355, 50, true)!).toBeLessThan(patchRd(p, 355, 100, true)!);
  });
});

describe("stabiilius", () => {
  it("χ taulukkoarvot, λ = 1", () => { near(chi(1, "a"), 0.6656, 0.001); near(chi(1, "b"), 0.597, 0.001); near(chi(1, "c"), 0.5399, 0.001); near(chi(1, "d"), 0.4671, 0.001); });
  it("χLT ei ylitä arvoja 1 ja 1/λ²", () => { for (let l = 0.1; l < 3; l += 0.1) { const c = chiLT(I("IPE 300"), l); expect(c).toBeLessThanOrEqual(Math.min(1, 1 / l ** 2) + 1e-12); } });

  const p = I("IPE 300"), L = 6000;
  const base = (q: Profile, l: number, kw = 1) => (Math.PI / l) * Math.sqrt(E_STEEL * q.Iz * (G_STEEL * q.It + (kw * E_STEEL * q.Iw * Math.PI ** 2) / l ** 2));
  it("vakiomomentti = tarkka ratkaisu", () => near(ltbFactor(p, { M: () => 1e6, L }) * 1e6, base(p, L), 1e-4));
  it("C1: tasainen kuorma 1,13, pistekuorma 1,35, kolmiomomentti 1,77–1,88", () => {
    const c1 = (M: (s: number) => number) => (ltbFactor(p, { M: (s) => 1e6 * M(s / L), L }) * 1e6) / base(p, L);
    near(c1((s) => 4 * s * (1 - s)), 1.13, 0.01);
    near(c1((s) => 1 - Math.abs(2 * s - 1)), 1.355, 0.015);
    const t = c1((s) => s); expect(t).toBeGreaterThan(1.75); expect(t).toBeLessThan(1.89);
  });
  it("kuorma ylälaipalla: C2 ≈ 0,45 (tasainen kuorma)", () => {
    const zg = 150, q = (8e6) / L ** 2, M = (s: number) => (q * s * (L - s)) / 2;
    const got = ltbFactor(p, { M, L, q: [{ q, zg }] }) * 1e6;
    const Ncr = (Math.PI ** 2 * E_STEEL * p.Iz) / L ** 2, c = 0.45 * zg;
    near(got, 1.13 * Ncr * (Math.sqrt(p.Iw / p.Iz + (G_STEEL * p.It) / Ncr + c * c) - c), 0.015);
    expect(ltbFactor(p, { M, L, q: [{ q, zg: -zg }] }) * 1e6).toBeGreaterThan(got);
  });
  it("uloke ilman käyristymisjäykkyyttä: PL² = 4,013 ja qL³ = 12,85 kertaa √(EIz·GIt)", () => {
    const thin = { ...p, Iw: 0 }, k = Math.sqrt(E_STEEL * p.Iz * G_STEEL * p.It), ends = "cantilever" as const;
    near(ltbFactor(thin, { M: (s) => 1e3 * (L - s), L, ends }) * 1e3 * L * L, 4.013 * k, 0.01);
    near(ltbFactor(thin, { M: (s) => 0.5 * (L - s) ** 2, L, ends }) * L ** 3, 12.85 * k, 0.01);
  });
  it("kiepahduskestävyys on enintään taivutuskestävyys", () => {
    const r = mbRd(p, p.Wply, 355, base(p, L)); expect(r.chi).toBeLessThan(0.6); near(r.MbRd, r.chi * p.Wply * 355, 1e-9);
    expect(mbRd(makeRHS(100, 100, 5), 1e5, 355, 1).chi).toBe(1);
  });
});
