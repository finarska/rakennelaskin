import { describe, expect, it } from "vitest";
import * as B from "./palkki/design";
import { finish, searchBeam, type Option } from "./haku";

const decreasing = (o: Option<unknown>[]) => o.every((x, k) => !k || x.steel < o[k - 1].steel);

describe("pienin riittävä palkki", () => {
  it("palkki: kaikki täyttyy, ja matalampi ei riitä", () => {
    for (const p of [{}, { system: "fixed" as const }, { system: "cantilever" as const, L: 2500 }, { flange: true }, { fire: "R 120" as const }]) {
      const i = { ...B.DEFAULT_INPUT, ...p }, o = finish(searchBeam(i, 20, "h"));
      expect(o.length).toBeGreaterThan(0);
      expect(decreasing(o)).toBe(true);
      for (const x of o) { expect(B.designBeam(x.input).ok).toBe(true); expect(x.input.bw).toBe(i.bw); }
      const s = B.suggest({ ...i, h: o[0].input.h - 20 }, true);
      expect(s && !B.designBeam(s).warnings.some((w) => w.startsWith("Vetoteräs"))).toBeFalsy();
    }
    expect(finish(searchBeam(B.DEFAULT_INPUT, 20, "b"))[0].input.h).toBe(500);
  }, 60000);
  it("mahdoton tapaus palauttaa tyhjän", () => {
    expect(finish(searchBeam({ ...B.DEFAULT_INPUT, lbd: 0 }, 20, "h"))).toEqual([]);
  }, 60000);
});
