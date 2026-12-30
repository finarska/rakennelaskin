import { describe, expect, it } from "vitest";
import { fireCombos } from "../seina/loads";
import { forces, mRd, nRdMax, type Section } from "../seina/section";
import { DEFAULT_INPUT, biaxialExponent, designColumn, emptyLoad, fireResistance, suggest, type ColumnInput } from "./design";

const A = (p = {}) => ({ Mt: 0, Mb: 0, H: 0, q: 0, ...p });
const col = (p: Partial<ColumnInput>): ColumnInput => ({ ...DEFAULT_INPUT, fire: "-", ...p });
const check = (i: ColumnInput, id: string) => designColumn(i).checks.find((c) => c.id === id)!;

describe("pyöreä poikkileikkaus", () => {
  const s: Section = { b: 400, h: 400, fcd: 20, fyd: 435, layers: [], round: true };
  it("puoliympyrän voima ja painopiste 4R/3π", () => {
    const r = forces(s, 200 / 0.8), N = (18 * Math.PI * 200 ** 2) / 2;
    expect(r.N).toBeCloseTo(N, 3);
    expect(r.M).toBeCloseTo((N * 4 * 200) / (3 * Math.PI), 1);
  });
  it("vastaa numeerista integrointia muilla syvyyksillä", () => {
    for (const a of [30, 120, 290, 390]) {
      let N = 0, M = 0;
      for (let k = 0; k < 40000; k++) {
        const y = (a * (k + 0.5)) / 40000, dN = 18 * 2 * Math.sqrt(200 ** 2 - (200 - y) ** 2) * (a / 40000);
        N += dN; M += dN * (200 - y);
      }
      const r = forces(s, a / 0.8);
      expect(r.N / N).toBeCloseTo(1, 4);
      expect(r.M / M).toBeCloseTo(1, 4);
    }
  });
  it("puristuskestävyys", () => {
    const t = { ...s, layers: [{ y: 60, As: 1000 }, { y: 340, As: 1000 }] };
    expect(nRdMax(t)).toBeCloseTo(18 * Math.PI * 200 ** 2 + 2000 * (350 - 18), -2);
  });
});

describe("pilarin mitoitus", () => {
  it("tasapainopiste käsin: 400×400, 4T25", () => {
    // d = 400−50 = 350, xb = 0,0035/(0,0035+0,002174)·350 = 215,9; molemmat teräkset myötäävät
    const fcd = 17, fyd = 500 / 1.15, As = 981.7;
    const s: Section = { b: 400, h: 400, fcd, fyd, layers: [{ y: 50, As }, { y: 350, As }] };
    const x = (0.0035 / (0.0035 + fyd / 200000)) * 350, C = 0.8 * x * 400 * fcd;
    const N = C - As * fcd, M = C * (200 - 0.4 * x) + (2 * As * fyd - As * fcd) * 150;
    expect(mRd(s, N)! / 1e6).toBeCloseTo(M / 1e6, 1);
  });

  it("hoikka tuettu pilari nimellisen kaarevuuden menetelmällä käsin", () => {
    // 300×300, l0 5000, C30/37, 4T20, a1 = 30+8+10 = 48, N = 1,35·(600 + 0,6·11,25)
    const r = designColumn(col({ h: 300, b: 300, l: 5000, concrete: "C30/37", phi: 20, nB: 2, nH: 2, cover: 30, loads: [emptyLoad({ N: 600 })] }));
    const p = r.points.filter((q) => q.where === "Keskialue").sort((a, b) => b.N - a.N)[0];
    const N = 1.35 * (600 + 0.6 * 25 * 0.09 * 5);
    expect(p.N).toBeCloseTo(N, 6);
    const ei = (1 / 200) * (2 / Math.sqrt(5)) * 2500, lam = 5000 / (300 / Math.sqrt(12));
    const fyd = 500 / 1.15, As = 4 * Math.PI * 100, w = (As * fyd) / (90000 * 17), n = (N * 1e3) / (90000 * 17);
    const phiEf = r.values!.phiInf / 1.35;
    const Kphi = Math.max(1, 1 + (0.5 - lam / 150) * phiEf), Kr = Math.min(1, (1 + w - n) / (0.6 + w));
    const e2 = ((Kr * Kphi * (fyd / 200000)) / (0.45 * 252)) * (5000 ** 2 / 10);
    // toisen suunnan M sisältää e2:n mutta ei mittaepätarkkuutta
    const ms = r.points.filter((q) => q.where === "Keskialue" && Math.abs(q.N - N) < 1e-6).map((q) => q.axes.h!);
    const imp = ms.reduce((a, b) => (b.M > a.M ? b : a));
    expect(imp.phiEf).toBeCloseTo(phiEf, 6);
    expect(imp.lambdaLim!).toBeCloseTo((20 * 0.7 * Math.sqrt(1 + 2 * w)) / ((1 + 0.2 * phiEf) * Math.sqrt(n)), 6);
    expect(imp.e2).toBeCloseTo(e2, 6);
    expect(imp.M).toBeCloseTo((N * (ei + e2)) / 1000, 6);
  });

  it("mastopilarin tyvimomentti: M + H·l + q·l²/2 + N·ei", () => {
    const r = designColumn(col({ cantilever: true, betaH: 2.2, betaB: 2.2, l: 6000, loads: [emptyLoad({ N: 200, h: A({ Mt: 10, H: 5, q: 2 }) })] }));
    const N = 1.35 * (200 + 25 * 0.38 * 0.38 * 6), ei = (1 / 200) * (2 / Math.sqrt(6)) * 6600;
    const p = r.points.filter((q) => q.where === "Alapää" && Math.abs(q.N - N) < 1e-6).map((q) => q.axes.h!.M0);
    expect(Math.max(...p)).toBeCloseTo(1.35 * (10 + 30 + 36) + (N * ei) / 1000, 6);
    expect(r.checks.find((c) => c.id === "v")!.value).toContain("23,0"); // 1,35·(5 + 12) = 22,95
  });

  it("vinon taivutuksen eksponentti interpoloidaan", () => {
    expect([0, 0.1, 0.4, 0.7, 0.85, 1].map((n) => biaxialExponent(n)).map((x) => +x.toFixed(4))).toEqual([1, 1, 1.25, 1.5, 1.75, 2]);
  });
  it("vino taivutus noudattaa kaavaa (5.39)", () => {
    const r = designColumn(col({ biaxial: true, loads: [emptyLoad({ N: 900, h: A({ Mt: 60, Mb: 60 }), b: A({ Mt: 50, Mb: 50 }) })] }));
    const p = r.governing!, { h, b } = p.axes;
    expect(p.biax).not.toBeNull();
    expect((h!.M / h!.MRd) ** p.biax!.a + (b!.M / b!.MRd) ** p.biax!.a).toBeCloseTo(p.util ** p.biax!.a, 9);
    expect(p.util).toBeGreaterThan(Math.max(h!.util, b!.util));
  });
  it("suunnat ovat symmetrisiä", () => {
    const g = (k: "h" | "b") => designColumn(col({ biaxial: true, loads: [emptyLoad({ N: 700, [k]: A({ Mt: 80, Mb: 20, q: 3 }) })] })).maxUtil;
    expect(g("h")).toBeCloseTo(g("b"), 9);
    const u = (p: Partial<ColumnInput>) => designColumn(col({ biaxial: true, ...p })).maxUtil;
    expect(u({ h: 500, b: 300, nB: 2, nH: 4, loads: [emptyLoad({ N: 700, h: A({ Mt: 80 }) })] }))
      .toBeCloseTo(u({ h: 300, b: 500, nB: 4, nH: 2, loads: [emptyLoad({ N: 700, b: A({ Mt: 80 }) })] }), 9);
  });
  it("pyöreä pilari: vain resultantti ratkaisee", () => {
    const u = (h: number, b: number) => designColumn(col({ round: true, biaxial: true, loads: [emptyLoad({ N: 700, h: A({ Mt: h, Mb: h }), b: A({ Mt: b, Mb: b }) })] })).maxUtil;
    expect(u(50, 0)).toBeCloseTo(u(30, 40), 9);
    expect(u(50, 0)).toBeCloseTo(u(0, 50), 9);
  });
  it("tuulen etumerkki ei vaikuta, eikä kohtisuoria tuulia yhdistetä", () => {
    const w = (h: number, b: number) => emptyLoad({ type: "W", h: A({ q: h }), b: A({ q: b }) });
    const u = (...l: ReturnType<typeof w>[]) => designColumn(col({ biaxial: true, loads: [emptyLoad({ N: 400, h: A({ Mt: 30 }) }), ...l] })).maxUtil;
    expect(u(w(8, 0))).toBeCloseTo(u(w(-8, 0)), 9);
    expect(u(w(8, 0), w(0, 8))).toBeCloseTo(Math.max(u(w(8, 0)), u(w(0, 8))), 9);
  });

  it("leikkaus: betonin kestävyys käsin ja hakojen vaikutus", () => {
    // 380×380, C35/45, 3T20 vedettynä, d = 380−35−8−10 = 327
    const N0 = { loads: [emptyLoad({ type: "A", h: A({ Mt: 40, Mb: -40 }) })], l: 1000 };
    const r = check(col({ ...N0, sL: 300 }), "v"); // 300 > 0,75·327, joten haat eivät toimi leikkausraudoituksena
    const k = 1 + Math.sqrt(200 / 327), rho = (3 * Math.PI * 100) / (380 * 327);
    const vrd = (N: number) => ((0.12 * k * Math.cbrt(100 * rho * 35) + (0.15 * N * 1e3) / 380 ** 2) * 380 * 327) / 1e3;
    expect(r.clause).toBe("EC2 6.2.2");
    expect(r.util).toBeCloseTo(120 / vrd(0), 3); // yläpäässä N = 0, V = 1,5·80
    const s = check(col({ ...N0, sL: 150 }), "v");
    expect(s.clause).toBe("EC2 6.2.3");
    expect(s.util).toBeCloseTo(120 / (((100.53 / 150) * 0.9 * 327 * (500 / 1.15) * 2.5) / 1e3), 3);
  });

  it("raudoitusrajat: hakaväli 15ø ja As,min", () => {
    expect(check(col({ phi: 16, sL: 240 }), "sl").ok).toBe(true);
    expect(check(col({ phi: 16, sL: 250 }), "sl").ok).toBe(false);
    expect(check(col({ phi: 12, nB: 2, nH: 2, loads: [emptyLoad({ N: 2500 })] }), "asmin").ok).toBe(false);
  });
  it("virheelliset lähtötiedot palautuvat virheinä", () => {
    expect(designColumn(col({ h: NaN })).errors.length).toBe(1);
    expect(designColumn(col({ nB: 2.5 })).errors.length).toBe(1);
    expect(designColumn(col({ cantilever: true })).errors.length).toBe(1);
    expect(designColumn(col({ h: 150, cover: 60 })).errors.length).toBe(1);
  });
  it("ylikuormitettu pilari hylätään", () => {
    const r = designColumn(col({ loads: [emptyLoad({ N: 20000 })] }));
    expect(r.ok).toBe(false);
    expect(r.maxUtil).toBe(Infinity);
  });
});

describe("palonkesto", () => {
  it("yhtälö (5.7) antaa taulukon 5.2a mitoille vähintään taulukon ajan", () => {
    // [μfi, bmin, a, tankoja, R], l0,fi = 3 m
    for (const [mu, b, a, n, R] of [[0.2, 200, 31, 4, 90], [0.5, 200, 36, 4, 60], [0.7, 250, 46, 4, 60], [0.5, 300, 45, 4, 90], [0.5, 350, 45, 8, 120], [0.7, 350, 57, 8, 120], [0.7, 450, 70, 8, 180]]) {
      const r = fireResistance(mu, a, 3, b, n);
      expect(r).toBeGreaterThan(R * 0.97);
      expect(r).toBeLessThan(R * 1.35);
    }
  });
  it("yhdistely: lumi määräävänä ψ1, hyötykuorma aina ψ2", () => {
    const c = fireCombos([{ type: "G" }, { type: "A" }, { type: "S2" }]).map((x) => x.f.join());
    expect(c).toContain("1,0.3,0.5");
    expect(c).toContain("1,0.3,0.2");
    expect(c).not.toContain("1,0.5,0.5");
  });
  it("lyhyt keskeinen pilari: μfi = NEd,fi / NRd samalla epäkeskisyydellä", () => {
    const i = col({ l: 1000, fire: "R 60", loads: [emptyLoad({ N: 1000 })] });
    const c = check(i, "fire"), mu = Number(c.value.match(/μfi = (\d,\d+)/)![1].replace(",", "."));
    const N = 1000 + 25 * 0.38 * 0.38, fyd = 500 / 1.15, As = Math.PI * 100;
    const y = [53, 190, 327].map((v, k) => ({ y: v, As: (k === 1 ? 2 : 3) * As }));
    const s: Section = { b: 380, h: 380, fcd: 0.85 * 35 / 1.5, fyd, layers: y };
    const NRd = N / mu; // tällä voimalla kestävyyden pitää vastata momenttia N·e0, e0 = 20 mm
    expect(mRd(s, NRd * 1e3)! / 1e6 / (NRd * 0.02)).toBeGreaterThan(0.85);
    expect(mRd(s, NRd * 1e3)! / 1e6 / (NRd * 0.02)).toBeLessThan(1.15);
  });
  it("μfi sisältää 2. kertaluvun vaikutukset, vaikka palokuorma olisi pieni", () => {
    const mu = (N: number) => Number(check(col({ h: 300, b: 300, l: 5000, fire: "R 60", loads: [emptyLoad({ N })] }), "fire").value.match(/μfi = (\d,\d+)/)![1].replace(",", "."));
    // Ilman hoikkuuden arviointia NRd:n tasolla pienen kuorman μfi putoaisi alle suhteellisen osuutensa
    expect(mu(100) / mu(600)).toBeGreaterThan(0.15);
  });
  it("mastopilarille menetelmä A ei sovellu", () => {
    const c = check(col({ cantilever: true, betaH: 2.2, betaB: 2.2, fire: "R 60" }), "fire");
    expect(c.na).toBe(true);
    expect(c.ok).toBe(false);
  });
});

describe("ehdotus ja oletus", () => {
  it("ehdotus täyttää tarkistukset", () => {
    for (const p of [{}, { round: true }, { h: 480, b: 300, loads: [emptyLoad({ N: 900, h: A({ Mt: 150 }) })] }, { cantilever: true, betaH: 2.2, betaB: 2.2, l: 6000, loads: [emptyLoad({ N: 300 }), emptyLoad({ type: "W", h: A({ H: 8, q: 2 }) })] }]) {
      const s = suggest(col(p));
      expect(s).not.toBeNull();
      expect(designColumn(s!).checks.filter((c) => c.id !== "cover").every((c) => c.ok)).toBe(true);
    }
  });
  it("oletuspilari kelpaa", () => {
    expect(designColumn(DEFAULT_INPUT).ok).toBe(true);
  });
});
