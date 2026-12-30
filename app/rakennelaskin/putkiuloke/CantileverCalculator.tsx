"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AS } from "@/lib/putkiuloke/anchors";
import { BOLTS, DEFAULT_INPUT, design, tubeOf, validate, type BoltClass, type CantileverInput, type LoadLine } from "@/lib/putkiuloke/design";
import { LOAD_TYPES, type LoadType } from "@/lib/seina/loads";
import { CONCRETES } from "@/lib/seina/materials";
import { STEELS, type Steel } from "@/lib/teras/materials";
import { profilesOf } from "@/lib/teras/profiles";
import { Field, Num, Select } from "../seina/fields";
import { SideView, Sub } from "./figures";

const KEY = "rakennelaskin.putkiuloke.v1";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) && u < 100 ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: T[]) => a.map((x) => [x, x] as const);
const BOLT_D = ["10", "12", "16", "20", "24"], ANCHOR_D = Object.keys(AS);

type NumKey = { [K in keyof CantileverInput]: CantileverInput[K] extends number ? K : never }[keyof CantileverInput];

/** Tallennetun syötteen tarkistus: valintakenttien arvojen pitää löytyä luetteloista. */
function valid(i: CantileverInput) {
  const steel = [i.tubeGrade, i.sheetGrade, i.plateGrade].every((g) => STEELS.includes(g));
  return steel && i.concrete in CONCRETES && i.boltClass in BOLTS && BOLT_D.includes(String(i.db)) && i.da in AS && (i.series === "SHS" || i.series === "RHS")
    && Array.isArray(i.loads) && i.loads.every((l) => l && l.type in LOAD_TYPES) && !validate(i).length;
}

export default function CantileverCalculator() {
  const [name, setName] = useState("U1");
  const [i, setI] = useState<CantileverInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input) {
        const merged = { ...DEFAULT_INPUT, ...s.input } as CantileverInput;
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
  const set = <K extends keyof CantileverInput>(k: K) => (v: CantileverInput[K]) => setI((p) => ({ ...p, [k]: v }));
  const setLoad = (k: number, p: Partial<LoadLine>) => setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p } : l)) }));
  const num = (k: NumKey, label: string, unit?: string, shown: ReactNode = label) =>
    <Field label={shown} unit={unit}><Num label={label} value={i[k]} onChange={set(k) as (v: number) => void} /></Field>;
  const steel = (k: "tubeGrade" | "sheetGrade" | "plateGrade", label: string) =>
    <Field label={label}><Select<Steel> label={label} value={i[k]} onChange={set(k)} options={opts(STEELS)} /></Field>;
  const setSeries = (series: "SHS" | "RHS") => setI((p) => ({ ...p, series, tube: series === "SHS" ? "100x100x5" : "100x60x4", flat: false }));

  const v = r.values, tube = tubeOf(i);
  return (
    <main className="calc">
      <div className="head">
        <h1>Teräsputkiuloke <span>SFS-EN 1993-1-1, 1993-1-8 ja 1992-4 + Suomen kansalliset liitteet</span></h1>
        <div className="actions">
          <button onClick={() => { setI(DEFAULT_INPUT); setName("U1"); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Uloke</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            {num("zone", "Seinästä hyllylevyyn", "mm")}
            {num("L", "Hyllyn ulkonema L", "mm")}
            {num("s", "Kannakeväli", "mm")}
            <Field label="Putki"><Select label="Putken tyyppi" value={i.series} onChange={setSeries} options={[["SHS", "Neliöputki"], ["RHS", "Suorakaideputki"]]} /></Field>
            <Field label="Putken koko" unit="mm"><Select label="Putken koko" value={i.tube} onChange={set("tube")} options={opts(profilesOf(i.series, i.forming).map((p) => p.name))} /></Field>
            {i.series === "RHS" && <Field label="Putken asento"><Select label="Putken asento" value={i.flat ? "l" : "p"} onChange={(x) => set("flat")(x === "l")} options={[["p", "Pystyssä"], ["l", "Lappeellaan"]]} /></Field>}
            <Field label="Valmistus"><Select label="Putken valmistus" value={i.forming} onChange={set("forming")} options={[["cold", "Kylmämuovattu"], ["hot", "Kuumamuovattu"]]} /></Field>
            {steel("tubeGrade", "Putken teräs")}
            {num("aw", "Putken hitsien a-mitta", "mm")}
            <Field label="Seuraamusluokka">
              <Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => set("KFI")(Number(x))} options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} />
            </Field>
            <Field label="Taipumaraja"><Select label="Taipumaraja" value={String(i.deflLimit)} onChange={(x) => set("deflLimit")(Number(x))} options={["50", "75", "100", "150", "200"].map((x) => [x, `1/${x} mitasta`] as const)} /></Field>
          </fieldset>

          <fieldset className="loads">
            <legend>Ominaiskuormat</legend>
            <div className="scroll">
              <table className="beam-loads uloke-loads">
                <thead>
                  <tr><th>Nimi</th><th>Tyyppi</th><th>Hylly q<small>kN/m²</small></th><th>Piste F<small>kN</small></th><th>F:n etäisyys a<small>mm levystä</small></th><th>Vaaka H<small>kN/kannake</small></th><th><span className="sr">Poista</span></th></tr>
                </thead>
                <tbody>
                  {i.loads.map((l, k) => (
                    <tr key={k}>
                      <td><input aria-label={`Kuorman ${k + 1} nimi`} value={l.name} onChange={(e) => setLoad(k, { name: e.target.value })} /></td>
                      <td><Select<LoadType> label={`Kuorman ${k + 1} tyyppi`} value={l.type} onChange={(type) => setLoad(k, { type })} options={(Object.keys(LOAD_TYPES) as LoadType[]).map((t) => [t, LOAD_TYPES[t].label] as const)} /></td>
                      {([["q", "pintakuorma"], ["F", "pistekuorma"], ["a", "pistekuorman etäisyys"], ["H", "vaakavoima"]] as const).map(([c, t]) => (
                        <td key={c}><Num label={`Kuorman ${k + 1} ${t}`} value={l[c]} onChange={(x) => setLoad(k, { [c]: x })} /></td>
                      ))}
                      <td><button className="del" aria-label={`Poista kuorma ${l.name}`} onClick={() => setI((s) => ({ ...s, loads: s.loads.filter((_, n) => n !== k) }))}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="add" disabled={i.loads.length >= 8} onClick={() => setI((s) => ({ ...s, loads: [...s.loads, { name: "Kuorma", type: "G", q: 0, F: 0, a: 0, H: 0 }] }))}>Lisää kuorma</button>
            <p className="hint">Alaspäin ja ulospäin vaikuttava kuorma on positiivinen, tuulen imu hyllyn alta ylöspäin negatiivinen. Pistekuorma lasketaan kannakkeen kohdalle ja hyllylevylle pahimpaan kohtaan. Vaakavoima vaikuttaa putken akselilla. Teräsosien omapaino lisätään automaattisesti.</p>
          </fieldset>

          <fieldset>
            <legend>Hyllylevy</legend>
            {num("ts", "Levyn paksuus", "mm")}
            {steel("sheetGrade", "Hyllylevyn teräs")}
            {num("sheetTop", "Yläreunasta yläruuviin", "mm")}
            {num("low", "Alaruuvista kulmaan", "mm")}
            {num("lip", "Reunataite", "mm")}
            {num("inner", "Laippa sisäänpäin", "mm")}
            {num("as", "Kulmahitsi a, molemmin puolin", "mm")}
          </fieldset>

          <fieldset>
            <legend>Päätylevy ja ruuvit</legend>
            {num("be", "Päätylevyn leveys", "mm")}
            {num("te", "Päätylevyn paksuus", "mm")}
            {num("p", "Ruuvirivien väli", "mm")}
            {num("w", "Ruuvien vaakaväli", "mm")}
            {num("yTop", "Yläruuvi putken akselista", "mm")}
            {num("exT", "Päätylevyn yläreunasta ruuviin", "mm")}
            {num("exB", "Päätylevyn alareunasta ruuviin", "mm")}
            <Field label="Ruuvit, 4 kpl"><Select label="Ruuvikoko" value={String(i.db)} onChange={(x) => set("db")(Number(x))} options={BOLT_D.map((x) => [x, `M${x}`] as const)} /></Field>
            <Field label="Ruuvien lujuus"><Select<BoltClass> label="Ruuvien lujuusluokka" value={i.boltClass} onChange={set("boltClass")} options={opts(Object.keys(BOLTS) as BoltClass[])} /></Field>
            <Field label="Jäykistelevy putken alla"><Select label="Jäykistelevy putken alla" value={i.gusset ? "k" : "e"} onChange={(x) => set("gusset")(x === "k")} options={[["k", "On"], ["e", "Ei"]]} /></Field>
            {i.gusset && <>{num("lg", "Jäykistelevyn pituus", "mm")}{num("tg", "Jäykistelevyn paksuus", "mm")}{num("ag", "Jäykistelevyn hitsi a, molemmin puolin", "mm")}</>}
          </fieldset>

          <fieldset>
            <legend>Pohjalevy ja betoni</legend>
            {num("hb", "Pohjalevyn korkeus", "mm")}
            {num("bb", "Pohjalevyn leveys", "mm")}
            {num("tb", "Pohjalevyn paksuus", "mm")}
            {steel("plateGrade", "Levyjen teräs")}
            <Field label="Betoni"><Select label="Betoni" value={i.concrete} onChange={set("concrete")} options={opts(Object.keys(CONCRETES))} /></Field>
            {num("hc", "Seinän paksuus", "mm")}
            {num("cTop", "Yläankkurista betonin reunaan", "mm")}
            {num("cBot", "Ala-ankkurista betonin reunaan", "mm")}
            {num("cSide", "Sivureuna ankkurista", "mm")}
            <Field label="Betonin tila"><Select label="Betonin tila" value={i.cracked ? "h" : "e"} onChange={(x) => set("cracked")(x === "h")} options={[["h", "Halkeillut"], ["e", "Halkeilematon"]]} /></Field>
            <Field label="Raudoitusväli"><Select label="Raudoitusväli" value={i.denseRebar ? "t" : "h"} onChange={(x) => set("denseRebar")(x === "t")} options={[["h", "150 mm tai yli"], ["t", "Alle 150 mm"]]} /></Field>
          </fieldset>

          <fieldset>
            <legend>Ankkurit, 2 × 2 kpl</legend>
            <Field label="Ankkurityyppi"><Select label="Ankkurityyppi" value={i.anchor} onChange={set("anchor")} options={[["mek", "Mekaaninen"], ["kem", "Kemiallinen"]]} /></Field>
            <Field label="Ankkurikoko"><Select label="Ankkurikoko" value={String(i.da)} onChange={(x) => set("da")(Number(x))} options={ANCHOR_D.map((x) => [x, `M${x}`] as const)} /></Field>
            {num("s1", "Ankkuririvien pystyväli", "mm")}
            {num("s2", "Ankkurien vaakaväli", "mm")}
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
                <span>Suurin käyttöaste {pct(r.maxUtil)}. {r.ok ? "Tulos pätee vain annetuilla ankkurin arvoilla." : `Ei täyty: ${r.checks.filter((c) => !c.ok).map((c) => c.title.toLowerCase()).join("; ")}.`}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <SideView i={i} />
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
                  ["Seinään siirtyvä momentti, murtorajatila", `${f(v.Mw / 1e6, 2)} kNm`],
                  ["Seinään siirtyvä leikkausvoima", `${f(v.Vw / 1e3, 2)} kN`],
                  ["Suurin vaakavoima", `${f(v.Hmax / 1e3, 2)} kN`],
                  ["Momentin määräävä yhdistelmä", v.combo],
                  ["Teräsosien omapaino kannaketta kohti", `${f(v.self / 1e3, 2)} kN`],
                  ["Yläankkurien veto yhteensä", `${f(v.plate.Ttop / 1e3, 2)} kN`],
                  ["Ala-ankkurien veto yhteensä", `${f(v.plate.Tbot / 1e3, 2)} kN`],
                  ["Puristusvyöhykkeen korkeus pohjalevyn alla", `${f(v.plate.x)} mm`],
                  ["Putken pituus levyjen välissä", `${f(v.Lt)} mm`],
                  ["Putken poikkileikkausluokka", `${v.cls}`],
                  ["Putken paino", `${f(tube!.mass, 1)} kg/m`],
                  ["Taipumasta putken osuus", `${f(v.defl.tube, 1)} mm`],
                  ["Taipumasta levyn kiertymä kannakkeella", `${f(v.defl.local, 1)} mm`],
                  ["Taipumasta levyn vääntö kannakkeiden välillä", `${f(v.defl.twist, 1)} mm`],
                  ["Taipumasta hyllyn oma taipuma", `${f(v.defl.plate, 1)} mm`],
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee kannaketta, jossa neliö- tai suorakaideputki on hitsattu kohtisuoraan pohjalevyyn ja hyllylevy jatkuu yhtenäisenä useamman kannakkeen yli. Pohjalevy on suoraan betonia vasten ilman jälkivalua. Laskuri ei tarkista seinän omaa kestävyyttä, seinän suuntaista vaakavoimaa, levyn vapaata päätä tai saumaa, väsymistä, paloa, korroosiota, kylmäsiltaa eikä ankkurien siirtymää. Ankkurit ovat jälkiasennettuja, eikä niille oleteta lisäraudoitusta. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
