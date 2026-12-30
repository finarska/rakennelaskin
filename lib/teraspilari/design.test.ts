import { describe, expect, it } from "vitest";
import { profilesOf, findProfile } from "../teras/profiles";
import { DEFAULT_INPUT, designSteelColumn, emptyLoad, sectionUtil, suggest, type SteelColumnInput } from "./design";
import { kET, kp02T, kyT, unprotectedTime } from "../teras/fire";

const A = (p = {}) => ({ Mt: 0, Mb: 0, H: 0, q: 0, ...p });
const col = (p: Partial<SteelColumnInput>): SteelColumnInput => ({ ...DEFAULT_INPUT, fire: "-", drift: 0, ...p });
const check = (i: SteelColumnInput, id: string) => designSteelColumn(i).checks.find((c) => c.id === id)!;

describe("teräspilari käsin laskettuna", () => {
  it("keskeisesti puristettu HEA 200, S355, 4,5 m", () => {
    // A = 5383, iz = 49,8 mm: λz = (4500/49,8)/76,4 = 1,183; käyrä c: χ = 0,442
    const r = designSteelColumn(col({ loads: [emptyLoad({ N: 400 })] })), v = r.values!;
    expect(v.lz).toBeCloseTo(1.183, 2);
    expect(v.chiZ).toBeCloseTo(0.442, 2);
    const N = 1.35 * (400 + 4.5 * v.sec.mass * 0.01);
    expect(check(col({ loads: [emptyLoad({ N: 400 })] }), "nz").util! / (N / (0.442 * 1911))).toBeCloseTo(1, 1);
  });
  it("puristus ja taivutus: (6.61) ja (6.62) käsin", () => {
    // HEB 200, S355, 4 m, molemmissa päissä nivel, M = 40 kNm yläpäässä, ψ = 0
    const r = designSteelColumn(col({ series: "HEB", profile: "HEB 200", l: 4000, loads: [emptyLoad({ N: 600, y: A({ Mt: 40 }) })] }));
    const p = r.governing!, s = findProfile("HEB", "HEB 200")!;
    const NRk = s.A * 0.355, N = 1.35 * (600 + (s.A * 78.5e-6) * 4), M = 54;
    expect(p.N).toBeCloseTo(N, 6);
    const chi = (l: number, a: number) => { const f = 0.5 * (1 + a * (l - 0.2) + l * l); return 1 / (f + Math.sqrt(f * f - l * l)); };
    const ly = 4000 / s.iy / 76.41, lz = 4000 / s.iz / 76.41;
    const ny = N / (chi(ly, 0.34) * NRk), nz = N / (chi(lz, 0.49) * NRk);
    const kyy = 0.6 * (1 + (ly - 0.2) * ny), kzy = 1 - (0.1 * Math.min(1, lz) * nz) / (0.6 - 0.25);
    const u = M / (p.xLT * s.Wply * 355e-6);
    expect(p.u61).toBeCloseTo(ny + kyy * u, 3);
    expect(p.u62).toBeCloseTo(nz + kzy * u, 3);
    expect(p.Cmy).toBeCloseTo(0.6);
  });
  it("mastopilari: pohjan momentti, alkuvinous ja toinen kertaluku", () => {
    const i = col({ series: "HEB", profile: "HEB 300", cantilever: true, l: 6000, betaY: 2, betaZ: 2, loads: [emptyLoad({ N: 300 }), emptyLoad({ type: "W", y: A({ H: 10, q: 2 }) })] });
    const v = designSteelColumn(i).values!;
    const s = v.sec, N = 1.15 * (300 + s.A * 78.5e-6 * 6), M = 1.5 * (10 * 6 + (2 * 36) / 2);
    const phi = (1 / 200) * (2 / Math.sqrt(6)), Ncr = (Math.PI ** 2 * 210 * s.Iy) / 12000 ** 2;
    expect(v.phi).toBeCloseTo(phi, 6);
    expect(v.base!.My).toBeCloseTo((M + N * phi * 6) / (1 - N / Ncr), 3);
  });
  it("siirtymä: uloke Hl³/3EI + ql⁴/8EI ja tuettu 5ql⁴/384EI", () => {
    const s = findProfile("HEB", "HEB 300")!, EI = 210000 * s.Iy;
    const m = designSteelColumn(col({ series: "HEB", profile: "HEB 300", cantilever: true, l: 6000, betaY: 2, betaZ: 2, loads: [emptyLoad({ type: "W", y: A({ H: 10, q: 2 }) })] })).values!.drift;
    expect(m / ((10e3 * 6000 ** 3) / (3 * EI) + (2 * 6000 ** 4) / (8 * EI))).toBeCloseTo(1, 2);
    const t = designSteelColumn(col({ series: "HEB", profile: "HEB 300", l: 6000, loads: [emptyLoad({ type: "W", y: A({ q: 2 }) })] })).values!.drift;
    expect(t / ((5 * 2 * 6000 ** 4) / (384 * EI))).toBeCloseTo(1, 2);
  });
});

describe("poikkileikkaus 6.2.9", () => {
  const sec = findProfile("HEB", "HEB 200")!, r = { sec, fy: 355, A: sec.A, plY: true, plZ: true };
  const Npl = sec.A * 355, My = sec.Wply * 355, Mz = sec.Wplz * 355;
  it("rajatapaukset", () => {
    expect(sectionUtil(r, Npl, 0, 0)).toBeCloseTo(1);
    expect(sectionUtil(r, 0, My, 0)).toBeCloseTo(1);
    expect(sectionUtil(r, 0, 0, Mz)).toBeCloseTo(1);
    const a = (sec.A - 2 * 200 * 15) / sec.A;
    expect(sectionUtil(r, 0.5 * Npl, (My * 0.5) / (1 - 0.5 * a), 0)).toBeCloseTo(1);
  });
  it("kimmoinen summaus luokassa 3", () => {
    expect(sectionUtil({ ...r, plY: false, plZ: false }, 0.2 * Npl, 0.3 * sec.Wely * 355, 0.1 * sec.Welz * 355)).toBeCloseTo(0.6);
  });
});

describe("ominaisuudet", () => {
  it("vino taivutus ja pyöreän putken resultantti", () => {
    const c = (q: object) => col({ series: "CHS", profile: "219,1x8", biaxial: true, loads: [emptyLoad({ N: 300, ...q })] });
    const one = designSteelColumn(c({ y: A({ Mt: 25, Mb: 25 }) })).governing!, two = designSteelColumn(c({ y: A({ Mt: 15, Mb: 15 }), z: A({ Mt: 20, Mb: 20 }) })).governing!;
    expect(two.My).toBeCloseTo(one.My, 6);
    expect(two.u61).toBeCloseTo(one.u61, 6);
  });
  it("lyhyempi heikomman suunnan tuentaväli kasvattaa kestävyyttä", () => {
    const u = (betaZ: number) => check(col({ betaZ }), "nz").util!;
    expect(u(0.5)).toBeLessThan(0.6 * u(1));
  });
  it("kiepahduksen estäminen ei huononna tulosta", () => {
    expect(designSteelColumn(col({ ltb: false })).maxUtil).toBeLessThanOrEqual(designSteelColumn(col({})).maxUtil);
  });
  it("luokka 4 puristuksessa käyttää tehollista alaa, pyöreää putkea ei mitoiteta", () => {
    const v = designSteelColumn(col({ series: "IPE", profile: "IPE 400" })).values!;
    expect(v.cls.c).toBe(4);
    expect(v.Aeff).toBeLessThan(v.sec.A);
    const r = designSteelColumn(col({ series: "CHS", profile: "508x8", steel: "S460" }));
    expect(r.ok).toBe(false);
    expect(r.checks[0].na).toBe(true);
  });
  it("ylikuormitettu ja virheellinen pilari", () => {
    expect(designSteelColumn(col({ loads: [emptyLoad({ N: 5000 })] })).ok).toBe(false);
    expect(designSteelColumn(col({ l: NaN })).errors.length).toBe(1);
    expect(designSteelColumn(col({ profile: "HEA 999" })).errors.length).toBe(1);
  });
  it("kaikki profiilit laskettavissa ilman epälukuja", () => {
    for (const s of ["IPE", "HEA", "HEB", "HEM", "SHS", "RHS", "CHS"] as const)
      for (const p of profilesOf(s)) {
        const r = designSteelColumn(col({ series: s, profile: p.name, fire: "R 30", loads: [emptyLoad({ N: 50, y: A({ Mt: 2 }) })] }));
        expect(r.errors, p.name).toEqual([]);
        expect(r.checks.every((c) => !/NaN/.test(c.value + c.limit) && !Number.isNaN(c.util)), p.name).toBe(true);
      }
  });
  it("ehdotus on sarjan kevyin kelpaava ja oletus kelpaa", () => {
    expect(designSteelColumn(DEFAULT_INPUT).ok).toBe(true);
    for (const s of ["HEA", "SHS"] as const) {
      const i = col({ series: s, profile: profilesOf(s)[0].name }), x = suggest(i)!;
      expect(designSteelColumn(x).ok).toBe(true);
      const m = findProfile(s, x.profile)!.mass;
      for (const p of profilesOf(s).filter((q) => q.mass < m)) expect(designSteelColumn({ ...i, profile: p.name }).ok).toBe(false);
    }
  });
});

describe("palo", () => {
  it("pienennyskertoimet, myös FI-arvo kp0,2 = 0,59 lämpötilassa 450 °C", () => {
    expect(kp02T(450)).toBeCloseTo(0.59);
    expect(kyT(550)).toBeCloseTo(0.625);
    expect(kET(550)).toBeCloseTo(0.455);
  });
  it("lyhyt, kiepahtamaton taivutettu sauva: θcr vastaa kaavaa (4.22)", () => {
    const s = findProfile("HEB", "HEB 200")!, M = 0.5 * s.Wply * 355e-6;
    const th = designSteelColumn(col({ series: "HEB", profile: "HEB 200", l: 1000, ltb: false, fire: "R 60", loads: [emptyLoad({ y: A({ Mt: M, Mb: M }) })] })).values!.thCr!;
    const ref = 39.19 * Math.log(1 / (0.9674 * 0.5 ** 3.833) - 1) + 482;
    expect(Math.abs(th - ref)).toBeLessThan(10);
  });
  it("lämpeneminen: suurempi poikkileikkauskerroin lämpenee nopeammin", () => {
    expect(unprotectedTime(550, 200, 1)).toBeLessThan(unprotectedTime(550, 100, 1));
    expect(unprotectedTime(550, 100, 1)).toBeGreaterThan(12);
    expect(unprotectedTime(550, 100, 1)).toBeLessThan(19);
  });
});
