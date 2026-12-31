import { CAST_PLATES, findPlate, plateName, tableFactors } from "./plates";
import { withPlate } from "./design";
import { describe, expect, it } from "vitest";
import { AS, anchorModes, bondResistance, cone, coneBasic, edgeResistance, plateForces, sideEdgeResistance, studValues, STUDS, BARS } from "./anchors";
import { DEFAULT_INPUT, actions, anchorGeometry, anchorsOf, deflection, design, selfWeight, slsDeflection, criticalMoment, tubeOf, weldDistance, weldLines, validate, wallBearing, weldStrength, type CantileverInput } from "./design";
import { profilesOf } from "../teras/profiles";
import { search } from "./search";

const inp = (p: Partial<CantileverInput>): CantileverInput => ({ ...DEFAULT_INPUT, ...p });
const row = { name: "", type: "G" as const, F: 0, H: 0 };
const util = (i: CantileverInput, id: string) => design(i).checks.find((c) => c.id === id)!.util!;
const D = DEFAULT_INPUT, geo = anchorGeometry(D);

const cast = (i: CantileverInput, id: string, turned = false) => withPlate(i, findPlate(id)!, turned);

describe("voimat pohjalevyn alla", () => {
  const p = { hb: 200, bb: 200, s1: 140, As: AS[12], Ec: 31000 };
  const check = (N: number, M: number) => {
    const r = plateForces(N, M, p), C = (r.sigma * r.x * p.bb) / 2;
    expect(r.Ttop + r.Tbot - C).toBeCloseTo(N, -1);
    expect(((r.Ttop - r.Tbot) * 140) / 2 + C * (100 - r.x / 3)).toBeCloseTo(M, -3);
    return r;
  };
  it("voimat ja momentti ovat tasapainossa, ja puristusvyöhyke vastaa halkeillutta poikkileikkausta", () => {
    const r = check(0, 1e6);
    // b·x²/2 = n·As·(d − x), d = 170 mm, kun alarivi on puristusvyöhykkeessä tai sen rajalla vedetön
    const n = 200000 / 31000, A = 2 * AS[12];
    expect((200 * r.x ** 2) / 2).toBeCloseTo(n * A * (170 - r.x) + n * A * Math.max(0, 30 - r.x), -2);
    expect(r.Tbot).toBeCloseTo(0, 0);
    check(5000, 1e6); check(-5000, 1e6);
  });
  it("pelkkä veto jakautuu tasan ja momentin suunta vaihtaa rivit", () => {
    const r = plateForces(8000, 0, p);
    expect(r.Ttop).toBeCloseTo(4000, 0); expect(r.Tbot).toBeCloseTo(4000, 0); expect(r.sigma).toBeCloseTo(0, 6);
    expect(plateForces(1000, -1e6, p).Tbot).toBeCloseTo(plateForces(1000, 1e6, p).Ttop, 3);
  });
  it("suuri veto: molemmat rivit vedettyinä, T = N/2 ± M/s1", () => {
    const r = plateForces(40000, 1e6, p);
    expect(r.Ttop).toBeCloseTo(20000 + 1e6 / 140, 0); expect(r.Tbot).toBeCloseTo(20000 - 1e6 / 140, 0);
  });
});

describe("ankkurit EN 1992-4, käsin laskettu", () => {
  it("betonikartio: 7,7·√25·70^1,5 ja ylärivi 85 mm reunasta", () => {
    const N0 = coneBasic(D, 25);
    expect(N0 / 1e3).toBeCloseTo(22.55, 2);
    const c = cone(N0, 105, { top: 5000, bot: 0 }, D, geo);
    expect(c.area).toBeCloseTo(((85 + 105) * (210 + 140)) / 210 ** 2, 6);
    expect(c.psiS).toBeCloseTo(0.7 + (0.3 * 85) / 105, 6);
    expect(c.psiEc).toBe(1);
    expect(c.R / 1e3).toBeCloseTo(32.06, 1);
  });
  it("epäkesko ryhmä: ψec = 1/(1 + 2eN/scr)", () => {
    const c = cone(1, 105, { top: 3000, bot: 1000 }, D, geo);
    expect(c.psiEc).toBeCloseTo(1 / (1 + (2 * 35) / 210), 6);
    expect(c.area).toBeCloseTo(((85 + 140 + 105) * 350) / 44100, 6);
  });
  it("reunan murtuminen alareunaa kohti, c1 = 125 mm", () => {
    const e = edgeResistance(125, D, geo);
    expect(e.V0 / 1e3).toBeCloseTo(18.7, 1);
    expect(e.area).toBeCloseTo(((375 + 140) * 180) / 70312.5, 6);
    expect(e.psiH).toBeCloseTo(Math.sqrt(187.5 / 180), 6);
    expect(edgeResistance(125, D, { ...geo, cSide: 100 }).R).toBeLessThan(e.R);
  });
  it("kemiallinen: yksittäistä vastaava ryhmä ilman reunoja ja pitkäaikaiskerroin", () => {
    const a = { ...D, anchor: "kem" as const }, far = { ...geo, cTop: 1e4, cBot: 1e4, s1: 5000, s2: 5000 };
    const r = bondResistance({ top: 1, bot: 0 }, 0, a, far);
    expect(r.psiG).toBeCloseTo(1, 6);
    expect(r.R).toBeCloseTo(2 * 7 * Math.PI * 12 * 70, 3);
    expect(bondResistance({ top: 1, bot: 0 }, 1, a, far).psiSus).toBeCloseTo(0.6, 6);
  });
  it("yhteisvaikutus: teräs 2, betoni 1,5", () => {
    const r = anchorModes({ Ttop: 10000, Tbot: 0 }, 8000, 0, D, geo);
    const s = r.tension.find((x) => x.id === "steelN")!, v = r.shear.find((x) => x.id === "steelV")!;
    expect(r.interSteel).toBeCloseTo((s.E / s.R) ** 2 + (v.E / v.R) ** 2, 9);
    expect(r.tension.find((x) => x.id === "pull")!.R).toBeCloseTo(8000, 6);
    expect(r.shear.find((x) => x.id === "edge")!.E).toBe(8000);
  });
});

describe("teräsosat, käsin laskettu", () => {
  it("hitsin lujuus", () => {
    expect(weldStrength("S355", 10)).toBeCloseTo(251.5, 1); expect(weldStrength("S235", 10)).toBeCloseTo(207.8, 1);
  });
  it("voimasuureet: kuorma putken päässä ja omapaino", () => {
    const i = inp({ loads: [{ ...row, F: 5, H: 2 }], d: 40 }), A = actions(i, [1.35], 0);
    expect(A.F).toBeCloseTo(6750, 6); expect(A.H).toBeCloseTo(2700, 6);
    expect(A.M).toBeCloseTo(6750 * 220, 3); expect(A.Mr).toBeCloseTo(6750 * 205, 3);
    const sw = selfWeight(i), tube = tubeOf(i)!.A * 245 * 78.5e-6, plate = 200 * 200 * 15 * 78.5e-6;
    expect(sw.V).toBeCloseTo(tube + plate, 6); expect(sw.M).toBeCloseTo(tube * 137.5 + plate * 7.5, 3);
  });
  it("hitsi: pelkkä taivutus ja leikkaus viivamallilla", () => {
    const c = design(inp({ loads: [{ ...row, F: 20 }] })), v = c.values!.A;
    const Fw = Math.hypot(v.Mr / (100 * 100 / 3 + 100 * 100), v.V / 200);
    expect(c.checks.find((x) => x.id === "weldBase")!.util).toBeCloseTo(Fw / (weldStrength("S355", 5) * 4), 6);
  });
  it("putken kyljet: λ = 3,46(h/t − 2)/(π√(E/fy)), jakautuminen katkeaa putken päähän", () => {
    const b = wallBearing(D);
    expect(b.lam).toBeCloseTo((3.46 * 18) / (Math.PI * Math.sqrt(210000 / 355)), 6);
    expect(b.len).toBeCloseTo(80 + 12.5, 6);
    expect(b.R).toBeCloseTo(b.chi * 355 * 2 * 5 * 92.5, 3);
    expect(wallBearing(inp({ d: 100 })).len).toBeCloseTo(80 + 25, 6);
  });
  it("suorakaideputki lappeellaan vaihtaa mitat", () => {
    const a = tubeOf(inp({ series: "RHS", tube: "100x60x4" }))!, b = tubeOf(inp({ series: "RHS", tube: "100x60x4", flat: true }))!;
    expect([a.h, a.b, b.h, b.b]).toEqual([100, 60, 60, 100]); expect(b.Iy).toBeCloseTo(a.Iz, 3);
  });
});

describe("taipuma", () => {
  const EI = 210000 * tubeOf(D)!.Iy;
  it("PL³/3EI päässä ja lineaarisuus", () => {
    expect(deflection(D, 10, false)).toBeCloseTo((10000 * 245 ** 3) / (3 * EI), 9);
    expect(deflection(inp({ d: 45 }), 10, false)).toBeCloseTo((10000 * 200 ** 3) / (3 * EI) + ((10000 * 200 ** 2) / (2 * EI)) * 45, 9);
  });
  it("ominaisyhdistelmä: määräävä täytenä, muut ψ0, nosto erikseen", () => {
    const L = [{ ...row, type: "A" as const, F: 10 }, { ...row, type: "S1" as const, F: 4 }];
    expect(slsDeflection(inp({ loads: L }))).toBeCloseTo(deflection(D, 10 + 0.7 * 4, true), 9);
    expect(slsDeflection(inp({ loads: [{ ...row, type: "W", F: -50 }] }))).toBeLessThan(0);
  });
});

describe("koko laskelma", () => {
  it("esimerkki kestää eikä anna virheitä", () => {
    const r = design(D);
    expect(r.errors).toEqual([]); expect(r.ok).toBe(true); expect(r.values!.A.F).toBeCloseTo(6750, 6);
    expect(r.checks.every((c) => c.util === null || Number.isFinite(c.util))).toBe(true);
  });
  it("käyttöasteet kasvavat kuorman ja ulokkeen mukana", () => {
    for (const id of ["tubeM", "tubeV", "wall", "weldBase", "cone", "pull", "edge", "basePlate", "defl"])
      expect(util(inp({ loads: [{ ...row, F: 8 }] }), id), id).toBeGreaterThan(util(inp({ loads: [{ ...row, F: 4 }] }), id));
    for (const id of ["tubeM", "cone", "pull", "defl"]) expect(util(inp({ L: 500 }), id), id).toBeGreaterThan(util(D, id));
  });
  it("nostava kuorma vetää alarivin ja mitoittaa yläreunan", () => {
    const L = [{ ...row, type: "W" as const, F: -8 }];
    expect(util(inp({ loads: L, cTop: 70 }), "edge")).toBeGreaterThan(util(inp({ loads: L, cTop: 300 }), "edge"));
    const p = design(inp({ loads: L })).values!.plate;
    expect(p.Tbot).toBeGreaterThan(p.Ttop);
  });
  it("kuorma, jota kiinnitys ei kestä, hylätään", () => {
    expect(design(inp({ loads: [{ ...row, F: 30 }] })).ok).toBe(false);
  });
  it("luokan 4 putki hylätään", () => {
    const r = design(inp({ tube: "100x100x3", tubeGrade: "S460", loads: [{ ...row, F: 1 }] }));
    expect(r.errors).toEqual([]); expect(r.values!.cls).toBe(4); expect(r.ok).toBe(false);
  });
  it("puristava vaakavoima pitkällä putkella pienentää kestävyyttä", () => {
    const u = (H: number) => util(inp({ L: 1000, tube: "40x40x3", loads: [{ ...row, type: "W", H }] }), "tubeM");
    expect(u(-30)).toBeGreaterThan(u(30));
  });
  it("mahdottomat mitat annetaan virheinä", () => {
    expect(validate(inp({ s1: 100, s2: 100 })).join()).toContain("mutteri osuu");
    expect(validate(inp({ d: 230 })).join()).toContain("osuu pohjalevyyn");
    expect(validate(inp({ tube: "olematon" }))).toHaveLength(1);
    expect(validate(inp({ L: NaN })).length).toBeGreaterThan(0);
  });
});

describe("I-profiili ja kiinnityslevy", () => {
  const hea = inp({ series: "HEA", tube: "HEA 100", hb: 220, s1: 160, loads: [{ ...row, F: 5 }] });
  it("hitsiviivat: I-profiilin laipat ja uuma, putken kehä", () => {
    const T = tubeOf(hea)!, g = weldLines(T); // 96 × 100 × 5 × 8, r = 12
    expect(g.len).toBeCloseTo(2 * 100 + 2 * 71 + 2 * 56, 6);
    expect(g.I).toBeCloseTo((100 * 96 ** 2) / 2 + 2 * 71 * 40 ** 2 + 56 ** 3 / 6, 6);
    const b = weldLines(tubeOf(D)!);
    expect(b.I / 50).toBeCloseTo(100 ** 2 / 3 + 100 * 100, 6);
  });
  it("etäisyys hitsiin: I-profiilin laippojen välissä lähin on uuma tai laippa", () => {
    const T = tubeOf(hea)!;
    expect(weldDistance(T, 20, 0)).toBeCloseTo(20, 6);
    expect(weldDistance(T, 40, 40)).toBeCloseTo(8, 6);
    expect(weldDistance(tubeOf(D)!, 70, 70)).toBeCloseTo(Math.hypot(20, 20), 6);
  });
  it("kiepahdus: neliöputkella ei ole, pitkällä I-ulokkeella pienentää kestävyyttä", () => {
    expect(criticalMoment(tubeOf(D)!, 1000)).toBe(Infinity);
    const T = tubeOf(inp({ series: "IPE", tube: "IPE 200" }))!;
    expect(criticalMoment(T, 2000)).toBeLessThan(criticalMoment(T, 1000));
    const long = inp({ series: "IPE", tube: "IPE 200", L: 2000, hb: 300, s1: 240, loads: [{ ...row, F: 5 }] });
    expect(util(long, "ltb")).toBeGreaterThan(util(long, "tubeM"));
  });
  it("uuman pistekuormatarkistus tulee standardista EN 1993-1-5", () => {
    expect(design(hea).checks.find((c) => c.id === "wall")!.clause).toContain("1993-1-5");
  });
  it("tapin arvot käsin: ø16, C25/30, halkeillut", () => {
    const v = studValues(16, 125, true, 25, STUDS[16]);
    expect(v.NRks).toBeCloseTo((Math.PI * 64 * 450) / 1e3, 6); expect(v.VRks).toBeCloseTo(0.6 * v.NRks, 6);
    expect(v.NRkp).toBeCloseTo((7.5 * (Math.PI / 4) * (32 ** 2 - 16 ** 2) * 25) / 1e3, 6);
    expect(v.gMsN).toBeCloseTo(1.543, 3); expect(v.gMsV).toBeCloseTo(1.286, 3);
    expect(coneBasic({ ...D, ...v }, 25)).toBeCloseTo(8.9 * 5 * 125 ** 1.5, 6);
  });
  it("kiinnityslevy on seinän pinnan tasossa: ei omapainoa eikä vartta", () => {
    const i = cast(inp({}), "200x200-72"), A = actions(i, [1], 0);
    expect(A.Mr).toBe(A.M); expect(selfWeight(i).V).toBeCloseTo(tubeOf(i)!.A * 260 * 78.5e-6, 6);
    expect(design(i).checks.some((c) => c.title.startsWith("Tapin"))).toBe(true);
    expect(design(cast(inp({}), "200x200-162")).checks.find((c) => c.id === "geo")!.ok).toBe(false);
  });
  it("kapea ja ohut rakenneosa: reunaetäisyys korvataan arvolla c1'", () => {
    const g = { ...geo, cSide: 300 };
    expect(edgeResistance(1000, D, g).R).toBeCloseTo(edgeResistance(200, D, g).R, 6);
  });
});

describe("pienimmän ratkaisun haku", () => {
  const load = (F: number, p: Partial<CantileverInput> = {}) => inp({ hc: 250, ...p, loads: [{ ...row, F }] });
  it("löydetty ratkaisu kestää koko laskelman, ja akselin paikka seinässä säilyy", () => {
    for (const [i, family] of [[load(5), "all"], [load(10), "tube"], [load(8), "I"], [load(40, { cTop: 1000, cBot: 1000, hc: 400 }), "all"]] as const) {
      const r = search(i, { family, fixing: "auto" }), n = r.found!;
      expect(design(n).ok).toBe(true); expect(design(n).values!.mass).toBeCloseTo(r.mass, 9);
      expect(n.cTop + n.s1 / 2).toBeCloseTo(i.cTop + i.s1 / 2, 9); expect(n.cBot + n.s1 / 2).toBeCloseTo(i.cBot + i.s1 / 2, 9);
      expect(n.loads).toEqual(i.loads);
    }
  });
  it("mikään kevyempi profiili ei kestä samalla kiinnityksellä", () => {
    const n = search(load(8), { family: "same", fixing: "auto" }).found!, m = tubeOf(n)!.mass;
    for (const p of profilesOf("SHS").filter((x) => x.mass < m && x.tw >= 3)) for (const aw of [3, 4, 5])
      if (aw <= p.tw) expect(design({ ...n, tube: p.name, aw }).ok, p.name).toBe(false);
  });
  it("ohuempi levy tai pienempi hitsi ei riitä, kun ne eivät ole alarajalla", () => {
    const n = search(load(20, { cTop: 1000, cBot: 1000 }), { family: "all", fixing: "bolt" }).found!;
    expect(n.tb).toBeGreaterThan(10); expect(design({ ...n, tb: n.tb - 5 }).ok).toBe(false);
  });
  it("kiinnitys vaihtuu kiinnityslevyksi vasta, kun ankkurit eivät riitä", () => {
    expect(search(load(5), { family: "all", fixing: "auto" }).switched).toBe(false);
    const r = search(load(8), { family: "all", fixing: "auto" });
    expect(r.switched).toBe(true); expect(r.found!.attach).toBe("cast");
    expect(search(load(8), { family: "all", fixing: "bolt" }).found).toBeNull();
  });
  it("rajaus profiilisarjaan pätee", () => {
    expect(["IPE", "HEA", "HEB", "HEM"]).toContain(search(load(5), { family: "I", fixing: "auto" }).found!.series);
    expect(["SHS", "RHS"]).toContain(search(load(5), { family: "tube", fixing: "auto" }).found!.series);
  });
  it("kun ratkaisua ei ole, kerrotaan kestävä osuus ja tarvittava reunaetäisyys", () => {
    const r = search(load(60), { family: "all", fixing: "auto" });
    expect(r.found).toBeNull(); expect(r.reason).toBe("fixing"); expect(r.share).toBeGreaterThan(0.1); expect(r.share).toBeLessThan(1);
    expect(search(load(60 * r.share), { family: "all", fixing: "auto" }).found).not.toBeNull();
    const c = r.edgeNeeded!;
    expect(search(load(60, { cTop: c.up - 70, cBot: c.down - 70, cSide: c.side - 70 }), { family: "all", fixing: "auto" }).found).not.toBeNull();
  });
});

describe("vertailu Peikko Designeriin: VEd 60 kN, MEd 12 kNm, WELDA Strong 300x300", () => {
  // Oletukset, joita Peikon kuvasta ei näe: C25/30, halkeilematon, hef 276, betonin leveys 600 ja paksuus 400, alareuna ei vapaa.
  const a = { ...DEFAULT_INPUT, ...studValues(25, 276, false, 25, BARS[25]), cracked: false, ccrSp: 414 };
  const g = { s1: 200, s2: 200, cTop: 150, cBot: 5000, cSide: 200, h: 400, fck: 25 };
  const p = plateForces(0, 12e6, { hb: 300, bb: 300, s1: 200, As: a.As, Ec: 31000 }), m = anchorModes(p, 60e3, 1, a, g);
  const u = Object.fromEntries([...m.tension, ...m.shear].map((x) => [x.id, x.E / x.R]));
  it("samat murtotavat antavat saman tason", () => {
    expect(u.steelN).toBeCloseTo(0.14, 2); // Peikko 14 %
    expect(Math.abs(u.cone - 0.69)).toBeLessThan(0.03); // Peikko 69 %
    expect(Math.abs(u.pry - 0.27)).toBeLessThan(0.03); // Peikko 27 %
    expect(m.interConc).toBeLessThan(1); expect(u.edge).toBeUndefined();
  });
  it("Peikon yhteisvaikutus 95 % syntyy samalla kaavalla kartiosta 69 % ja reunasta 52 %", () => expect(0.69 ** 1.5 + 0.52 ** 1.5).toBeCloseTo(0.95, 2));
  it("sivureunan murto käsin: c1 = 200, ψα,V = 2", () => {
    const al = 0.1 * Math.sqrt(276 / 200), be = 0.1 * (25 / 200) ** 0.2;
    const V0 = 2.4 * 25 ** al * 276 ** be * 5 * 200 ** 1.5;
    expect(sideEdgeResistance(a, g)).toBeCloseTo(((V0 * (150 + 200 + 300) * 300) / (4.5 * 200 ** 2)) * (0.7 + (0.3 * 150) / 300) * 2, 0);
    expect(u.side).toBeCloseTo(30e3 / (sideEdgeResistance(a, g) / 1.5), 6);
  });
});
describe("kiinnityslevy kuvassa, kun ratkaisua ei löydy", () => {
  it("haku palauttaa parhaan kokeillun levyn, josta puuttuu vain kiinnitys betoniin", () => {
    const i = { ...DEFAULT_INPUT, loads: [{ name: "a", type: "G" as const, F: 60, H: 0 }] }, r = search(i, { family: "all", fixing: "auto" });
    expect(r.found).toBeNull(); expect(r.tried!.attach).toBe("cast"); expect(r.tried!.loads).toEqual(i.loads);
    const d = design(r.tried!); expect(d.errors).toEqual([]); expect(d.ok).toBe(false);
    for (const c of d.checks.filter((c) => !c.ok)) expect(["steelN", "pull", "cone", "edge", "side", "inter", "pry", "bearing", "basePlate"]).toContain(c.id);
  });
  it("Peikon kuormilla (VEd 60 kN, MEd 12 kNm) pilarin kylkeen löytyy kiinnityslevy", () => {
    const i = { ...DEFAULT_INPUT, L: 200, d: 0, hc: 400, cTop: 180, cBot: 5000, cSide: 230, cracked: false, loads: [{ name: "a", type: "G" as const, F: 60 / 1.35, H: 0 }] };
    const r = search(i, { family: "all", fixing: "strong" });
    expect(design(r.found!).ok).toBe(true); expect(findPlate(r.found!.castPlate)!.strong).toBe(true);
  });
});

describe("luettelon kiinnityslevyt", () => {
  it("nimet ja mitat", () => {
    expect(CAST_PLATES.length).toBe(39); expect(new Set(CAST_PLATES.map((p) => p.id)).size).toBe(39);
    expect(plateName(findPlate("S300x300-280")!)).toBe("Kiinnityslevy Strong 300×300-280"); expect(plateName(findPlate("200x200-162")!)).toBe("Kiinnityslevy 200×200-162");
    for (const p of CAST_PLATES) { expect(plateName(p)).not.toMatch(/welda/i); expect(p.sB + 2 * p.d, p.id).toBeLessThan(p.B); expect(p.sL + 2 * p.d, p.id).toBeLessThan(p.L); }
  });
  it("yhden voiman kestävyys ei ylitä taulukkoa: veto, leikkaus ja momentti molemmissa asennoissa", () => {
    for (const p of CAST_PLATES) for (const turned of [false, true]) {
      const i = cast({ ...DEFAULT_INPUT, hc: 1000, cTop: 1e4, cBot: 1e4, cSide: 1e4 }, p.id, turned), a = anchorsOf(i), g = anchorGeometry(i);
      const max = (t: { E: number; R: number }[]) => Math.max(...t.map((x) => x.E / x.R));
      const N = 1 / max(anchorModes({ Ttop: 500, Tbot: 500 }, 0, 0, a, g).tension), V = 1 / max(anchorModes({ Ttop: 0, Tbot: 0 }, 1e3, 0, a, g).shear);
      expect(N, p.id).toBeLessThanOrEqual(p.NRd * 1.021); expect(V, p.id).toBeLessThanOrEqual(p.VRd * 1.001);
      expect(N, p.id).toBeGreaterThan(p.NRd * 0.68); expect(V, p.id).toBeGreaterThan(p.VRd * 0.8);
      const M = 1 / max(anchorModes(plateForces(0, 1e6, { ...i, As: a.As, Ec: 31000 }), 0, 0, a, g).tension);
      expect(M, p.id).toBeLessThanOrEqual((turned ? p.MRdB : p.MRdL) * 1.001);
      const k = tableFactors(p, false); expect(k.cone).toBeLessThanOrEqual(1); expect(k.shear).toBeLessThanOrEqual(1);
    }
  });
  it("levyn vaihto säilyttää ulokkeen akselin paikan, ja muutettu mitta hylätään", () => {
    const i = inp({}), n = cast(i, "S150x250-220", true);
    expect([n.hb, n.bb, n.s1, n.s2]).toEqual([150, 250, 100, 190]);
    expect(n.cTop + n.s1 / 2).toBe(i.cTop + i.s1 / 2); expect(n.cSide + n.s2 / 2).toBe(i.cSide + i.s2 / 2);
    expect(design({ ...n, hefS: 300 }).errors).toHaveLength(1);
  });
  it("haku valitsee vain valitun sarjan levyjä", () => {
    const i = inp({ hc: 400, cTop: 1000, cBot: 1000, loads: [{ ...row, F: 12 }] });
    for (const fixing of ["cast", "strong"] as const) { const n = search(i, { family: "all", fixing }).found!; expect(findPlate(n.castPlate)!.strong).toBe(fixing === "strong"); expect(design(n).ok).toBe(true); }
  });
});
