import { describe, expect, it } from "vitest";
import { creepCoefficient } from "./materials";
import { forces, mRd, nRdMax, type Section } from "./section";
import { ulsCombos, type LoadRow } from "./loads";
import { DEFAULT_INPUT, designWall, lateral, suggest, type WallInput } from "./design";

const row = (p: Partial<LoadRow>): LoadRow => ({ name: "", type: "G", N: 0, eTop: 0, eBot: 0, qTop: 0, qBot: 0, ...p });
const wall = (p: Partial<WallInput>): WallInput => ({ ...DEFAULT_INPUT, ...p });

describe("poikkileikkaus", () => {
  const fcd = 17, fyd = 500 / 1.15, As = 392.7;
  const s: Section = { b: 1000, h: 200, fcd, fyd, layers: [{ y: 40, As }, { y: 160, As }] };

  it("puhdas puristus: teräksen muodonmuutos rajoittuu arvoon εc3", () => {
    const hand = 1000 * 200 * fcd + 2 * As * (0.00175 * 200000 - fcd);
    expect(nRdMax(s)).toBeCloseTo(hand, -1);
  });
  it("taivutus ilman normaalivoimaa: sisäiset voimat käsin", () => {
    // Pieni raudoitus: molemmat kerrokset vedettyjä, yläkerros kimmoinen. Ratkaistaan x tasapainosta.
    let x = 1;
    for (let k = 0; k < 200000; k++, x += 0.001) {
      const s1 = Math.max(-fyd, (700 * (x - 40)) / x);
      if (0.8 * x * 1000 * fcd + As * s1 - As * fyd >= 0) break;
    }
    const s1 = (700 * (x - 40)) / x, C = 800 * x * fcd;
    const M = C * (100 - 0.4 * x) + As * s1 * 60 + As * fyd * 60;
    expect(mRd(s, 0)! / 1e6).toBeCloseTo(M / 1e6, 1);
  });
  it("keskeinen raudoitus, N = 0: MRd = As fyd (d − 0,4x)", () => {
    const c: Section = { ...s, layers: [{ y: 100, As }] };
    const a = (As * fyd) / (1000 * fcd);
    expect(mRd(c, 0)!).toBeCloseTo(As * fyd * (100 - a / 2), -3);
  });
  it("N(x) on kasvava ja kapasiteetin yli menevä N hylätään", () => {
    let prev = -Infinity;
    for (const x of [1, 5, 20, 60, 100, 160, 199, 201, 300, 1000, 1e5]) {
      const n = forces(s, x).N;
      expect(n).toBeGreaterThanOrEqual(prev - 0.01);
      prev = n;
    }
    expect(mRd(s, nRdMax(s) + 1)).toBeNull();
  });
});

describe("materiaalit", () => {
  it("virumaluku C30/37, RH 50 %, h0 200 mm, t0 28 d", () => {
    // fcm 38: βfcm 2,725; βt0 0,488; φRH = (1 + 0,5/0,5848·0,944)·0,984 = 1,778
    expect(creepCoefficient(30, 200, 50, 28, "N")).toBeCloseTo(2.725 * 0.4884 * 1.778, 1);
  });
});

describe("kuormat", () => {
  it("tasainen kuorma ja kolmiokuorma", () => {
    expect(lateral(5, 5, 4, 0.5).M).toBeCloseTo((5 * 16) / 8);
    expect(lateral(0, 12, 3, 1).V).toBeCloseTo(-(12 * 3) / 3);
    expect(lateral(0, 12, 3, 1 / Math.sqrt(3)).M).toBeCloseTo((12 * 9) / (9 * Math.sqrt(3)));
  });
  it("yhdistelmäkertoimet 6.10a ja 6.10b", () => {
    const c = ulsCombos([row({}), row({ type: "A" }), row({ type: "W" })], 1.1);
    const has = (f: number[]) => c.some((x) => x.f.every((v, k) => Math.abs(v - f[k]) < 1e-9));
    expect(has([1.35 * 1.1, 0, 0])).toBe(true);
    expect(has([1.15 * 1.1, 1.5 * 1.1, 1.5 * 1.1 * 0.6])).toBe(true);
    expect(has([1.15 * 1.1, 1.5 * 1.1 * 0.7, 1.5 * 1.1])).toBe(true);
    expect(has([0.9, 0, 1.5 * 1.1])).toBe(true);
    expect(has([1.15 * 1.1, 1.65, 1.65])).toBe(false);
  });
});

describe("seinän mitoitus", () => {
  it("käsinlaskettu hoikka seinä nimellisen kaarevuuden menetelmällä", () => {
    // h 200, l0 4000, C30/37, 2×T10k200, d' = 25+8+5 = 38, d = 162, NEd = 1,35·600 + omapaino
    const r = designWall(wall({ lw: 4000, fire: "-", loads: [row({ N: 600 })] }));
    const g = r.points.filter((p) => p.where === "Keskialue").sort((a, b) => b.N - a.N)[0];
    const N = 1.35 * 600 + 1.35 * 5 * 4 * 0.6;
    expect(g.N).toBeCloseTo(N, 1);
    const ei = (1 / 200) * 1 * 4000 / 2; // αh = 2/√4 = 1
    expect(r.values!.ei).toBeCloseTo(ei);
    expect(g.M0).toBeCloseTo((N * ei) / 1000, 1);
    const lam = 4000 / (200 / Math.sqrt(12));
    expect(r.values!.lambda).toBeCloseTo(lam);
    const w = (785.4 * (500 / 1.15)) / (200000 * 17), n = (N * 1e3) / (200000 * 17);
    const phiEf = r.values!.phiInf * ((600 + 5 * 4 * 0.6) / N);
    expect(g.phiEf).toBeCloseTo(phiEf, 3);
    expect(g.lambdaLim!).toBeCloseTo((20 * 0.7 * Math.sqrt(1 + 2 * w)) / ((1 + 0.2 * phiEf) * Math.sqrt(n)), 3);
    const Kphi = 1 + (0.35 + 0.15 - lam / 150) * phiEf;
    const e2 = ((Math.max(1, Kphi) * (500 / 1.15 / 200000)) / (0.45 * 162)) * (4000 ** 2 / 10);
    expect(g.e2).toBeCloseTo(e2, 1);
    expect(g.M).toBeCloseTo((N * (ei + e2)) / 1000, 1);
  });
  it("lineaarinen momenttikuvio antaa M0e = 0,6 M02 + 0,4 M01", () => {
    const r = designWall(wall({ loads: [row({ N: 100, eTop: 100, eBot: 50 })] }));
    const p = r.points.filter((q) => q.where === "Keskialue" && q.combo === "6.10a").sort((a, b) => b.N - a.N)[0];
    expect(p.M0 - (p.N * r.values!.ei) / 1000).toBeCloseTo(0.6 * 13.5 + 0.4 * 6.75, 1);
  });
  it("tuulen suunta: tulos ei riipu tuulen etumerkistä", () => {
    const u = (q: number) => designWall(wall({ loads: [row({ N: 200, eTop: 60 }), row({ type: "W", qTop: q, qBot: q })] })).maxUtil;
    expect(u(3)).toBeCloseTo(u(-3), 9);
  });
  it("vähimmäisepäkeskisyys ei alitu", () => {
    const r = designWall(wall({ loads: [row({ N: 300 })] }));
    for (const p of r.points) expect(p.M).toBeGreaterThanOrEqual(p.N * 0.02 - 1e-6);
  });
  it("palotilanteen μfi lasketaan palotilanteen kuormista, ei likiarvosta 0,7", () => {
    // Matala seinä, pelkkä pysyvä kuorma. Käsin: N = G + omapaino, M/N = max(ei + e2; 20 mm) vakiona kestävyyteen asti
    const i = wall({ lw: 1000, loads: [row({ N: 1500 })] });
    const c = designWall(i).checks.find((x) => x.id === "fire")!;
    const mu = Number(c.value.match(/μfi = (\d,\d+)/)![1].replace(",", "."));
    const As = (Math.PI * 25 * 1000) / 200;
    const s: Section = { b: 1000, h: 200, fcd: 17, fyd: 500 / 1.15, layers: [{ y: 38, As }, { y: 162, As }] };
    const NRd = 1505 / mu;
    expect(mRd(s, NRd * 1e3)! / 1e6 / (NRd * 0.02)).toBeGreaterThan(0.9);
    expect(mRd(s, NRd * 1e3)! / 1e6 / (NRd * 0.02)).toBeLessThan(1.1);
  });
  it("ylikuormitettu seinä hylätään", () => {
    const r = designWall(wall({ loads: [row({ N: 9000 })] }));
    expect(r.ok).toBe(false);
    expect(r.governing!.util).toBe(Infinity);
  });
  it("vähimmäisraudoitus: T6k400 ei riitä 200 mm seinään", () => {
    const r = designWall(wall({ phiV: 6, sV: 400 }));
    expect(r.checks.find((c) => c.id === "asvmin")!.ok).toBe(false);
  });
  it("käyttöaste kasvaa kuorman ja hoikkuuden mukana", () => {
    const u = (lw: number, N: number) => designWall(wall({ lw, loads: [row({ N }), row({ type: "W", qTop: 1, qBot: 1 })] })).maxUtil;
    expect(u(4500, 500)).toBeGreaterThan(u(3000, 500));
    expect(u(4500, 900)).toBeGreaterThan(u(4500, 500));
  });
  it("virheelliset lähtötiedot palautuvat virheinä", () => {
    expect(designWall(wall({ h: NaN })).errors.length).toBe(1);
    expect(designWall(wall({ h: 80, cover: 40 })).errors.length).toBe(1);
  });
  it("ehdotus täyttää raudoituksen tarkistukset", () => {
    const i = wall({ lw: 4500, loads: [row({ N: 500, eTop: 30 }), row({ type: "W", qTop: 3, qBot: 3 })] });
    const s = suggest(i)!;
    expect(designWall(s).checks.filter((c) => !["cover", "fire"].includes(c.id)).every((c) => c.ok)).toBe(true);
  });
  it("oletusseinä kelpaa", () => {
    const t = performance.now(), r = designWall(DEFAULT_INPUT);
    console.log(performance.now() - t, "ms", r.maxUtil, r.comboCount, r.checks.map((c) => [c.title, c.value, c.limit, c.ok].join(" | ")), r.warnings);
    expect(r.ok).toBe(true);
  });
});
