/** Paloittain lineaarinen interpolointi; alueen ulkopuolella päätearvo. xs kasvava. */
export function interp(x: number, xs: number[], ys: number[]) {
  if (x <= xs[0]) return ys[0];
  for (let k = 1; k < xs.length; k++) if (x <= xs[k]) return ys[k - 1] + ((ys[k] - ys[k - 1]) * (x - xs[k - 1])) / (xs[k] - xs[k - 1]);
  return ys[ys.length - 1];
}
export const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** Lukukentän rajat: [avain, nimi, pienin, suurin]. Palauttaa virheilmoitukset. */
export function outOfRange<T>(i: T, rules: readonly (readonly [keyof T, string, number, number])[]) {
  const f = (x: number) => x.toLocaleString("fi-FI");
  return rules.filter(([k, , lo, hi]) => { const v = i[k] as number; return !(Number.isFinite(v) && v >= lo && v <= hi); })
    .map(([, name, lo, hi]) => `${name}: anna arvo väliltä ${f(lo)}–${f(hi)}.`);
}
