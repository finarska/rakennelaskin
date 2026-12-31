import { describe, expect, it } from "vitest";
import * as SB from "./teraspalkki/design";
import * as SC from "./teraspilari/design";
import { finish, searchSteelBeam, searchSteelColumn } from "./haku";

describe("kevein teräsprofiili sarjoittain", () => {
  it("palkki ja pilari: kaikki kestävät, kevein ensin", () => {
    const b = finish(searchSteelBeam(SB.DEFAULT_INPUT)), c = finish(searchSteelColumn(SC.DEFAULT_INPUT));
    expect(b.length).toBe(7);
    expect(c.length).toBe(7);
    expect(b.every((x, k) => SB.designSteelBeam(x.input).ok && (!k || x.steel >= b[k - 1].steel))).toBe(true);
    expect(c.every((x, k) => SC.designSteelColumn(x.input).ok && (!k || x.steel >= c[k - 1].steel))).toBe(true);
  });
});
