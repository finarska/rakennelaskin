/** Kuormat ja yhdistely, SFS-EN 1990 ja Suomen kansallinen liite (yhtälöt 6.10a ja 6.10b). */

export type LoadType = "G" | "A" | "B" | "C" | "D" | "E" | "S1" | "S2" | "W";

export const LOAD_TYPES: Record<LoadType, { label: string; psi0: number; psi2: number }> = {
  G: { label: "Pysyvä", psi0: 1, psi2: 1 },
  A: { label: "Hyöty A, asuin", psi0: 0.7, psi2: 0.3 },
  B: { label: "Hyöty B, toimisto", psi0: 0.7, psi2: 0.3 },
  C: { label: "Hyöty C, kokoontum.", psi0: 0.7, psi2: 0.3 },
  D: { label: "Hyöty D, myymälä", psi0: 0.7, psi2: 0.6 },
  E: { label: "Hyöty E, varasto", psi0: 1.0, psi2: 0.8 },
  S1: { label: "Lumi, sk < 2,75 kN/m²", psi0: 0.7, psi2: 0.2 },
  S2: { label: "Lumi, sk ≥ 2,75 kN/m²", psi0: 0.7, psi2: 0.2 },
  W: { label: "Tuuli", psi0: 0.6, psi2: 0 },
};

/** Ominaiskuormarivi metrin levyistä seinäkaistaa kohti. */
export interface LoadRow {
  name: string;
  type: LoadType;
  N: number; // pystykuorma [kN/m], puristus +
  eTop: number; // epäkeskisyys yläpäässä [mm]
  eBot: number; // epäkeskisyys alapäässä [mm]
  qTop: number; // vaakapaine yläreunassa [kN/m²]
  qBot: number; // vaakapaine alareunassa [kN/m²]
}

export interface Combo {
  label: string;
  /** Kerroin kullekin kuormariville. */
  f: number[];
  gSelf: number;
}

/**
 * Kaikki MRT-yhdistelmät. Kukin pysyvä kuorma on joko epäedullinen tai edullinen (0,9),
 * kukin muuttuva kuorma on mukana tai poissa, ja kukin kuormatyyppi on vuorollaan määräävä.
 */
export function ulsCombos(rows: Pick<LoadRow, "type">[], KFI: number): Combo[] {
  const g = rows.map((r, i) => (r.type === "G" ? i : -1)).filter((i) => i >= 0);
  const q = rows.map((r, i) => (r.type !== "G" ? i : -1)).filter((i) => i >= 0);
  const out: Combo[] = [];
  for (let gm = 0; gm < 1 << (g.length + 1); gm++) {
    const base = (sup: number) => {
      const f = rows.map(() => 0);
      g.forEach((ri, k) => (f[ri] = gm & (1 << k) ? sup : 0.9));
      return { f, gSelf: gm & (1 << g.length) ? sup : 0.9 };
    };
    out.push({ label: "6.10a", ...base(1.35 * KFI) });
    for (let qm = 0; qm < 1 << q.length; qm++) {
      const active = q.filter((_, k) => qm & (1 << k));
      const leads = active.length ? [...new Set(active.map((i) => rows[i].type))] : [null];
      for (const lead of leads) {
        const c = base(1.15 * KFI);
        for (const i of active) c.f[i] = 1.5 * KFI * (rows[i].type === lead ? 1 : LOAD_TYPES[rows[i].type].psi0);
        out.push({ label: lead ? `6.10b, määräävä: ${LOAD_TYPES[lead].label}` : "6.10b", ...c });
      }
    }
  }
  return out;
}

/** Palotilanteen yhdistelmät: määräävä lumi tai tuuli ψ1, muut ψ2 (EN 1991-1-2 4.3.1(2), FI). */
export function fireCombos(rows: { type: LoadType }[]): Combo[] {
  const psi1: Partial<Record<LoadType, number>> = { S1: 0.4, S2: 0.5, W: 0.2 };
  const q = rows.map((r, k) => (r.type !== "G" ? k : -1)).filter((k) => k >= 0);
  const out: Combo[] = [];
  for (let m = 0; m < 1 << q.length; m++) {
    const on = q.filter((_, k) => m & (1 << k));
    for (const lead of [null, ...new Set(on.map((k) => rows[k].type).filter((t) => psi1[t]))]) {
      const f: number[] = rows.map((r) => (r.type === "G" ? 1 : 0));
      for (const k of on) f[k] = rows[k].type === lead ? psi1[lead]! : LOAD_TYPES[rows[k].type].psi2;
      out.push({ label: "Palotilanne", f, gSelf: 1 });
    }
  }
  return out;
}
