import { describe, expect, it } from "vitest";
import { chiFi, kET, kyT, unprotectedTemp } from "../teras/fire";
import { DEFAULT_INPUT, designSteelBeam, suggest, type SteelBeamInput } from "./design";

const beam = (p: Partial<SteelBeamInput>): SteelBeamInput => ({ ...DEFAULT_INPUT, ...p });
const run = (p: Partial<SteelBeamInput>) => { const r = designSteelBeam(beam(p)); expect(r.errors).toEqual([]); return r; };
const util = (p: Partial<SteelBeamInput>, id: string) => run(p).checks.find((c) => c.id === id)?.util ?? null;
const near = (a: number, b: number, rel: number) => expect(Math.abs(a / b - 1), `${a} vs ${b}`).toBeLessThan(rel);
const G = (q: number, P = 0, a = 0) => ({ name: "g", type: "G" as const, q, P, a });
const A = (q: number, P = 0, a = 0) => ({ name: "a", type: "A" as const, q, P, a });

describe("käsinlasku: IPE 300 S355, L = 6 m, g = 5 + omapaino, q = 10 kN/m", () => {
  const p = { profile: "IPE 300", restraint: "full" as const, loads: [G(5), A(10)] };
  const g = 5 + 0.4144, qd = 1.15 * g + 15;
  it("taivutus, leikkaus", () => {
    near(util(p, "m")!, (qd * 36) / 8 / (628.4e3 * 355e-6), 0.004);
    near(util(p, "v")!, (qd * 3) / ((2568 * 355) / Math.sqrt(3) / 1e3), 0.004);
  });
  it("taipuma 5qL⁴/384EI", () => near(run(p).values!.w, (5 * (g + 10) * 6000 ** 4) / (384 * 210000 * 8356e4), 0.004));
  it("ominaistaajuus π/2·√(EI/mL⁴)", () => near(run(p).values!.f1, (Math.PI / 2) * Math.sqrt((210000 * 8356e4 * 1e-6) / (((g + 3) * 1000) / 9.81) / 6 ** 4), 0.01));
  it("kiepahdus: Mcr kaavasta C1 = 1,13, C2 = 0,45", () => {
    const l = run({ ...p, restraint: "none", level: "top" }).values!.ltb!;
    const Ncr = (Math.PI ** 2 * 210000 * 603.8e4) / 6000 ** 2, c = 0.45 * 150;
    near(l.Mcr, 1.13 * Ncr * (Math.sqrt(125.9e9 / 603.8e4 + (81000 * 20.12e4) / Ncr + c * c) - c), 0.03);
    const lam = Math.sqrt((628.4e3 * 355) / l.Mcr), f = 0.5 * (1 + 0.34 * (lam - 0.4) + 0.75 * lam ** 2);
    near(l.chi, Math.min(1 / lam ** 2, 1 / (f + Math.sqrt(f * f - 0.75 * lam * lam))), 0.005);
  });
});

describe("kiepahdustuenta", () => {
  const p = { profile: "IPE 300", loads: [G(5), A(10)] };
  const u = (x: Partial<SteelBeamInput>) => util({ ...p, ...x }, "ltb");
  it("tiheämpi tuenta ja matalampi kuorma auttavat", () => {
    expect(u({ restraint: "points", nSeg: 2 })!).toBeLessThan(u({ restraint: "none" })!);
    expect(u({ restraint: "points", nSeg: 4 })!).toBeLessThan(u({ restraint: "points", nSeg: 2 })!);
    expect(u({ level: "mid" })!).toBeLessThan(u({ level: "top" })!);
    expect(u({ level: "bottom" })!).toBeLessThan(u({ level: "mid" })!);
  });
  it("tuettu yläpinta: vapaasti tuettu ei kiepahda, jatkuva tukimomentti ja nosto tarkistetaan", () => {
    expect(u({ restraint: "top" })).toBeNull();
    expect(u({ restraint: "top", system: "fixed" })).toBeGreaterThan(0);
    expect(u({ restraint: "top", loads: [G(1), { ...A(-10), type: "W" }] })).toBeGreaterThan(0);
  });
  it("uloke lasketaan vapaalla päällä", () => {
    const l = run({ ...p, system: "cantilever", L: 2000, loads: [G(0, 10, 2000)] }).values!.ltb!;
    expect(l.MEd / 1e6).toBeCloseTo(1.35 * (20 + (0.4144 * 4) / 2), 1); expect(l.chi).toBeLessThan(1);
  });
  it("neliöputki ei kiepahda", () => expect(run({ series: "SHS", profile: "200x200x8" }).values!.ltb).toBeNull());
});

describe("paikalliset kestävyydet ja muut", () => {
  it("jäykiste poistaa uumatarkistukset, pistekuorma lisää sellaisen", () => {
    const l = [G(0, 100, 3000)];
    expect(util({ loads: l }, "fp")).toBeGreaterThan(0); expect(util({ loads: l }, "fs")).toBeGreaterThan(0);
    expect(run({ loads: l, stiffened: true }).checks.map((c) => c.id)).not.toContain("fp");
  });
  it("suuri leikkaus tuo yhteisvaikutuksen", () => expect(util({ profile: "IPE 200", L: 1000, system: "fixed", restraint: "full", loads: [G(0, 300, 500)] }, "mv")).toBeGreaterThan(0));
  it("luokka 4 hylätään selityksellä", () => expect(designSteelBeam(beam({ series: "SHS", profile: "300x300x8", steel: "S460" })).errors[0]).toMatch(/luokkaan 4/));
  it("esikorotus vähentää kokonaistaipumaa", () => { near(util({ camber: 5 }, "w")! * 15 + 5, run({}).values!.w, 1e-6); expect(util({ camber: 5 }, "wq")).toBeGreaterThan(0); });
  it("seuraamusluokka CC3 kasvattaa kuormia", () => expect(util({ KFI: 1.1 }, "m")! / util({}, "m")!).toBeCloseTo(1.1, 2));
  it("ehdotus on kevein riittävä", () => {
    const s = suggest(beam({}))!; expect(designSteelBeam(s).ok).toBe(true);
    const list = ["IPE 80", "IPE 100", "IPE 120", "IPE 140", "IPE 160", "IPE 180", "IPE 200", "IPE 220", "IPE 240", "IPE 270", "IPE 300", "IPE 330", "IPE 360", "IPE 400"];
    expect(designSteelBeam({ ...s, profile: list[list.indexOf(s.profile) - 1] }).ok).toBe(false);
  });
  it("virheelliset lähtötiedot", () => { expect(designSteelBeam(beam({ L: NaN })).errors.length).toBe(1); expect(designSteelBeam(beam({ profile: "IPE 1" })).errors.length).toBe(1); });
});

describe("palo", () => {
  it("pienennyskertoimet", () => { expect(kyT(550)).toBeCloseTo(0.625); expect(kET(550)).toBeCloseTo(0.455); expect(kyT(20)).toBe(1); expect(kyT(1200)).toBe(0); });
  it("suojaamaton teräs lämpenee: Am/V kasvattaa lämpötilaa, raja kaasun lämpötila", () => {
    const t = [50, 100, 200, 400].map((a) => unprotectedTemp(a, 1, 30));
    for (let k = 1; k < 4; k++) expect(t[k]).toBeGreaterThan(t[k - 1]);
    expect(t[3]).toBeLessThan(842);
    // kvasistaattinen viive: kaasu 842 °C lämpenee n. 5 °C/min, h ≈ 240 W/m²K, c ≈ 800 J/kgK → viive n. 11 °C
    expect(842 - t[2]).toBeGreaterThan(8); expect(842 - t[2]).toBeLessThan(18);
  });
  it("kriittinen lämpötila vastaa kaavaa (4.22), kun kiepahdus on estetty", () => {
    const r = run({ restraint: "full", fire: "R 60" }), mu = Math.max(r.effects!.MfiMax / r.values!.MRd);
    near(r.values!.thetaCr!, 39.19 * Math.log(1 / (0.9674 * mu ** 3.833) - 1) + 482, 0.02);
    expect(run({ restraint: "none", fire: "R 60" }).values!.thetaCr!).toBeLessThan(r.values!.thetaCr!);
  });
  it("suojaamaton R 60 ei riitä, suojattu antaa mitoitustiedon", () => {
    expect(run({ fire: "R 60", protectedFire: false }).ok).toBe(false);
    expect(run({ fire: "R 60" }).warnings.join()).toMatch(/kriittinen lämpötila/);
    expect(chiFi(0.5, 355, 500)).toBeLessThan(chiFi(0.5, 355, 20));
  });
});
