"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AS } from "@/lib/putkiuloke/anchors";
import { CAST_PLATES, findPlate, plateName, plateSize } from "@/lib/putkiuloke/plates";
import { DEFAULT_INPUT, design, firstPlate, keepAxis, tubeOf, withPlate, validate, type CantileverInput, type LoadLine, type ProfileSeries } from "@/lib/putkiuloke/design";
import { search, type Family, type Fixing } from "@/lib/putkiuloke/search";
import { LOAD_TYPES, type LoadType } from "@/lib/seina/loads";
import { CONCRETES } from "@/lib/seina/materials";
import { STEELS, type Steel } from "@/lib/teras/materials";
import { I_SERIES, profilesOf, SERIES_LABEL } from "@/lib/teras/profiles";
import { Field, Num, Select } from "../seina/fields";
import { SideView, Sub } from "./figures";

const KEY = "rakennelaskin.putkiuloke.v2";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) && u < 100 ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: T[]) => a.map((x) => [x, x] as const);
const ANCHOR_D = Object.keys(AS);
const SERIES: ProfileSeries[] = ["SHS", "RHS", ...I_SERIES];
const FIRST: Record<ProfileSeries, string> = { SHS: "100x100x5", RHS: "100x60x4", IPE: "IPE 100", HEA: "HEA 100", HEB: "HEB 100", HEM: "HEM 100" };

type NumKey = { [K in keyof CantileverInput]: CantileverInput[K] extends number ? K : never }[Exclude<keyof CantileverInput, "cast">] & keyof CantileverInput;

/** Tallennetun syötteen tarkistus: valintakenttien arvojen pitää löytyä luetteloista. */
function valid(i: CantileverInput) {
  const steel = [i.tubeGrade, i.plateGrade].every((g) => STEELS.includes(g));
  return steel && i.concrete in CONCRETES && i.da in AS && SERIES.includes(i.series) && (i.attach === "bolt" || i.attach === "cast")
    && Array.isArray(i.loads) && i.loads.every((l) => l && l.type in LOAD_TYPES) && !validate(i).length;
}

/** Lähtötiedot, joita haku ei muuta: vain niiden pitää olla kelvollisia ennen hakua. */
const pickGiven = (i: CantileverInput): Partial<CantileverInput> => {
  const { series, tube, flat, aw, hb, bb, tb, s1, s2, ds, hefS, attach, castPlate, turned, ...given } = i;
  void [series, tube, flat, aw, hb, bb, tb, s1, s2, ds, hefS, attach, castPlate, turned];
  return { ...given, ...(given.da > 16 ? { hb: 300, bb: 300, s1: 220, s2: 220 } : {}) };
};

export default function CantileverCalculator() {
  const [name, setName] = useState("U1");
  const [i, setI] = useState<CantileverInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);
  const [family, setFamily] = useState<Family>("all");
  const [fixing, setFixing] = useState<Fixing>("auto");
  const [note, setNote] = useState("");
  const [before, setBefore] = useState<CantileverInput | null>(null);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input) {
        let merged = { ...DEFAULT_INPUT, ...s.input } as CantileverInput;
        // Vanha tallennus, jossa kiinnityslevyn mitat annettiin vapaasti: tilalle luettelon levy.
        if (merged.attach === "cast" && !s.input.castPlate) merged = withPlate(merged, firstPlate(merged, false), false);
        if (valid(merged)) { setI(merged); setName(String(s.name ?? "U1")); }
      }
    } catch { /* viallinen tallennus ohitetaan */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ name, input: i })); } catch { /* tallennus ei käytössä */ }
  }, [i, name, loaded]);

  const r = useMemo(() => design(i), [i]);
  const set = <K extends keyof CantileverInput>(k: K) => (v: CantileverInput[K]) => { setNote(""); setI((p) => ({ ...p, [k]: v })); };
  const setLoad = (k: number, p: Partial<LoadLine>) => { setNote(""); setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p } : l)) })); };
  const num = (k: NumKey, label: string, unit?: string, shown: ReactNode = label) =>
    <Field label={shown} unit={unit}><Num label={label} value={i[k]} onChange={set(k) as (v: number) => void} /></Field>;
  const steel = (k: "tubeGrade" | "plateGrade", label: string) =>
    <Field label={label}><Select<Steel> label={label} value={i[k]} onChange={set(k)} options={opts(STEELS)} /></Field>;
  const setSeries = (series: ProfileSeries) => { setNote(""); setI((p) => ({ ...p, series, tube: FIRST[series], flat: false })); };

  // Pohjalevyn mitat palautetaan, kun kiinnityslevystä vaihdetaan takaisin ankkureihin.
  const bolt = useRef<Pick<CantileverInput, "hb" | "bb" | "tb" | "s1" | "s2" | "plateGrade">>(DEFAULT_INPUT);
  const kind = i.attach === "bolt" ? "bolt" as const : findPlate(i.castPlate)?.strong ? "strong" as const : "cast" as const;
  const setKind = (k: "bolt" | "cast" | "strong") => {
    if (k === kind) return;
    setNote("");
    if (kind === "bolt") bolt.current = i;
    if (k === "bolt") { const { hb, bb, tb, s1, s2, plateGrade } = bolt.current; setI({ ...i, attach: "bolt", hb, bb, tb, plateGrade, ...keepAxis(i, s1, s2) }); }
    else setI(withPlate(i, firstPlate(i, k === "strong"), false));
  };
  const setPlate = (id: string, turned: boolean) => { setNote(""); setI(withPlate(i, findPlate(id)!, turned)); };

  const onSearch = () => {
    const blocking = validate({ ...DEFAULT_INPUT, ...pickGiven(i) });
    if (blocking.length) return setNote(`Haku ei onnistu: ${blocking[0]}`);
    const s = search(i, { family, fixing });
    if (s.found) {
      const n = s.found, plate = `${f(n.hb)} × ${f(n.bb)} × ${f(n.tb)} mm`;
      setBefore(i); setI(n);
      return setNote(`Kevein riittävä: ${n.series === "SHS" || n.series === "RHS" ? `${SERIES_LABEL[n.series].toLowerCase()} ` : ""}${n.tube}, hitsi a ${f(n.aw)} mm, ${n.attach === "cast" ? `${plateName(findPlate(n.castPlate)!)}${n.turned ? ", pidempi sivu vaakaan" : ""}` : `pohjalevy ${plate} ja annetut ankkurit`}. Terästä ${f(s.mass, 1)} kg.${s.switched ? " Annetut ankkurit eivät riittäneet, joten kiinnitys vaihtui betoniin valettuun kiinnityslevyyn." : ""}`);
    }
    if (s.reason === "profile") return setNote("Mikään valituista profiileista ei riitä. Laajenna profiilien valintaa, valitse lujempi teräs tai lyhennä uloketta.");
    const Fk = i.loads.reduce((t, l) => t + l.F, 0), share = Math.floor(s.share * 100);
    // Kuva ja tarkistukset näyttävät kokeillun kiinnityslevyn, vaikka se ei kestä.
    const shown = s.tried ?? (fixing !== "bolt" ? withPlate(i, firstPlate(i, fixing === "strong"), false) : null);
    if (shown) { setBefore(i); setI(shown); }
    setNote(`Kiinnitys betoniin ei riitä millään kokeillulla levyllä, vaikka profiili riittäisi. ${s.tried ? "Kuvassa on paras kokeiltu kiinnityslevy, joka ei kestä koko kuormaa. " : ""}${fixing !== "bolt" && i.hc < 240 ? "Kiinnityslevy Strong vaatii vähintään 240 mm paksun betonin. " : ""}${share > 0 ? `Nykyisillä reunaetäisyyksillä kiinnitys kestää noin ${share} % kuormasta${i.loads.length === 1 && Fk !== 0 ? ` eli ${f(Math.floor(Math.abs(Fk) * share / 10) / 10, 1)} kN` : ""}.` : ""} ${s.edgeNeeded
      ? `Ratkaisu löytyy, jos ulokkeen akselilta on betonin yläreunaan vähintään ${f(s.edgeNeeded.up)} mm, alareunaan ${f(s.edgeNeeded.down)} mm ja sivureunoihin ${f(s.edgeNeeded.side)} mm. Jos betoni jatkuu merkittyjen reunojen yli, korjaa reunaetäisyydet.`
      : fixing === "bolt" ? "Kokeile kiinnityslevyä tai vahvempia ankkureita." : fixing === "cast" ? "Kokeile Kiinnityslevy Strongia." : "Paksumpi seinä, lujempi betoni tai tiheämpi kannakeväli auttaa."}`);
  };

  const v = r.values, tube = tubeOf(i), cp = i.attach === "cast" ? findPlate(i.castPlate) : undefined;
  return (
    <main className="calc">
      <div className="head">
        <h1>Teräsputkiuloke <span>SFS-EN 1993-1-1, 1993-1-8 ja 1992-4 + Suomen kansalliset liitteet</span></h1>
        <div className="actions">
          <button onClick={() => { setI(DEFAULT_INPUT); setName("U1"); setNote(""); setBefore(null); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset className="loads">
            <legend>Kuorma ulokkeen päässä</legend>
            <div className="scroll">
              <table className="beam-loads uloke-loads">
                <thead>
                  <tr><th>Nimi</th><th>Tyyppi</th><th>Pysty F<small>kN/kannake</small></th><th>Vaaka H<small>kN/kannake</small></th><th><span className="sr">Poista</span></th></tr>
                </thead>
                <tbody>
                  {i.loads.map((l, k) => (
                    <tr key={k}>
                      <td><input aria-label={`Kuorman ${k + 1} nimi`} value={l.name} onChange={(e) => setLoad(k, { name: e.target.value })} /></td>
                      <td><Select<LoadType> label={`Kuorman ${k + 1} tyyppi`} value={l.type} onChange={(type) => setLoad(k, { type })} options={(Object.keys(LOAD_TYPES) as LoadType[]).map((t) => [t, LOAD_TYPES[t].label] as const)} /></td>
                      {([["F", "pystykuorma"], ["H", "vaakavoima"]] as const).map(([c, t]) => (
                        <td key={c}><Num label={`Kuorman ${k + 1} ${t}`} value={l[c]} onChange={(x) => setLoad(k, { [c]: x })} /></td>
                      ))}
                      <td><button className="del" aria-label={`Poista kuorma ${l.name}`} onClick={() => setI((s) => ({ ...s, loads: s.loads.filter((_, n) => n !== k) }))}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="add" disabled={i.loads.length >= 8} onClick={() => setI((s) => ({ ...s, loads: [...s.loads, { name: "Kuorma", type: "G", F: 0, H: 0 }] }))}>Lisää kuorma</button>
            <p className="hint">Anna ominaiskuormat yhtä kannaketta kohti. Alaspäin ja ulospäin vaikuttava kuorma on positiivinen. Betonisokkelin kuorma on 25 kN/m³ · leveys · korkeus · kannakeväli. Esimerkiksi 120 × 800 mm sokkeli ja 2 m kannakeväli antavat 4,8 kN. Teräsosien omapaino lisätään automaattisesti.</p>
            <div className="uloke-place">
              {num("d", "Kuorman etäisyys ulokkeen päästä", "mm")}
              {num("ss", "Kuorman tukipituus", "mm")}
            </div>
          </fieldset>

          <fieldset>
            <legend>Pienin riittävä ratkaisu</legend>
            <Field label="Kokeiltavat profiilit"><Select<Family> label="Kokeiltavat profiilit" value={family} onChange={setFamily} options={[["all", "Kaikki"], ["tube", "Putket"], ["I", "IPE ja HE"], ["same", "Valittu sarja"]]} /></Field>
            <Field label="Kiinnitys seinään"><Select<Fixing> label="Kokeiltava kiinnitys" value={fixing} onChange={(x) => { setFixing(x); if (x !== "auto") setKind(x); }} options={[["auto", "Tarvittava"], ["bolt", "Ankkurit"], ["cast", "Kiinnityslevy"], ["strong", "Kiinnityslevy Strong"]]} /></Field>
            <div className="suggest">
              <button className="primary" onClick={onSearch}>Etsi pienin ratkaisu</button>
              {before && <button onClick={() => { setI(before); setBefore(null); setNote(""); }}>Palauta edelliset mitat</button>}
              <span role="status">{note}</span>
            </div>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Haku valitsee kevyimmän teräsmäärän: profiilin, hitsin, levyn ja ankkurien välit tai luettelon kiinnityslevyn. Tarvittava kokeilee ensin annettuja ankkureita, sitten Kiinnityslevyä ja viimeiseksi Kiinnityslevy Strongia. Kuormat, mitta L, lujuudet, betoni ja ulokkeen akselin paikka seinässä eivät muutu.</p>
          </fieldset>

          <fieldset>
            <legend>Uloke</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            {num("L", "Seinästä ulokkeen päähän L", "mm")}
            <Field label="Profiili"><Select<ProfileSeries> label="Profiilin tyyppi" value={i.series} onChange={setSeries} options={SERIES.map((x) => [x, SERIES_LABEL[x]] as const)} /></Field>
            <Field label="Koko"><Select label="Profiilin koko" value={i.tube} onChange={set("tube")} options={opts(profilesOf(i.series, i.forming).map((p) => p.name))} /></Field>
            {i.series === "RHS" && <Field label="Putken asento"><Select label="Putken asento" value={i.flat ? "l" : "p"} onChange={(x) => set("flat")(x === "l")} options={[["p", "Pystyssä"], ["l", "Lappeellaan"]]} /></Field>}
            {(i.series === "SHS" || i.series === "RHS") && <Field label="Valmistus"><Select label="Putken valmistus" value={i.forming} onChange={set("forming")} options={[["cold", "Kylmämuovattu"], ["hot", "Kuumamuovattu"]]} /></Field>}
            {steel("tubeGrade", "Profiilin teräs")}
            {num("aw", "Hitsin a-mitta", "mm")}
            <Field label="Seuraamusluokka">
              <Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => set("KFI")(Number(x))} options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} />
            </Field>
            <Field label="Taipumaraja"><Select label="Taipumaraja" value={String(i.deflLimit)} onChange={(x) => set("deflLimit")(Number(x))} options={["100", "150", "200", "250", "300", "400"].map((x) => [x, `L/${x}`] as const)} /></Field>
          </fieldset>


          <fieldset>
            <legend>Levy ja betoni</legend>
            <Field label="Kiinnitys seinään"><Select<"bolt" | "cast" | "strong"> label="Kiinnitys seinään" value={kind} onChange={(x) => { setKind(x); if (fixing !== "auto") setFixing(x); }} options={[["bolt", "Ankkurit"], ["cast", "Kiinnityslevy"], ["strong", "Kiinnityslevy Strong"]]} /></Field>
            {cp ? <>
              <Field label="Levyn koko"><Select label="Levyn koko" value={cp.id} onChange={(x) => setPlate(x, i.turned)} options={CAST_PLATES.filter((p) => p.strong === cp.strong).map((p) => [p.id, plateSize(p)] as const)} /></Field>
              {cp.B !== cp.L && <Field label="Levyn asento"><Select label="Levyn asento" value={i.turned ? "v" : "p"} onChange={(x) => setPlate(cp.id, x === "v")} options={[["p", "Pidempi sivu pystyyn"], ["v", "Pidempi sivu vaakaan"]]} /></Field>}
            </> : <>
              {num("hb", "Levyn korkeus", "mm")}
              {num("bb", "Levyn leveys", "mm")}
              {num("tb", "Levyn paksuus", "mm")}
              {steel("plateGrade", "Levyn teräs")}
            </>}
            <Field label="Betoni"><Select label="Betoni" value={i.concrete} onChange={set("concrete")} options={opts(Object.keys(CONCRETES))} /></Field>
            {num("hc", "Seinän paksuus", "mm")}
            {num("cTop", "Yläankkurista betonin reunaan", "mm")}
            {num("cBot", "Ala-ankkurista betonin reunaan", "mm")}
            {num("cSide", "Sivureuna ankkurista", "mm")}
            <Field label="Betonin tila"><Select label="Betonin tila" value={i.cracked ? "h" : "e"} onChange={(x) => set("cracked")(x === "h")} options={[["h", "Halkeillut"], ["e", "Halkeilematon"]]} /></Field>
            <Field label="Raudoitusväli"><Select label="Raudoitusväli" value={i.denseRebar ? "t" : "h"} onChange={(x) => set("denseRebar")(x === "t")} options={[["h", "150 mm tai yli"], ["t", "Alle 150 mm"]]} /></Field>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Reunaetäisyys mitataan vapaaseen betonireunaan. Jos rakenne jatkuu siihen suuntaan, esimerkiksi pilari perustukselle asti, anna etäisyydeksi 5000 mm.</p>
          </fieldset>

          <fieldset>
            <legend>{cp ? plateName(cp) : "Ankkurit, 2 × 2 kpl"}</legend>
            {cp ? <>
              <dl style={{ gridColumn: "1 / -1" }}>
                {([
                  ["Levy", `${cp.B} × ${cp.L} × ${cp.t} mm, S355J2+N`],
                  ["Tapit", `4 ø${cp.d}, ${cp.strong ? "kannallinen harjatanko B500B" : "kannallinen tappi SD1"}`],
                  ["Tappien väli pystyyn ja vaakaan", `${i.s1} ja ${i.s2} mm`],
                  ["Tehollinen syvyys", `${cp.hef} mm`],
                  ["Pelkkä veto NRd, C25/30 halkeillut", `${f(cp.NRd, cp.NRd < 100 ? 1 : 0)} kN`],
                  ["Pelkkä leikkaus VRd", `${f(cp.VRd, cp.VRd < 100 ? 1 : 0)} kN`],
                  ["Pelkkä momentti MRd tässä asennossa", `${f(i.turned ? cp.MRdB : cp.MRdL, 1)} kNm`],
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}
              </dl>
              <p className="hint" style={{ gridColumn: "1 / -1" }}>Mitat, teräkset ja taulukkokestävyydet ovat valmistajan julkaisemasta teknisestä ohjeesta. Taulukon arvot pätevät yhdelle voimalle kaukana betonin reunoista. Laskuri ottaa reunat, betonin lujuuden ja voimien yhteisvaikutuksen huomioon standardilla EN 1992-4 eikä anna levylle taulukkoa suurempaa kestävyyttä taulukon oloissa. Lisäraudoitusta ei hyödynnetä.</p>
            </> : <>
            {num("s1", "Rivien pystyväli", "mm")}
            {num("s2", "Vaakaväli", "mm")}
            <Field label="Ankkurityyppi"><Select label="Ankkurityyppi" value={i.anchor} onChange={set("anchor")} options={[["mek", "Mekaaninen"], ["kem", "Kemiallinen"]]} /></Field>
            <Field label="Ankkurikoko"><Select label="Ankkurikoko" value={String(i.da)} onChange={(x) => set("da")(Number(x))} options={ANCHOR_D.map((x) => [x, `M${x}`] as const)} /></Field>
            {num("hef", "Tehollinen syvyys hef", "mm", <>Tehollinen syvyys h<sub>ef</sub></>)}
            {num("NRks", "Teräs, veto NRk,s", "kN", <>Teräs, veto N<sub>Rk,s</sub></>)}
            {num("VRks", "Teräs, leikkaus VRk,s", "kN", <>Teräs, leikkaus V<sub>Rk,s</sub></>)}
            {i.anchor === "mek" ? num("NRkp", "Ulosveto NRk,p", "kN", <>Ulosveto N<sub>Rk,p</sub></>) : <>
              {num("tauRk", "Tartunta τRk", "MPa", <>Tartunta τ<sub>Rk</sub></>)}
              {num("tauUcr", "Tartunta halkeilematon τRk,ucr", "MPa", <>Tartunta τ<sub>Rk,ucr</sub>, C20/25</>)}
              {num("psi0sus", "Pitkäaikaiskerroin ψ0sus", undefined, <>Pitkäaikaiskerroin ψ<sup>0</sup><sub>sus</sub></>)}
            </>}
            {num("k8", "Vipumurron kerroin k8", undefined, <>Vipumurron kerroin k<sub>8</sub></>)}
            {num("gInst", "Asennusvarmuus γinst", undefined, <>Asennusvarmuus γ<sub>inst</sub></>)}
            {num("gMsN", "Teräs, veto γMs,N", undefined, <>Teräs, veto γ<sub>Ms,N</sub></>)}
            {num("gMsV", "Teräs, leikkaus γMs,V", undefined, <>Teräs, leikkaus γ<sub>Ms,V</sub></>)}
            {!i.cracked && num("ccrSp", "Halkeaminen ccr,sp", "mm", <>Halkeaminen c<sub>cr,sp</sub></>)}
            {num("hmin", "Betonin vähimmäispaksuus hmin", "mm", <>Vähimmäispaksuus h<sub>min</sub></>)}
            {num("cmin", "Vähimmäisreunaetäisyys cmin", "mm", <>Vähimmäisreuna c<sub>min</sub></>)}
            {num("smin", "Vähimmäisväli smin", "mm", <>Vähimmäisväli s<sub>min</sub></>)}
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Ankkurin arvot ovat esimerkkejä, eivät minkään tuotteen arvoja. Vaihda tilalle valitun ankkurin ETA-hyväksynnän arvot ankkuria kohti. {i.anchor === "mek" ? "Ulosveto" : "Tartuntalujuus"} annetaan valitulle betonin tilalle ja lujuudelle.</p>
            </>}
          </fieldset>
        </section>

        <section className="results" aria-label="Tulokset">
          <p className="wall-id">{name}</p>
          {r.errors.length > 0 ? (
            <div className="verdict bad"><strong>Tarkista lähtötiedot</strong><ul>{r.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
          ) : v && (
            <>
              <div className={`verdict ${r.ok ? "good" : "bad"}`}>
                <strong>{r.ok ? "Uloke kestää" : "Uloke ei täytä vaatimuksia"}</strong>
                <span>Suurin käyttöaste {pct(r.maxUtil)}. {r.ok ? (i.attach === "bolt" ? "Tulos pätee vain annetuilla ankkurin arvoilla." : "") : `Ei täyty: ${r.checks.filter((c) => !c.ok).map((c) => c.title.toLowerCase()).join("; ")}.`}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <SideView i={i} v={v} />
              <h2>Tarkistukset</h2>
              <div className="checks">
                {r.checks.map((c) => (
                  <div key={c.id} className="check">
                    <div><strong>{c.title}</strong><small>{c.clause}</small></div>
                    <div><Sub>{c.value}</Sub><br /><Sub>{c.limit}</Sub></div>
                    <div className={c.ok ? "ok" : "no"}>{c.ok ? "OK" : "Ei täyty"}{c.util !== null && <small>{pct(c.util)}</small>}</div>
                  </div>
                ))}
              </div>
              <h2>Laskennan välitulokset</h2>
              <dl>
                {([
                  ["Seinään siirtyvä momentti, murtorajatila", `${f(v.A.M / 1e6, 2)} kNm`],
                  ["Seinään siirtyvä leikkausvoima", `${f(v.A.V / 1e3, 2)} kN`],
                  ["Seinään siirtyvä vaakavoima", `${f(v.A.H / 1e3, 2)} kN`],
                  ["Momentin määräävä yhdistelmä", v.combo],
                  ["Terästä yhteensä: profiili, levy ja tapit", `${f(v.mass, 1)} kg`],
                  ["Ylärivin veto yhteensä", `${f(v.plate.Ttop / 1e3, 2)} kN`],
                  ["Alarivin veto yhteensä", `${f(v.plate.Tbot / 1e3, 2)} kN`],
                  ["Puristusvyöhykkeen korkeus pohjalevyn alla", `${f(v.plate.x)} mm`],
                  ["Profiilin poikkileikkausluokka", `${v.cls}`],
                  ["Profiilin paino", `${f(tube!.mass, 1)} kg/m`],
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee kannaketta, jossa neliö- tai suorakaideputki tai I-profiili on hitsattu ympäri levyyn. Pohjalevy on suoraan betonia vasten ilman jälkivalua, tai kiinnityslevy on valettu seinän pinnan tasoon. Kuorma oletetaan tuetuksi profiilin koko leveydeltä ja keskelle profiilia, joten laskuri ei käsittele vääntöä eikä seinän suuntaista vaakavoimaa. Se ei tarkista kuormaa tuovaa rakennetta, kuten sokkelia, sen kiinnitystä profiiliin, seinän omaa kestävyyttä, väsymistä, paloa eikä korroosiota. Taipuma olettaa kiinnityksen jäykäksi: ankkurien siirtymä tulee lisäksi. Ankkurivoimat olettavat levyn jäykäksi: laskuri tarkistaa, että levyn jännitys pysyy kimmoisena, mutta ei levyn muodonmuutosta. Varmista se, jos ankkurit ovat kaukana profiilista. Betonin lisäraudoitusta ei oteta huomioon. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
