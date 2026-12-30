/**
 * Rakennusmateriaalien omapainot. unit "vol" = kN/m³ (paino paksuudesta), "area" = kN/m² (valmis neliöpaino).
 * Kun lähteessä on vaihteluväli, oletus g on sen yläraja ja lo alaraja. Tuotteiden kg-arvot muunnetaan g = 9,81 m/s².
 */
export const G = 9.81;
export type Unit = "vol" | "area";
export type Source = keyof typeof SOURCES;
export interface Material { id: string; group: string; name: string; unit: Unit; g: number; lo?: number; t: number; src: Source; note?: string }

export const SOURCES = {
  en: { label: "EN 1991-1-1, liite A" },
  elem: { label: "Elementtisuunnittelu.fi", url: "https://www.elementtisuunnittelu.fi/runkorakenteet/laatat/ontelolaatat" },
  terca: { label: "Wienerberger, RT-kortti", url: "https://doczz.net/doc/7213031/rt-38497-poltetut-terca-tiilet--wienerberger-oy-ab" },
  kahi: { label: "Kahi, RT-kortti", url: "https://kivitaloinfo.fi/wp-content/uploads/2012/06/kahi-rt-kortti.pdf" },
  leca: { label: "Leca Lex -harkko", url: "https://www.k-rauta.fi/tuote/harkko-leca-lex-uh-150-150x498x195mm/6430081480158" },
  hh: { label: "H+H Siporex", url: "https://edge.sitecorecloud.io/hnhinternational-2bb7370b/media/sites/hplushse/documents/tuoteluettelo.pdf" },
  kerto: { label: "Kerto-käsikirja", url: "https://www.metsagroup.com/globalassets/metsa-wood/attachments/kerto-lvl-manual/fi/kerto-kasikirja-lvl-mekaaniset-ominaisuudet.pdf" },
  hunton: { label: "Hunton", url: "https://hunton.fi/tuotteet/seina/hunton-tuulensuojalevy/" },
  gn: { label: "Gyproc GN 13", url: "https://www.k-rauta.fi/tuote/kipsilevy-gyproc-gn-13-reunaohennettu/31952269" },
  gek: { label: "Gyproc GEK 13", url: "https://www.k-rauta.fi/tuote/kipsilevy-gyproc-gek13-1200x2520-40kpl/6438127001626" },
  gf: { label: "Gyproc GF 15", url: "https://www.gyproc.fi/documents/tuotekortti/pds-gf15protect.pdf" },
  gtx: { label: "Gyproc GTX 9", url: "https://www.k-rauta.fi/tuote/kipsilevy-gyproc-glasroc-gtx9-tuulensuojalevy/31952260" },
  cembrit: { label: "Cembrit", url: "https://www.taloon.com/media/attachments/cembrit/cementmood_asennusohje_puurankaan.pdf" },
  paroc: { label: "Paroc, kuormalaskennan tiheydet", url: "https://paroc.com/fi/documents/uploads/paroc-building-insulation-densities" },
  isover: { label: "Isover InsulSafe", url: "https://www.isover.fi/dokumentit/tuotekortti/pds-fi-isover-insulsafer-puhallusvilla.pdf" },
  eko: { label: "Ekovilla, RT-kortti", url: "https://ekovilla.com/wp-content/uploads/2022/06/RT-103456.pdf" },
  lecasora: { label: "Leca-sora", url: "https://www.leca.fi/ratkaisut/infrarakentaminen/kevytsoran-materiaaliominaisuudet" },
  katepal: { label: "Katepal 2025", url: "https://katepal.fi/wp-content/uploads/2025/04/Katepal_tuoteluettelo_2025.pdf" },
  tiili: { label: "Oulun yliopisto / Kattoliitto", url: "https://oulurepo.oulu.fi/handle/10024/52136" },
  ruukki: { label: "Ruukki, tuotekuvasto", url: "https://www.ruukki.com/docs/default-source/b2b-documents/sandwich-panels/fi_ruukki_ruukki-rakentamisen-tuotekuvasto_2023_lowres.pdf" },
  t153: { label: "Ruukki T153", url: "https://www.ruukki.com/docs/default-source/system-products-pdfs/suomi-ruukki/kantava-poimulevy-t153-40l-840-fi.pdf" },
  arvio: { label: "Arvio, tarkista tuotteesta" },
  oma: { label: "Oma arvo" },
} as const satisfies Record<string, { label: string; url?: string }>;

type Row = [id: string, name: string, g: number, t: number, src: Source, lo?: number, note?: string];
const r2 = (x: number) => Math.round(x * 100) / 100, r3 = (x: number) => Math.round(x * 1000) / 1000;
const vol = (group: string, rows: Row[]) => rows.map(([id, name, g, t, src, lo, note]): Material => ({ id, group, name, unit: "vol", g, t, src, lo, note }));
/** Tiheys kg/m³ → kN/m³ */
const dens = (group: string, rows: Row[]) => vol(group, rows.map(([id, n, g, t, s, lo, note]) => [id, n, r2((g * G) / 1000), t, s, lo && r2((lo * G) / 1000), note]));
const area = (group: string, rows: Row[]) => vol(group, rows).map((m): Material => ({ ...m, unit: "area" }));
/** Neliöpaino kg/m² → kN/m² */
const kgm2 = (group: string, rows: Row[]) => area(group, rows.map(([id, n, g, t, s, lo, note]) => [id, n, r3((g * G) / 1000), t, s, lo && r3((lo * G) / 1000), note]));

const BET = "Betoni ja laasti", ONT = "Ontelolaatat saumattuna", MUU = "Muuraus ja kivi", PUU = "Puu", LEV = "Rakennuslevyt", ERI = "Lämmöneristeet",
  KAT = "Vesikate", LAT = "Lattia ja sisäpinnat", MET = "Metalli ja lasi", TAY = "Täytöt ja päällysteet";

export const MATERIALS: Material[] = [
  ...vol(BET, [
    ["tb", "Teräsbetoni", 25, 200, "en"], ["bet", "Betoni, raudoittamaton", 24, 100, "en"],
    ["lc10", "Kevytbetoni LC1,0", 10, 100, "en", 9, "Raudoitettuna +1 kN/m³"], ["lc12", "Kevytbetoni LC1,2", 12, 100, "en", 10, "Raudoitettuna +1 kN/m³"],
    ["lc14", "Kevytbetoni LC1,4", 14, 100, "en", 12, "Raudoitettuna +1 kN/m³"], ["lc16", "Kevytbetoni LC1,6", 16, 100, "en", 14, "Raudoitettuna +1 kN/m³"],
    ["lc18", "Kevytbetoni LC1,8", 18, 100, "en", 16, "Raudoitettuna +1 kN/m³"], ["lc20", "Kevytbetoni LC2,0", 20, 100, "en", 18, "Raudoitettuna +1 kN/m³"],
    ["sem", "Sementtilaasti, tasoite", 23, 30, "en", 19], ["ks", "Kalkkisementtilaasti, rappaus", 20, 20, "en", 18],
    ["kalkki", "Kalkkilaasti", 18, 20, "en", 12], ["kipsi", "Kipsilaasti", 18, 10, "en", 12],
  ]),
  ...area(ONT, [
    ["o15", "Ontelolaatta O15 (150 mm)", 2.4, 150, "elem"], ["o20", "Ontelolaatta O20 (200 mm)", 2.8, 200, "elem"], ["o27", "Ontelolaatta O27 (265 mm)", 3.8, 265, "elem"],
    ["o32", "Ontelolaatta O32 (320 mm)", 4.2, 320, "elem"], ["o37", "Ontelolaatta O37 (370 mm)", 5.1, 370, "elem"], ["o40", "Ontelolaatta O40 (400 mm)", 4.65, 400, "elem"],
    ["o50", "Ontelolaatta O50 (500 mm)", 6.5, 500, "elem"],
  ]),
  ...vol(MUU, [
    ["reika", "Reikätiilimuuraus", 17, 130, "terca", 13, "Tiilen tiheys 1200–1700 kg/m³, laastia 15 % tilavuudesta"],
    ["tays", "Täystiilimuuraus", 19.6, 130, "terca", 18, "Tiilen tiheys 1800–2000 kg/m³, laastia 15 % tilavuudesta"],
    ["kahi", "Kalkkihiekkatiilimuuraus", 18, 130, "kahi", 14, "Tiilen tiheys 1410–1800 kg/m³, laasti mukana"],
    ["leca", "Kevytsoraharkko 3/700", 8, 150, "leca", 7, "Harkon kuivatiheys 700 kg/m³, lisätty laasti ja kosteus arviona"],
    ["sip535", "Kevytbetoniharkko (Siporex) 535", 5.8, 150, "hh", 5.2, "Alaraja kuivatiheydestä, oletukseen lisätty 10 % kosteusvaraa"],
    ["sip375", "Kevytbetoniharkko (Siporex) 375", 4.1, 300, "hh", 3.7, "Alaraja kuivatiheydestä, oletukseen lisätty 10 % kosteusvaraa"],
    ["graniitti", "Graniitti", 30, 30, "en", 27], ["gneissi", "Gneissi", 30, 30, "en"], ["basaltti", "Basaltti, diabaasi, gabro", 31, 30, "en", 27],
    ["kalkkikivi", "Kalkkikivi, tiivis", 29, 30, "en", 20], ["hiekkakivi", "Hiekkakivi", 27, 30, "en", 21], ["liuske", "Liuskekivi", 28, 20, "en"],
  ]),
  ...vol(PUU, [
    ["c18", "Sahatavara C18", 3.8, 198, "en"], ["c24", "Sahatavara C24", 4.2, 198, "en"], ["c30", "Sahatavara C30", 4.6, 198, "en"],
    ["puu5", "Sahatavara, varovainen arvo", 5, 198, "arvio", 4.2, "Kosteampi puu ja kiinnikkeet"], ["d30", "Lehtipuu D30", 6.4, 20, "en"], ["d40", "Lehtipuu D40", 7, 20, "en"],
    ["gl28c", "Liimapuu GL28c", 3.7, 315, "en"], ["gl32c", "Liimapuu GL32c", 4, 315, "en"], ["gl32h", "Liimapuu GL32h", 4.2, 315, "en"],
    ["clt", "CLT", 5, 120, "arvio"],
  ]),
  ...dens(PUU, [["kerto", "Kerto-S ja Kerto-Q", 510, 45, "kerto"], ["kertot", "Kerto-T", 440, 39, "kerto"]]),
  ...area(PUU, [["ristikko", "Naulalevyristikko, k 900", 0.15, 0, "arvio", undefined, "Pysyy vaakaneliötä kohden; vaihtelee jännevälin mukaan"]]),
  ...kgm2(LEV, [
    ["gn13", "Kipsilevy 13 mm, normaali", 8.4, 13, "gn"], ["gek13", "Kipsilevy 13 mm, erikoiskova", 11.7, 13, "gek"],
    ["gf15", "Palokipsilevy 15 mm", 12.8, 15, "gf"], ["gtx9", "Tuulensuojakipsilevy 9 mm", 7.8, 9.5, "gtx"],
  ]),
  ...vol(LEV, [
    ["havu", "Havuvaneri", 5, 18, "en"], ["koivu", "Koivuvaneri", 7, 18, "en"], ["rima", "Rimalevy", 4.5, 19, "en"], ["osb", "OSB-levy", 7, 18, "en"],
    ["lastu", "Lastulevy", 8, 22, "en", 7], ["semlastu", "Sementtilastulevy", 12, 12, "en"], ["mdf", "MDF-levy", 8, 12, "en"],
    ["kova", "Kova kuitulevy", 10, 3, "en"], ["huoko", "Huokoinen kuitulevy", 4, 12, "en"],
  ]),
  ...dens(LEV, [["hunton", "Tuulensuojakuitulevy", 235, 25, "hunton"], ["kuitus", "Kuitusementtilevy", 1700, 8, "cembrit", 1500, "Kuivatiheys"]]),
  ...dens(ERI, [
    ["kvpehmea", "Kivivilla, pehmeä runkovilla", 45, 200, "paroc", 26], ["kvelem", "Kivivilla, betonielementti", 85, 200, "paroc", 50],
    ["kvjulk", "Kivivilla, tuulensuoja ja julkisivu", 150, 50, "paroc", 63], ["kvkatto", "Kivivilla, kattolevy", 125, 200, "paroc", undefined, "Enimmäistiheys, ROS 30"],
    ["kvpinta", "Kivivilla, kova katon pintalevy", 250, 20, "paroc", undefined, "Enimmäistiheys, ROB 80"],
    ["lasiv", "Lasivillalevy", 25, 200, "arvio", 15], ["lasip", "Lasivilla, puhallettu", 23, 400, "isover", 16], ["sellu", "Selluvilla, puhallettu", 35, 400, "eko", 30],
    ["eps", "EPS", 30, 100, "arvio", 15], ["xps", "XPS", 45, 100, "arvio", 30], ["pir", "PIR/PUR", 45, 100, "arvio", 30],
  ]),
  ...vol(ERI, [["solulasi", "Solulasi", 1.4, 100, "en"]]),
  ...kgm2(KAT, [
    ["btiili", "Betonikattotiili", 45, 0, "tiili", 40], ["stiili", "Savikattotiili", 45, 0, "arvio", 35],
    ["lukko", "Lukkosaumakate, teräs", 5.2, 0, "ruukki"], ["muoto", "Muotokate, teräs 0,6 mm", 5.6, 0, "ruukki", 4.7, "Alaraja 0,5 mm:n levylle"],
    ["klaatta", "Bitumikattolaatta", 8.8, 3, "katepal", 8.2], ["pkermi", "Pintakermi K-PS 170/5000", 6, 5, "katepal", 5.6], ["akermi", "Aluskermi", 3.3, 3, "katepal", 2],
    ["t45", "Poimulevy T45, 0,7 mm", 7.6, 45, "ruukki"], ["t15307", "Poimulevy T153, 0,7 mm", 9.81, 153, "t153"],
    ["t15310", "Poimulevy T153, 1,0 mm", 14.02, 153, "t153"], ["t15312", "Poimulevy T153, 1,2 mm", 16.82, 153, "t153"],
  ]),
  ...vol(LAT, [["laatta", "Keraaminen laatta ja kiinnityslaasti", 23, 15, "arvio"], ["parketti", "Parketti", 7, 14, "arvio"]]),
  ...area(LAT, [["mmatto", "Muovimatto", 0.03, 2, "arvio"], ["tate", "Kevyt alakatto ja talotekniikka", 0.3, 0, "arvio"]]),
  ...vol(MET, [
    ["teras", "Teräs", 78.5, 10, "en", 77], ["alu", "Alumiini", 27, 3, "en"], ["kupari", "Kupari", 89, 0.6, "en", 87], ["sinkki", "Sinkki", 72, 0.7, "en", 71],
    ["lyijy", "Lyijy", 114, 2, "en", 112], ["valurauta", "Valurauta", 72.5, 10, "en", 71], ["lasi", "Lasi", 25, 8, "en"], ["akryyli", "Akryylilevy", 12, 5, "en"],
  ]),
  ...vol(TAY, [
    ["hiekka", "Hiekka", 19, 100, "en", 14], ["sora", "Sora ja hiekka", 20, 100, "en", 15], ["murske", "Murske, tiivistetty", 19.5, 200, "en", 18.5],
    ["ksora", "Kevytsora 4–32 mm", 4, 300, "lecasora", 3, "Alaraja irtokuivalle"], ["asf", "Asfalttibetoni", 25, 50, "en", 24], ["vasf", "Mastiksiasfaltti", 22, 25, "en", 18], ["vesi", "Vesi", 10, 100, "en"],
  ]),
  { id: "omav", group: "Oma materiaali", name: "Oma materiaali, kN/m³", unit: "vol", g: 10, t: 100, src: "oma" },
  { id: "omaa", group: "Oma materiaali", name: "Oma neliöpaino, kN/m²", unit: "area", g: 0.5, t: 0, src: "oma" },
];
export const GROUPS = [...new Set(MATERIALS.map((m) => m.group))];
const BY_ID = new Map(MATERIALS.map((m) => [m.id, m]));
export const material = (id: string) => BY_ID.get(id);
