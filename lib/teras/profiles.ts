/**
 * Teräsprofiilit: IPE, HEA, HEB, HEM (EN 10365) ja rakenneputket (EN 10219 kylmämuovattu, EN 10210 kuumamuovattu).
 * Poikkileikkaussuureet lasketaan mitoista pyöristyksineen. Yksiköt: mm, mm², mm³, mm⁴, mm⁶, massa kg/m.
 * y = vahvempi (vaakasuora) akseli, z = pystyakseli. Leikkausala Avz kuuluu pystykuormalle, Avy vaakakuormalle.
 */
export type Series = "IPE" | "HEA" | "HEB" | "HEM";
export type Forming = "rolled" | "cold" | "hot"; // I-profiili valssattu; putki kylmä- tai kuumamuovattu

export interface Profile {
  kind: "I" | "RHS" | "CHS"; // RHS sisältää neliöputket
  name: string;
  series: Series | "SHS" | "RHS" | "CHS";
  forming: Forming;
  h: number; b: number; // CHS: h = b = d
  tw: number; tf: number; // putkilla tw = tf = t
  r: number; // I: pyöristyssäde uuman ja laipan välissä; RHS: ulkopyöristys; CHS: 0
  tmax: number; // lujuuden määräävä aineenpaksuus
  A: number; Iy: number; Iz: number; iy: number; iz: number;
  Wely: number; Welz: number; Wply: number; Wplz: number;
  It: number; Iw: number;
  Avz: number; Avy: number;
  mass: number;
}

// Neliön kulmasta pyöristyksen ulkopuolelle jäävä ala, kun säde = 1: ala, painopisteen etäisyys sivuista, oma neliömomentti
const CA = 1 - Math.PI / 4, CX = (10 - 3 * Math.PI) / (12 - 3 * Math.PI);
const CI = 1 / 3 - Math.PI / 16 - 1 / (36 * CA);

type Raw = Omit<Profile, "iy" | "iz" | "mass">;
const finish = (p: Raw): Profile => ({ ...p, iy: Math.sqrt(p.Iy / p.A), iz: Math.sqrt(p.Iz / p.A), mass: p.A * 7.85e-3 });

export function makeI(name: string, series: Series, h: number, b: number, tw: number, tf: number, r: number): Profile {
  const hw = h - 2 * tf, a = CA * r * r;
  const zf = hw / 2 - CX * r, yf = tw / 2 + CX * r; // pyöristyksen painopiste
  const A = 2 * b * tf + hw * tw + 4 * a;
  const Iy = (b * h ** 3 - (b - tw) * hw ** 3) / 12 + 4 * (CI * r ** 4 + a * zf * zf);
  const Iz = (2 * tf * b ** 3 + hw * tw ** 3) / 12 + 4 * (CI * r ** 4 + a * yf * yf);
  const D = ((r + tw / 2) ** 2 + (r + tf) ** 2 - r * r) / (2 * r + tf);
  const It = (2 / 3) * (b - 0.63 * tf) * tf ** 3 + (hw * tw ** 3) / 3 + 2 * (tw / tf) * (0.145 + (0.1 * r) / tf) * D ** 4;
  return finish({
    kind: "I", name, series, forming: "rolled", h, b, tw, tf, r, tmax: Math.max(tw, tf), A, Iy, Iz,
    Wely: Iy / (h / 2), Welz: Iz / (b / 2),
    Wply: b * tf * (h - tf) + (tw * hw * hw) / 4 + 4 * a * zf,
    Wplz: (tf * b * b) / 2 + (hw * tw * tw) / 4 + 4 * a * yf,
    It, Iw: (tf * b ** 3 * (h - tf) ** 2) / 24,
    Avz: Math.max(A - 2 * b * tf + (tw + 2 * r) * tf, hw * tw), // 6.2.6(3)a, η = 1,0
    Avy: 2 * b * tf,
  });
}

/** Suorakaideputki; h = korkeus (z-suunta), b = leveys. Pyöristykset EN 10219-2 / EN 10210-2 laskentasäteistä. */
export function makeRHS(h: number, b: number, t: number, forming: "cold" | "hot" = "cold"): Profile {
  const [ro, ri] = forming === "hot" ? [1.5 * t, t] : t <= 6 ? [2 * t, t] : t <= 10 ? [2.5 * t, 1.5 * t] : [3 * t, 2 * t];
  const solid = (H: number, B: number, r: number) => {
    const a = CA * r * r, z = H / 2 - CX * r, y = B / 2 - CX * r;
    return {
      A: B * H - 4 * a,
      Iy: (B * H ** 3) / 12 - 4 * (CI * r ** 4 + a * z * z), Iz: (H * B ** 3) / 12 - 4 * (CI * r ** 4 + a * y * y),
      Wy: (B * H * H) / 4 - 4 * a * z, Wz: (H * B * B) / 4 - 4 * a * y,
    };
  };
  const o = solid(h, b, ro), i = solid(h - 2 * t, b - 2 * t, ri);
  const A = o.A - i.A, Iy = o.Iy - i.Iy, Iz = o.Iz - i.Iz;
  const rc = (ro + ri) / 2, u = 2 * (h - t + b - t) - 2 * rc * (4 - Math.PI), Ah = (h - t) * (b - t) - rc * rc * (4 - Math.PI);
  const n = (x: number) => String(x).replace(".", ",");
  return finish({
    kind: "RHS", name: `${n(h)}x${n(b)}x${n(t)}`, series: h === b ? "SHS" : "RHS", forming, h, b, tw: t, tf: t, r: ro, tmax: t, A, Iy, Iz,
    Wely: Iy / (h / 2), Welz: Iz / (b / 2), Wply: o.Wy - i.Wy, Wplz: o.Wz - i.Wz,
    It: (t ** 3 * u) / 3 + (4 * Ah * Ah * t) / u, Iw: 0,
    Avz: (A * h) / (b + h), Avy: (A * b) / (b + h),
  });
}

export function makeCHS(d: number, t: number, forming: "cold" | "hot" = "cold"): Profile {
  const di = d - 2 * t, A = (Math.PI / 4) * (d * d - di * di), I = (Math.PI / 64) * (d ** 4 - di ** 4);
  const Wpl = (d ** 3 - di ** 3) / 6, n = (x: number) => String(x).replace(".", ",");
  return finish({
    kind: "CHS", name: `${n(d)}x${n(t)}`, series: "CHS", forming, h: d, b: d, tw: t, tf: t, r: 0, tmax: t, A, Iy: I, Iz: I,
    Wely: (2 * I) / d, Welz: (2 * I) / d, Wply: Wpl, Wplz: Wpl, It: 2 * I, Iw: 0, Avz: (2 * A) / Math.PI, Avy: (2 * A) / Math.PI,
  });
}

/** Nimellismitat [koko, h, b, tw, tf, r]. */
const DIM: Record<Series, number[][]> = {
  IPE: [
    [80, 80, 46, 3.8, 5.2, 5], [100, 100, 55, 4.1, 5.7, 7], [120, 120, 64, 4.4, 6.3, 7], [140, 140, 73, 4.7, 6.9, 7],
    [160, 160, 82, 5, 7.4, 9], [180, 180, 91, 5.3, 8, 9], [200, 200, 100, 5.6, 8.5, 12], [220, 220, 110, 5.9, 9.2, 12],
    [240, 240, 120, 6.2, 9.8, 15], [270, 270, 135, 6.6, 10.2, 15], [300, 300, 150, 7.1, 10.7, 15], [330, 330, 160, 7.5, 11.5, 18],
    [360, 360, 170, 8, 12.7, 18], [400, 400, 180, 8.6, 13.5, 21], [450, 450, 190, 9.4, 14.6, 21], [500, 500, 200, 10.2, 16, 21],
    [550, 550, 210, 11.1, 17.2, 24], [600, 600, 220, 12, 19, 24],
  ],
  HEA: [
    [100, 96, 100, 5, 8, 12], [120, 114, 120, 5, 8, 12], [140, 133, 140, 5.5, 8.5, 12], [160, 152, 160, 6, 9, 15],
    [180, 171, 180, 6, 9.5, 15], [200, 190, 200, 6.5, 10, 18], [220, 210, 220, 7, 11, 18], [240, 230, 240, 7.5, 12, 21],
    [260, 250, 260, 7.5, 12.5, 24], [280, 270, 280, 8, 13, 24], [300, 290, 300, 8.5, 14, 27], [320, 310, 300, 9, 15.5, 27],
    [340, 330, 300, 9.5, 16.5, 27], [360, 350, 300, 10, 17.5, 27], [400, 390, 300, 11, 19, 27], [450, 440, 300, 11.5, 21, 27],
    [500, 490, 300, 12, 23, 27], [550, 540, 300, 12.5, 24, 27], [600, 590, 300, 13, 25, 27], [650, 640, 300, 13.5, 26, 27],
    [700, 690, 300, 14.5, 27, 27], [800, 790, 300, 15, 28, 30], [900, 890, 300, 16, 30, 30], [1000, 990, 300, 16.5, 31, 30],
  ],
  HEB: [
    [100, 100, 100, 6, 10, 12], [120, 120, 120, 6.5, 11, 12], [140, 140, 140, 7, 12, 12], [160, 160, 160, 8, 13, 15],
    [180, 180, 180, 8.5, 14, 15], [200, 200, 200, 9, 15, 18], [220, 220, 220, 9.5, 16, 18], [240, 240, 240, 10, 17, 21],
    [260, 260, 260, 10, 17.5, 24], [280, 280, 280, 10.5, 18, 24], [300, 300, 300, 11, 19, 27], [320, 320, 300, 11.5, 20.5, 27],
    [340, 340, 300, 12, 21.5, 27], [360, 360, 300, 12.5, 22.5, 27], [400, 400, 300, 13.5, 24, 27], [450, 450, 300, 14, 26, 27],
    [500, 500, 300, 14.5, 28, 27], [550, 550, 300, 15, 29, 27], [600, 600, 300, 15.5, 30, 27], [650, 650, 300, 16, 31, 27],
    [700, 700, 300, 17, 32, 27], [800, 800, 300, 17.5, 33, 30], [900, 900, 300, 18.5, 35, 30], [1000, 1000, 300, 19, 36, 30],
  ],
  HEM: [
    [100, 120, 106, 12, 20, 12], [120, 140, 126, 12.5, 21, 12], [140, 160, 146, 13, 22, 12], [160, 180, 166, 14, 23, 15],
    [180, 200, 186, 14.5, 24, 15], [200, 220, 206, 15, 25, 18], [220, 240, 226, 15.5, 26, 18], [240, 270, 248, 18, 32, 21],
    [260, 290, 268, 18, 32.5, 24], [280, 310, 288, 18.5, 33, 24], [300, 340, 310, 21, 39, 27], [320, 359, 309, 21, 40, 27],
    [340, 377, 309, 21, 40, 27], [360, 395, 308, 21, 40, 27], [400, 432, 307, 21, 40, 27], [450, 478, 307, 21, 40, 27],
    [500, 524, 306, 21, 40, 27], [550, 572, 306, 21, 40, 27], [600, 620, 305, 21, 40, 27], [650, 668, 305, 21, 40, 27],
    [700, 716, 304, 21, 40, 27], [800, 814, 303, 21, 40, 30], [900, 910, 302, 21, 40, 30], [1000, 1008, 302, 21, 40, 30],
  ],
};

export const I_SERIES = Object.keys(DIM) as Series[];
export const I_PROFILES: Profile[] = I_SERIES.flatMap((s) => DIM[s].map(([n, h, b, tw, tf, r]) => makeI(`${s} ${n}`, s, h, b, tw, tf, r)));

// Tavallisia putkikokoja. Saatavuus tarkistetaan toimittajalta; muut koot makeRHS- ja makeCHS-funktioilla.
const T = (s: string) => s.split(" ").map(Number);
export const SHS_SIZES: [number, number[]][] = [
  [40, T("2 2.5 3 4")], [50, T("2 2.5 3 4 5")], [60, T("2 2.5 3 4 5 6")], [70, T("3 4 5 6")], [80, T("3 4 5 6 8")], [90, T("3 4 5 6 8")],
  [100, T("3 4 5 6 8 10")], [110, T("4 5 6 8")], [120, T("4 5 6 8 10")], [140, T("4 5 6 8 10")], [150, T("4 5 6 8 10 12.5")], [160, T("5 6 8 10 12.5")],
  [180, T("5 6 8 10 12.5")], [200, T("5 6 8 10 12.5")], [220, T("6 8 10 12.5")], [250, T("6 8 10 12.5")], [300, T("8 10 12.5")],
  [350, T("10 12.5")], [400, T("10 12.5")],
];
export const RHS_SIZES: [number, number, number[]][] = [
  [50, 30, T("2 2.5 3 4")], [60, 40, T("2 2.5 3 4")], [80, 40, T("2 2.5 3 4 5")], [80, 60, T("3 4 5")], [100, 50, T("3 4 5 6")], [100, 60, T("3 4 5 6")],
  [100, 80, T("3 4 5 6")], [120, 60, T("3 4 5 6 8")], [120, 80, T("3 4 5 6 8 10")], [140, 80, T("4 5 6 8")], [150, 100, T("4 5 6 8 10")],
  [160, 80, T("4 5 6 8 10")], [180, 100, T("4 5 6 8 10")], [200, 100, T("4 5 6 8 10")], [200, 120, T("5 6 8 10")], [250, 100, T("6 8 10")],
  [250, 150, T("6 8 10 12.5")], [300, 100, T("6 8 10")], [300, 150, T("6 8 10 12.5")], [300, 200, T("6 8 10 12.5")], [400, 200, T("8 10 12.5")],
];
export const CHS_SIZES: [number, number[]][] = [
  [33.7, T("2 2.6 3.2")], [42.4, T("2 2.6 3.2")], [48.3, T("2 2.6 3.2 4")], [60.3, T("2.5 3 4 5")], [76.1, T("2.9 3.6 4 5")],
  [88.9, T("3.2 4 5 6.3")], [101.6, T("3.6 5 6.3")], [114.3, T("3.6 5 6.3 8")], [139.7, T("4 5 6.3 8 10")], [168.3, T("4.5 5 6.3 8 10")],
  [219.1, T("6.3 8 10 12.5")], [273, T("6.3 8 10 12.5")], [323.9, T("6.3 8 10 12.5")], [355.6, T("8 10 12.5")], [406.4, T("8 10 12.5")],
  [457, T("8 10 12.5")], [508, T("8 10 12.5")],
];

/** Luettelon putket. Suorakaideputken pidempi sivu on h; käännä antamalla mitat makeRHS-funktiolle toisin päin. */
export function hollowProfiles(series: "SHS" | "RHS" | "CHS", forming: "cold" | "hot" = "cold"): Profile[] {
  if (series === "SHS") return SHS_SIZES.flatMap(([a, ts]) => ts.map((t) => makeRHS(a, a, t, forming)));
  if (series === "RHS") return RHS_SIZES.flatMap(([h, b, ts]) => ts.map((t) => makeRHS(h, b, t, forming)));
  return CHS_SIZES.flatMap(([d, ts]) => ts.map((t) => makeCHS(d, t, forming)));
}

export type AnySeries = Profile["series"];
export const SERIES_LABEL: Record<AnySeries, string> = {
  IPE: "IPE", HEA: "HEA", HEB: "HEB", HEM: "HEM", SHS: "Neliöputki", RHS: "Suorakaideputki", CHS: "Pyöreä putki",
};
export const profilesOf = (s: AnySeries, forming: "cold" | "hot" = "cold"): Profile[] =>
  s === "SHS" || s === "RHS" || s === "CHS" ? hollowProfiles(s, forming) : I_PROFILES.filter((p) => p.series === s);
export const findProfile = (s: AnySeries, name: string, forming: "cold" | "hot" = "cold") => profilesOf(s, forming).find((p) => p.name === name);
