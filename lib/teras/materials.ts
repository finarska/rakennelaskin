/** Rakenneteräkset, SFS-EN 1993-1-1 taulukko 3.1, ja osavarmuusluvut (Suomen kansallinen liite). Yksiköt: MPa, mm. */
export const E_STEEL = 210000;
export const G_STEEL = 81000;
export const GAMMA = { M0: 1.0, M1: 1.0, M2: 1.25 } as const;

export type Steel = "S235" | "S275" | "S355" | "S420" | "S460";
export const STEELS: Steel[] = ["S235", "S275", "S355", "S420", "S460"];

/** [fy, fu] paksuuksille t ≤ 40 mm ja 40 < t ≤ 80 mm. fu on tuotestandardien pienin taulukkoarvo. */
const PLATE: Record<Steel, [[number, number], [number, number]]> = {
  S235: [[235, 360], [215, 360]],
  S275: [[275, 430], [255, 410]],
  S355: [[355, 490], [335, 470]],
  S420: [[420, 520], [390, 500]],
  S460: [[460, 540], [430, 530]],
};
const HOLLOW: Record<Steel, [number, number]> = {
  S235: [235, 360], S275: [275, 430], S355: [355, 490], S420: [420, 500], S460: [460, 530],
};

/** Myötölujuus ja murtolujuus aineenpaksuudella t [mm]. hollow = rakenneputki (t ≤ 40 mm). */
export function strength(steel: Steel, t: number, hollow = false): { fy: number; fu: number } {
  if (t > (hollow ? 40 : 80)) throw new RangeError(`Aineenpaksuus ${t} mm on taulukon 3.1 ulkopuolella.`);
  const [fy, fu] = hollow ? HOLLOW[steel] : PLATE[steel][t <= 40 ? 0 : 1];
  return { fy, fu };
}

export const epsilon = (fy: number) => Math.sqrt(235 / fy);
