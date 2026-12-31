import { describe, expect, it } from "vitest";
import * as C from "./pilari/design";
import { finish, searchColumn, type Option } from "./haku";

const decreasing = (o: Option<unknown>[]) => o.every((x, k) => !k || x.steel < o[k - 1].steel);

describe("pienin riittävä pilari", () => {
  it("pilari: kaikki täyttyy, ja karsinta ei hukkaa pienempää ratkaisua", () => {
    for (const p of [{}, { round: true }, { loads: C.DEFAULT_INPUT.loads.map((l) => ({ ...l, N: 2 * l.N })) }]) {
      const i = { ...C.DEFAULT_INPUT, ...p }, o = finish(searchColumn(i, 20, "both"));
      expect(o.length).toBeGreaterThan(0);
      expect(decreasing(o)).toBe(true);
      for (const x of o) expect(C.designColumn(x.input).ok).toBe(true);
      const h = o[0].input.h - 20;
      for (const cover of [i.cover, i.cover + 10]) {
        const s = C.suggest({ ...i, h, b: h, cover }, 0.04);
        expect(s && C.designColumn(s).ok).toBeFalsy();
      }
    }
  }, 60000);
  it("pilari: vain valittu mitta muuttuu, mastopilarissa palo jää avoimeksi", () => {
    const o = finish(searchColumn({ ...C.DEFAULT_INPUT, b: 300 }, 20, "h"));
    expect(o.length && o.every((x) => x.input.b === 300)).toBe(true);
    const m = finish(searchColumn({ ...C.DEFAULT_INPUT, cantilever: true, betaH: 2.2, betaB: 2.2 }, 20, "both"));
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].input.fire).toBe("R 60");
    expect(C.designColumn(m[0].input).checks.filter((c) => !c.ok).map((c) => c.id)).toEqual(["fire"]);
  }, 60000);
});
