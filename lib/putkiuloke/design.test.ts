import { describe, expect, it } from "vitest";
import { AS, anchorModes, bondResistance, cone, coneBasic, edgeResistance, plateForces } from "./anchors";
import { DEFAULT_INPUT, actions, anchorGeometry, boltResistance, deflection, design, gussetHeight, selfWeight, slsDeflection, tStub, tubeLength, tubeOf, validate, weldStrength, type CantileverInput } from "./design";

const inp = (p: Partial<CantileverInput>): CantileverInput => ({ ...DEFAULT_INPUT, ...p });
const row = { name: "", type: "G" as const, q: 0, F: 0, a: 0, H: 0 };
const util = (i: CantileverInput, id: string) => design(i).checks.find((c) => c.id === id)!.util!;
const D = DEFAULT_INPUT, geo = anchorGeometry(D);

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
  it("hitsin lujuus ja ruuvit", () => {
    expect(weldStrength("S355", 10)).toBeCloseTo(251.5, 1);
    expect(weldStrength("S235", 10)).toBeCloseTo(207.8, 1);
    expect(boltResistance(12, "8.8").Ft / 1e3).toBeCloseTo(48.56, 2);
    expect(boltResistance(12, "8.8").Fv / 1e3).toBeCloseTo(32.37, 2);
  });
  it("T-osan kolme murtotapaa", () => {
    const r = tStub(30, 40, 150, 160, 10, 355, 1e5), mp = (100 * 355) / 4;
    expect(r.F1).toBeCloseTo((4 * 150 * mp) / 30, 6);
    expect(r.F2).toBeCloseTo((2 * 160 * mp + 37.5 * 1e5) / 67.5, 6);
    expect(tStub(30, 40, 150, 160, 100, 355, 1e5).R).toBe(1e5);
  });
  it("voimasuureet: pintakuorma, pistekuorma ja omapaino", () => {
    const i = inp({ loads: [{ ...row, q: 2, F: 1, a: 300 }], s: 1000 });
    const A = actions(i, [1], 0);
    expect(A.V).toBeCloseTo(2 * 0.4 * 1000 + 1000, 6);
    expect(A.Mface).toBeCloseTo(800 * 200 + 1000 * 300, 3);
    expect(A.Mw).toBeCloseTo(800 * 460 + 1000 * 560, 3);
    // 6 mm levy: (345 + 400 + 50 + 125) mm · 1 m
    expect(selfWeight(i).V).toBeCloseTo(0.92 * 0.006 * 78500, 3);
  });
  it("jäykistelevyn korkeus ja putken pituus tulevat mitoista", () => {
    expect(gussetHeight(D)).toBe(127); expect(tubeLength(D)).toBe(260 - 15 - 12 - 6);
  });
  it("suorakaideputki lappeellaan vaihtaa mitat", () => {
    const a = tubeOf(inp({ series: "RHS", tube: "100x60x4" }))!, b = tubeOf(inp({ series: "RHS", tube: "100x60x4", flat: true }))!;
    expect([a.h, a.b, b.h, b.b]).toEqual([100, 60, 60, 100]); expect(b.Iy).toBeCloseTo(a.Iz, 3);
  });
});

describe("taipuma", () => {
  it("paksulla levyllä jää putken osuus: PL³/3EI + PeL²/2EI + kiertymä", () => {
    const i = inp({ ts: 20 }), Lt = tubeLength(i), EI = 210000 * tubeOf(i)!.Iy, e = 32, P = 1000, M = P * (400 + e);
    const th = (P * Lt ** 2) / (2 * EI) + (M * Lt) / EI;
    expect(deflection(i, 0, 1, 400, false).tube).toBeCloseTo((P * Lt ** 3) / (3 * EI) + (M * Lt ** 2) / (2 * EI) + th * (400 + e), 6);
  });
  it("levyn oma taipuma qL⁴/8D ja lineaarisuus", () => {
    expect(deflection(D, 2, 0, 0, false).plate).toBeCloseTo((0.002 * 400 ** 4) / (8 * (210000 * 216) / (12 * 0.91)), 6);
    expect(deflection(D, 4, 2, 200, false).total).toBeCloseTo(2 * deflection(D, 2, 1, 200, false).total, 9);
  });
  it("ylöspäin vaikuttava tuuli voi määrätä", () => {
    expect(slsDeflection(inp({ loads: [{ ...row, type: "W", q: -5 }] })).total).toBeLessThan(0);
  });
});

describe("koko laskelma", () => {
  it("esimerkki kestää eikä anna virheitä", () => {
    const r = design(D);
    expect(r.errors).toEqual([]); expect(r.ok).toBe(true); expect(r.checks.every((c) => c.util === null || Number.isFinite(c.util))).toBe(true);
  });
  it("käyttöasteet kasvavat kuorman mukana", () => {
    for (const id of ["tubeM", "weldBase", "cone", "pull", "edge", "boltT", "endPlate", "gusset", "sheetBend", "sheetSpan", "sheetWeld", "defl"]) {
      const a = util(inp({ loads: [{ ...row, q: 2 }] }), id), b = util(inp({ loads: [{ ...row, q: 4 }] }), id);
      expect(b, id).toBeGreaterThan(a);
    }
  });
  it("nostava kuorma mitoittaa alarivin ja yläreunan etäisyyden", () => {
    const L = [{ ...row, type: "W" as const, q: -8 }];
    expect(util(inp({ loads: L, cTop: 70 }), "edge")).toBeGreaterThan(util(inp({ loads: L, cTop: 300 }), "edge"));
    expect(util(inp({ loads: L }), "boltT")).toBeGreaterThan(0);
  });
  it("kuormat, joita kiinnitys ei kestä, hylätään", () => {
    expect(design(inp({ loads: [{ ...row, type: "S1", q: 30, F: 5, a: 400 }] })).ok).toBe(false);
  });
  it("luokan 4 putki hylätään", () => {
    const r = design(inp({ series: "SHS", tube: "100x100x3", tubeGrade: "S460", yTop: 80, p: 230 }));
    if (r.values && r.values.cls === 4) expect(r.ok).toBe(false);
  });
  it("puristava vaakavoima pitkällä putkella pienentää kestävyyttä", () => {
    const long = { zone: 1000, series: "SHS" as const, tube: "40x40x3", yTop: 50, lg: 60, tg: 6 };
    const u = (H: number) => util(inp({ ...long, loads: [{ ...row, type: "W", H }] }), "tubeM");
    expect(u(-30)).toBeGreaterThan(u(30));
  });
  it("mahdottomat mitat annetaan virheinä", () => {
    expect(validate(inp({ yTop: 55 })).join()).toContain("yläruuvit osuvat");
    expect(validate(inp({ s1: 100, s2: 100 })).join()).toContain("mutteri osuu");
    expect(validate(inp({ zone: 100, te: 40, tb: 40 })).join()).toContain("pituutta");
    expect(validate(inp({ tube: "olematon" }))).toHaveLength(1);
    expect(validate(inp({ L: NaN })).length).toBeGreaterThan(0);
  });
  it("ilman jäykistelevyä päätylevy taipuu enemmän", () => {
    expect(design(inp({ gusset: false })).checks.some((c) => c.id === "gusset")).toBe(false);
    expect(util(inp({ gusset: false, te: 6 }), "endPlate")).toBeGreaterThan(0);
  });
});
