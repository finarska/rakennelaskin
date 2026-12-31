import { describe, expect, it } from "vitest";
import * as W from "./seina/design";
import { finish, searchWall, type Option } from "./haku";

const decreasing = (o: Option<unknown>[]) => o.every((x, k) => !k || x.steel < o[k - 1].steel);

describe("pienin riittävä seinä", () => {
  it("seinä: kaikki täyttyy, ja 10 mm ohuempi ei riitä", () => {
    for (const p of [{}, { exposure: "XC3/XC4" as const }, { fire: "REI 120" as const }, { twoLayers: false }]) {
      const i = { ...W.DEFAULT_INPUT, ...p }, o = finish(searchWall(i, 10));
      expect(o.length).toBeGreaterThan(0);
      expect(decreasing(o)).toBe(true);
      for (const x of o) expect(W.designWall(x.input).ok).toBe(true);
      const h = o[0].input.h - 10;
      for (let cover = i.cover; cover <= 60; cover += 5) expect(W.suggest({ ...i, h, cover }, true)).toBeNull();
    }
  }, 60000);
});
