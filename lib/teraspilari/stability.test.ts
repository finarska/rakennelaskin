import { describe, expect, it } from "vitest";
import { E_STEEL } from "../teras/materials";
import { makeI } from "../teras/profiles";
import { chi, chiLT, ltbFactor } from "../teras/stability";
import { cm, curvesI, interaction, ncr, ncrT } from "./stability";

// UKC 254×254×89, S275 (fy 265), L = 3,5 m: julkaistu laskuesimerkki, structville.com 04/2022
const uc = makeI("UKC 254x254x89", "HEB", 260.3, 256.3, 10.3, 17.3, 12.7);

describe("UKC 254×254×89, vertailuesimerkki", () => {
  const Npl = 3003e3;
  const ly = Math.sqrt(Npl / ncr(uc.Iy, 3500)), lz = Math.sqrt(Npl / ncr(uc.Iz, 3500));
  it("nurjahdus", () => {
    expect(ly).toBeCloseTo(0.353, 2);
    expect(lz).toBeCloseTo(0.604, 2);
    const c = curvesI(260.3, 256.3, 17.3, false);
    expect(c).toEqual({ y: "b", z: "c" });
    expect(chi(ly, c.y)).toBeCloseTo(0.944, 2);
    expect(chi(lz, c.z)).toBeCloseTo(0.783, 2);
  });
  it("vääntönurjahdus ja kiepahdus", () => {
    expect(ncrT(uc, 3500) / 12085e3).toBeCloseTo(1, 2);
    // Esimerkki jakaa Mcr:n lisäksi luvulla g = √(1 − Iz/Iy) = 0,812; laskuri käyttää varovaisempaa arvoa ilman jakoa
    const ref = 1739.3e6 * 0.812, M = (s: number) => 89e6 - (12e6 * s) / 3500;
    const Mcr = ltbFactor(uc, { M, L: 3500 }) * 89e6;
    expect(Mcr / ref).toBeCloseTo(1, 1);
    expect(chiLT(uc, 0.432)).toBeCloseTo(0.988, 2);
  });
  it("yhteisvaikutustekijät ja (6.61), (6.62)", () => {
    const k = interaction({ open: true, torsion: true, plastic: true, ly: 0.353, lz: 0.604, ny: 0.529, nz: 0.638, Cmy: 0.9, Cmz: 0.9, CmLT: 0.946, Mz: true });
    expect(k.kyy).toBeCloseTo(0.973, 3);
    expect(k.kzz).toBeCloseTo(1.25, 2);
    expect(k.kyz).toBeCloseTo(0.75, 2);
    expect(k.kzy).toBeCloseTo(0.945, 3);
    expect(0.529 + k.kyy * 0.274 + k.kyz * 0.052).toBeCloseTo(0.838, 2);
    expect(0.638 + k.kzy * 0.274 + k.kzz * 0.052).toBeCloseTo(0.965, 2);
  });
});

describe("IPE 500, ECCS 119 esimerkki 5 (Scian vertailulaskelma)", () => {
  it("nurjahdus ja kertoimet", () => {
    const Npl = 2715e3;
    expect(curvesI(500, 200, 16, false)).toEqual({ y: "a", z: "b" });
    expect(chi(0.195, "a")).toBe(1);
    expect(chi(Math.sqrt(Npl / 3157e3), "b")).toBeCloseTo(0.644, 2);
    // nz ratkaistu julkaistusta arvosta kzz = 0,815; tarkistaa muiden kertoimien yhteensopivuuden
    const nz = (0.815 / 0.6 - 1) / (2 * 0.927 - 0.6), ny = nz * 0.644;
    const k = interaction({ open: true, torsion: true, plastic: true, ly: 0.195, lz: 0.927, ny, nz, Cmy: 0.925, Cmz: 0.6, CmLT: 0.925, Mz: true });
    expect(k.kyy).toBeCloseTo(0.924, 2);
    expect(k.kyz).toBeCloseTo(0.489, 3);
    expect(k.kzy).toBeCloseTo(0.961, 3);
  });
});

describe("kertoimet", () => {
  it("Cm, taulukko B.3", () => {
    expect(cm(10, 10, 10, false)).toBeCloseTo(1);
    expect(cm(10, 0, 5, false)).toBeCloseTo(0.6);
    expect(cm(10, -10, 0, false)).toBeCloseTo(0.4);
    expect(cm(0, 0, 10, true)).toBeCloseTo(0.95);
    expect(cm(10, 10, 10, true)).toBeCloseTo(1);
    expect(cm(-10, -10, 5, true)).toBeCloseTo(0.5); // αs = −0,5, ψ = 1
    expect(cm(-10, 0, 5, true)).toBeCloseTo(0.5);
    expect(cm(-5, 0, 10, true)).toBeCloseTo(0.925); // αh = −0,5, ψ = 0
  });
  it("Eulerin kuorma", () => {
    expect(ncr(1e8, 5000)).toBeCloseTo((Math.PI ** 2 * E_STEEL * 1e8) / 25e6, 3);
  });
  it("herkkyys vääntömuodonmuutoksille: putkella ja pelkällä My kzy = 0", () => {
    const b = { open: false, torsion: false, plastic: true, ly: 1.5, lz: 1.5, ny: 0.5, nz: 0.5, Cmy: 1, Cmz: 1, CmLT: 1 };
    expect(interaction({ ...b, Mz: false }).kzy).toBe(0);
    expect(interaction({ ...b, Mz: true })).toEqual({ kyy: 1.4, kyz: 0.84, kzy: 0.84, kzz: 1.4 });
  });
});
