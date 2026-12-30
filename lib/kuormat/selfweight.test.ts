import { describe, expect, it } from "vitest";
import { GROUPS, MATERIALS, SOURCES, material } from "./materials";
import { MEMBER_DEFAULT, PRESETS, STRUCTURE_DEFAULT, fromPreset, layerOf, layerWeight, member, structure, type StructureInput } from "./selfweight";

const S = (p: Partial<StructureInput>) => structure({ ...STRUCTURE_DEFAULT, ...p }).values!;

describe("materiaalit", () => {
  it("tunnukset ovat yksilöllisiä ja arvot järkeviä", () => {
    expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length);
    for (const m of MATERIALS) { expect(m.g, m.id).toBeGreaterThan(0); if (m.lo !== undefined) expect(m.lo, m.id).toBeLessThan(m.g); expect(SOURCES[m.src]).toBeDefined(); }
    expect(GROUPS.length).toBeGreaterThan(8);
  });
  it("kg-arvot muunnetaan kilonewtoneiksi", () => {
    expect(material("gn13")!.g).toBeCloseTo(0.082, 3); expect(material("kerto")!.g).toBeCloseTo(5.0, 2); expect(material("kvpehmea")!.g).toBeCloseTo(0.44, 2);
  });
});

describe("rakenteen omapaino", () => {
  it("kerrokset käsin laskettuna", () => {
    // 7·0,014 + 23·0,04 + 4,2 + 0,3 = 5,518
    const v = S({}); expect(v.g).toBeCloseTo(5.518, 6); expect(v.kg).toBeCloseTo(562.5, 1); expect(v.line).toBeCloseTo(33.108, 6);
  });
  it("rivat lasketaan leveyden ja jaon suhteesta", () => {
    expect(layerWeight(layerOf("c24", 198, [48, 600]))).toBeCloseTo(4.2 * 0.198 * 0.08, 9);
  });
  it("kalteva katto muunnetaan vaakaprojektiolle, vaakatason kerroksia ei", () => {
    const v = S({ kind: "katto", slope: 60, layers: [layerOf("tb", 100), layerOf("ristikko")] });
    expect(v.g).toBeCloseTo(2.5 / 0.5 + 0.15, 9);
    expect(S({ kind: "taso", slope: 60, layers: [layerOf("tb", 100)] }).g).toBeCloseTo(2.5, 9);
  });
  it("puuyläpohjan esimerkki käsin", () => {
    // Lape: 45·9,81/1000 = 0,441; 4,2·0,048·48/350 = 0,0276; 4,2·0,025·48/900 = 0,0056 → 0,4746/cos20° = 0,5051
    // Vaaka: 0,15 + 0,23·0,45 + 4,2·0,048·0,12 + 0,082 = 0,3597
    expect(structure(fromPreset("puuyp")).values!.g).toBeCloseTo(0.865, 2);
  });
  it("esimerkit kelpaavat", () => { for (const p of PRESETS) expect(structure(fromPreset(p.id)).errors, p.id).toEqual([]); });
  it("virheelliset syötteet", () => {
    expect(structure({ ...STRUCTURE_DEFAULT, layers: [] }).values).toBeNull();
    expect(structure({ ...STRUCTURE_DEFAULT, layers: [{ ...layerOf("tb"), t: NaN }] }).errors).toHaveLength(1);
    expect(structure({ ...STRUCTURE_DEFAULT, layers: [layerOf("c24", 100, [700, 600])] }).errors).toHaveLength(1);
  });
});

describe("palkin ja pilarin omapaino", () => {
  it("suorakaide, pyöreä ja teräsprofiili", () => {
    expect(member(MEMBER_DEFAULT).values!.g).toBeCloseTo(5.51, 6); // 25·0,38·0,58
    expect(member({ ...MEMBER_DEFAULT, shape: "pyorea", b: 400 }).values!.g).toBeCloseTo(3.1416, 4);
    const hea = member({ ...MEMBER_DEFAULT, shape: "profiili" }).values!; // HEA 200: 42,3 kg/m
    expect(hea.kg).toBeCloseTo(42.3, 1); expect(hea.g).toBeCloseTo(0.415, 3);
  });
});
