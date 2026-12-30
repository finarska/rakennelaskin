/** Materiaalimallit, SFS-EN 1992-1-1 luku 3 ja liite B. Yksiköt: MPa, mm. */

export const CONCRETES: Record<string, number> = {
  "C20/25": 20, "C25/30": 25, "C30/37": 30, "C35/45": 35, "C40/50": 40, "C45/55": 45, "C50/60": 50,
};
export const ES = 200000;
export const EPS_CU3 = 0.0035; // fck ≤ 50 MPa
export const EPS_C3 = 0.00175;

export type Cement = "S" | "N" | "R";

/** Virumaluku φ(∞,t0), liite B.1. h0 = muunnettu paksuus [mm], RH [%], t0 [d]. */
export function creepCoefficient(fck: number, h0: number, RH: number, t0: number, cement: Cement): number {
  const fcm = fck + 8;
  const a1 = fcm > 35 ? Math.pow(35 / fcm, 0.7) : 1;
  const a2 = fcm > 35 ? Math.pow(35 / fcm, 0.2) : 1;
  const phiRH = (1 + ((1 - RH / 100) / (0.1 * Math.cbrt(h0))) * a1) * a2; // (B.3a), (B.3b)
  const bFcm = 16.8 / Math.sqrt(fcm); // (B.4)
  const alpha = { S: -1, N: 0, R: 1 }[cement];
  const t0adj = Math.max(t0 * Math.pow(9 / (2 + Math.pow(t0, 1.2)) + 1, alpha), 0.5); // (B.9)
  const bT0 = 1 / (0.1 + Math.pow(t0adj, 0.2)); // (B.5)
  return phiRH * bFcm * bT0;
}
