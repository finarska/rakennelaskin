/** Lämmönjohtavuudet W/(mK). Rakennusaineet EN ISO 10456, eristeet tyypillisiä tuotearvoja (suunnittelussa käytetään tuotteen λU-arvoa). */
export type Group = "eriste" | "betoni" | "puu" | "tiili" | "levy" | "muu";
const M = {
  eps: ["EPS-eriste", 0.036, "eriste"], epsg: ["Grafiitti-EPS", 0.031, "eriste"], xps: ["XPS-eriste", 0.037, "eriste"],
  pir: ["PIR-eriste", 0.022, "eriste"], fenoli: ["Fenolieriste", 0.021, "eriste"], villa: ["Mineraalivilla", 0.036, "eriste"],
  tuulivilla: ["Tuulensuojavilla", 0.033, "eriste"], kattovilla: ["Kova kattovilla", 0.037, "eriste"], puhallus: ["Puhallusvilla", 0.041, "eriste"],
  sellu: ["Puhallettu selluvilla", 0.04, "eriste"], puukuitu: ["Huokoinen puukuitulevy", 0.05, "eriste"],
  betoni: ["Betoni", 2.0, "betoni"], tb: ["Teräsbetoni", 2.3, "betoni"], ontelo: ["Ontelolaatta", 2.0, "betoni"], tasoite: ["Laasti tai rappaus", 1.0, "betoni"],
  puu: ["Havupuu", 0.13, "puu"], clt: ["CLT tai hirsi", 0.13, "puu"], vaneri: ["Havuvaneri", 0.13, "puu"], osb: ["OSB-levy", 0.13, "puu"], lastu: ["Lastulevy", 0.14, "puu"],
  tiili: ["Poltettu tiili", 0.7, "tiili"], kipsi: ["Kipsilevy", 0.25, "levy"], kermi: ["Bitumikermi", 0.23, "muu"],
  muu: ["Muu aine", 0.1, "muu"],
} as const satisfies Record<string, readonly [string, number, Group]>;
export type MaterialId = keyof typeof M;
export const MATERIALS = Object.fromEntries(Object.entries(M).map(([id, [name, l, group]]) => [id, { name, l, group }])) as Record<MaterialId, { name: string; l: number; group: Group }>;
export const WOOD = 0.13;
