"use client";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_INPUT, designSteelColumn, emptyLoad, suggest, validate, type AxisKey, type AxisLoad, type SteelColumnInput, type SteelFire, type SteelLoad } from "@/lib/teraspilari/design";
import { STEELS, type Steel } from "@/lib/teras/materials";
import { SERIES_LABEL, profilesOf, type AnySeries } from "@/lib/teras/profiles";
import { canLTB } from "@/lib/teras/stability";
import { LOAD_TYPES, type LoadType } from "@/lib/seina/loads";
import { searchSteelColumn } from "@/lib/haku";
import { Haku } from "../Haku";
import { Field, Num, Select, Sym } from "../seina/fields";
import { ProfileDrawing } from "./ProfileDrawing";

const KEY = "rakennelaskin.teraspilari.v1";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: readonly T[]) => a.map((x) => [x, x] as const);

export default function SteelColumnCalculator() {
  const [name, setName] = useState("TP1");
  const [i, setI] = useState<SteelColumnInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input && Array.isArray(s.input.loads)) {
        const merged = { ...DEFAULT_INPUT, ...s.input } as SteelColumnInput;
        if (!validate(merged).length) { setI(merged); setName(String(s.name ?? "TP1")); }
      }
    } catch { /* viallinen tallennus ohitetaan */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ name, input: i })); } catch { /* tallennus ei käytössä */ }
  }, [i, name, loaded]);

  const r = useMemo(() => designSteelColumn(i), [i]);
  const patch = (p: Partial<SteelColumnInput>) => { setNote(""); setI((s) => ({ ...s, ...p })); };
  const set = <K extends keyof SteelColumnInput>(k: K) => (v: SteelColumnInput[K]) => patch({ [k]: v } as Partial<SteelColumnInput>);
  const setLoad = (k: number, p: (l: SteelLoad) => Partial<SteelLoad>) => { setNote(""); setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p(l) } : l)) })); };

  const names = profilesOf(i.series, i.forming).map((p) => p.name), label = SERIES_LABEL[i.series];
  const tube = !["IPE", "HEA", "HEB", "HEM"].includes(i.series);
  const pick = (series: AnySeries) => { const all = profilesOf(series, i.forming); patch({ series, profile: all[Math.floor(all.length / 3)].name }); };
  const v = r.values, g = r.governing;
  const open = v?.sec.kind === "I", chs = v?.sec.kind === "CHS", lt = v ? canLTB(v.sec) : true;

  const onSuggest = () => {
    const s = suggest(i);
    if (!s) return setNote(`Mikään luettelon profiili (${label}) ei riitä. Vaihda sarjaa tai teräslajia, tai lyhennä nurjahduspituutta.`);
    setI(s);
    setNote(`Kevyin riittävä profiili: ${tube ? `${label.toLowerCase()} ` : ""}${s.profile}.`);
  };

  const keys: AxisKey[] = i.biaxial ? ["y", "z"] : ["y"];
  const cols: [keyof AxisLoad, string, string][] = i.cantilever
    ? [["Mt", "M ylhäällä", "kNm"], ["H", "H ylhäällä", "kN"], ["q", "q", "kN/m"]]
    : [["Mt", "M ylhäällä", "kNm"], ["Mb", "M alhaalla", "kNm"], ["q", "q", "kN/m"]];
  const failed = r.checks.filter((c) => !c.ok && !c.na), unknown = r.checks.filter((c) => !c.ok && c.na);
  const protect = r.checks.some((c) => c.id === "fire" && c.ok && c.na);

  return (
    <main className="calc">
      <div className="head">
        <h1>Teräspilari <span>SFS-EN 1993-1-1 + Suomen kansallinen liite</span></h1>
        <div className="actions">
          <button onClick={() => { patch(DEFAULT_INPUT); setName("TP1"); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Pilari</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Profiilisarja"><Select label="Profiilisarja" value={i.series} onChange={pick} options={Object.entries(SERIES_LABEL) as [AnySeries, string][]} /></Field>
            <Field label="Profiili"><Select label="Profiili" value={i.profile} onChange={set("profile")} options={opts(names)} /></Field>
            {tube && <Field label="Valmistus"><Select label="Valmistus" value={i.forming} onChange={set("forming")} options={[["cold", "Kylmämuovattu"], ["hot", "Kuumamuovattu"]]} /></Field>}
            <Field label="Teräslaji"><Select<Steel> label="Teräslaji" value={i.steel} onChange={set("steel")} options={opts(STEELS)} /></Field>
            <Field label="Korkeus l" unit="mm"><Num label="Korkeus" value={i.l} onChange={set("l")} /></Field>
            <Field label="Seuraamusluokka">
              <Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => set("KFI")(Number(x))}
                options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} />
            </Field>
            <div className="suggest">
              <button className="primary" onClick={onSuggest}>Ehdota profiili</button>
              <span role="status">{note}</span>
            </div>
            <Haku input={i} search={searchSteelColumn} onPick={(s) => { setNote(""); setI(s); }} button="Vertaa kaikkia sarjoja" auto={false}
              none="Minkään sarjan profiili ei riitä. Kokeile lujempaa teräslajia tai lisää tuentaa."
              heads={["Profiili", "Korkeus", "Massa kg/m"]} note={() => `Kunkin sarjan kevein riittävä profiili teräslajilla ${i.steel}, kevein ylimpänä.${i.fire !== "-" ? " Palosuojauksen tarve ei estä valintaa." : ""}`} />
          </fieldset>

          <fieldset>
            <legend>Tuenta ja vaatimukset</legend>
            <Field label="Tuenta">
              <Select label="Tuenta" value={i.cantilever ? "m" : "t"} onChange={(x) => patch(x === "m" ? { cantilever: true, betaY: 2.1, betaZ: 2.1, betaLT: 1, drift: 150 } : { cantilever: false, betaY: 1, betaZ: 1, betaLT: 1, drift: 300 })}
                options={[["t", "Molemmat päät"], ["m", "Mastopilari"]]} />
            </Field>
            <Field label={<>Nurjahdus L<sub>cr,y</sub>/l</>}><Num label="Nurjahduspituuskerroin y-akselin ympäri" value={i.betaY} onChange={set("betaY")} /></Field>
            <Field label={<>Nurjahdus L<sub>cr,z</sub>/l</>}><Num label="Nurjahduspituuskerroin z-akselin ympäri" value={i.betaZ} onChange={set("betaZ")} /></Field>
            {lt && <Field label="Kiepahdus"><Select label="Kiepahdus" value={i.ltb ? "k" : "e"} onChange={(x) => set("ltb")(x === "k")} options={[["k", "Voi kiepahtaa"], ["e", "Estetty"]]} /></Field>}
            {lt && i.ltb && <Field label={<>Kiepahdus L<sub>LT</sub>/l</>}><Num label="Kiepahduspituuskerroin" value={i.betaLT} onChange={set("betaLT")} /></Field>}
            <Field label={i.cantilever ? "Yläpään siirtymä" : "Taipuma"}>
              <Select label="Siirtymäraja" value={String(i.drift)} onChange={(x) => set("drift")(Number(x))} options={[["0", "Ei tarkisteta"], ...["100", "150", "200", "300", "400", "500"].map((x) => [x, `l/${x}`] as const)]} />
            </Field>
            <Field label="Palonkesto"><Select<SteelFire> label="Palonkesto" value={i.fire} onChange={set("fire")} options={[["-", "Ei tarkisteta"], ...opts<SteelFire>(["R 15", "R 30", "R 60", "R 90", "R 120"])]} /></Field>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>y–y on profiilin vahvempi akseli. Jos heikompi suunta on tuettu puolivälistä, anna L<sub>cr,z</sub>/l = 0,5.</p>
          </fieldset>

          <fieldset className={`loads${i.biaxial ? " wide" : ""}`}>
            <legend>Ominaiskuormat</legend>
            <div className="scroll">
              <Field label="Taivutus">
                <Select label="Taivutus" value={i.biaxial ? "2" : "1"} onChange={(x) => set("biaxial")(x === "2")} options={[["1", "Vain y-akselin ympäri"], ["2", "Molempien akselien"]]} />
              </Field>
              <table>
                <thead>
                  <tr>
                    <th>Nimi</th><th>Tyyppi</th><th>N<small>kN</small></th>
                    {keys.flatMap((k) => cols.map(([c, t, u]) => <th key={k + c}>{t}{i.biaxial && <small>{k}-akseli</small>}<small>{u}</small></th>))}
                    <th><span className="sr">Poista</span></th>
                  </tr>
                </thead>
                <tbody>
                  {i.loads.map((l, k) => (
                    <tr key={k}>
                      <td><input aria-label={`Kuorman ${k + 1} nimi`} value={l.name} onChange={(e) => setLoad(k, () => ({ name: e.target.value }))} /></td>
                      <td><Select<LoadType> label={`Kuorman ${k + 1} tyyppi`} value={l.type} onChange={(type) => setLoad(k, () => ({ type }))} options={(Object.keys(LOAD_TYPES) as LoadType[]).map((t) => [t, LOAD_TYPES[t].label] as const)} /></td>
                      <td><Num label={`Kuorman ${k + 1} N`} value={l.N} onChange={(N) => setLoad(k, () => ({ N }))} /></td>
                      {keys.flatMap((d) => cols.map(([c, t]) => (
                        <td key={d + c}><Num label={`Kuorman ${k + 1} ${t}, ${d}-akseli`} value={l[d][c]} onChange={(x) => setLoad(k, (p) => ({ [d]: { ...p[d], [c]: x } }))} /></td>
                      )))}
                      <td><button className="del" aria-label={`Poista kuorma ${l.name}`} onClick={() => patch({ loads: i.loads.filter((_, n) => n !== k) })}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="add" disabled={i.loads.length >= 8} onClick={() => patch({ loads: [...i.loads, emptyLoad()] })}>Lisää kuorma</button>
            <p className="hint">
              Pilarin omapaino lisätään automaattisesti. N on puristuksena positiivinen. Epäkeskisen kuorman momentti on M = N·e.
              {" "}Momentit{i.cantilever ? ", vaakavoima H" : ""} ja vaakakuorma q ovat samanmerkkisiä, kun ne taivuttavat pilaria samaan suuntaan.
              {" "}Tuuli tarkistetaan molempiin suuntiin.{i.biaxial && " Anna y- ja z-akselin tuuli omilla riveillään: niitä ei yhdistetä samanaikaisiksi."}
              {i.cantilever && <> Jos mastopilari on heikommassa suunnassa tuettu yläpäästään, anna L<sub>cr,z</sub>/l enintään 1.</>}
            </p>
          </fieldset>
        </section>

        <section className="results" aria-label="Tulokset">
          <p className="wall-id">{name}</p>
          {r.errors.length > 0 ? (
            <div className="verdict bad"><strong>Tarkista lähtötiedot</strong><ul>{r.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
          ) : v && g && (
            <>
              <div className={`verdict ${r.ok ? "good" : "bad"}`}>
                <strong>{r.ok ? (protect ? "Pilari kestää, palosuojaus tarvitaan" : "Pilari kestää") : failed.length ? "Pilari ei täytä vaatimuksia" : "Laskuri ei voi mitoittaa profiilia"}</strong>
                <span>{r.ok || failed.length ? `Suurin käyttöaste ${pct(r.maxUtil)}. ` : ""}{r.ok ? `${r.comboCount} kuormitusyhdistelmää tarkistettu.` : failed.length ? `Ei täyty: ${failed.map((c) => c.title).join("; ")}.` : `Ei arvioitu: ${unknown.map((c) => c.title).join("; ")}.`}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <ProfileDrawing s={v.sec} name={`${tube ? `${label} ` : ""}${i.profile}, ${i.steel}`} />
              <h2>Tarkistukset</h2>
              <div className="checks">
                {r.checks.map((c) => (
                  <div key={c.id} className="check">
                    <div><strong>{c.title}</strong><small><Sym>{c.clause}</Sym></small></div>
                    <div><Sym>{c.value}</Sym><br /><Sym>{c.limit}</Sym></div>
                    <div className={c.ok ? "ok" : "no"}>{c.ok ? (c.na ? "Suojattava" : "OK") : c.na ? "Ei arvioitu" : "Ei täyty"}{c.util !== null && <small>{pct(c.util)}</small>}</div>
                  </div>
                ))}
              </div>
              <h2>Laskennan välitulokset</h2>
              <dl>
                {([
                  ["Myötölujuus fy / murtolujuus fu", `${f(v.fy)} / ${f(v.fu)} MPa`],
                  ["Pinta-ala A", `${f(v.sec.A)} mm²`],
                  ["Pilarin omapaino", `${f(v.selfWeight, 1)} kN`],
                  ["Puristuskestävyys Nc,Rd", `${f(v.NcRd)} kN`],
                  [chs ? "Taivutuskestävyys My,Rd" : "Taivutuskestävyys My,Rd / Mz,Rd", chs ? `${f(v.MyRd, 1)} kNm` : `${f(v.MyRd, 1)} / ${f(v.MzRd, 1)} kNm`],
                  ["Nurjahduspituus Lcr,y / Lcr,z", `${f(v.LcrY)} / ${f(v.LcrZ)} mm`],
                  ["Hoikkuus Lcr/i, y / z", `${f(v.slendY)} / ${f(v.slendZ)}`],
                  ["Muunnettu hoikkuus λ, y / z", `${f(v.ly, 2)} / ${f(v.lz, 2)}`],
                  ...(v.lT !== null ? [["Muunnettu hoikkuus, vääntönurjahdus", f(v.lT, 2)]] : []),
                  ["Pienennystekijä χ, y / z", `${f(v.chiY, 2)} / ${f(v.chiZ, 2)}`],
                  ...(v.phi !== null ? [["Alkuvinous φ (5.5)", `1/${f(1 / v.phi)}`]] : []),
                  ...(v.base ? [["Suurimmat pohjan rasitukset NEd / My,Ed", `${f(v.base.N)} kN / ${Number.isFinite(v.base.My) ? f(v.base.My, 1) : "∞"} kNm`]] : []),
                  ...(i.drift > 0 && Number.isFinite(v.drift) ? [[i.cantilever ? "Yläpään siirtymä" : "Suurin taipuma", `${f(v.drift, 1)} mm`]] : []),
                  ["Määräävä yhdistelmä, puristus ja taivutus", g.combo],
                  ["Rasitukset NEd / My,Ed / Mz,Ed", `${f(g.N)} kN / ${f(g.My, 1)} / ${f(g.Mz, 1)} kNm`],
                  ["Tasaisen momentin kertoimet Cmy / Cmz / CmLT", `${f(g.Cmy, 2)} / ${f(g.Cmz, 2)} / ${f(g.CmLT, 2)}`],
                  ...(lt && i.ltb && g.My > 0 ? [
                    ["Kimmoinen kiepahdusmomentti Mcr", `${f(g.Mcr, 1)} kNm`],
                    ["Kiepahdushoikkuus / pienennystekijä χLT", `${f(g.lLT, 2)} / ${f(g.xLT, 2)}`],
                  ] : []),
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt><Sym>{a}</Sym></dt><dd><Sym>{b}</Sym></dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee yksittäistä vakiopoikkileikkauksista pilaria, joka on tuettu molemmista päistään, tai alapäästään jäykästi kiinnitettyä mastopilaria. Se ei tarkista liitoksia, pohjalevyä, peruspultteja, vääntöä, reikiä, pistekuorman paikallista vaikutusta uumaan, palosuojauksen paksuutta eikä väsymistä. Mastopilariin tukeutuvien muiden pilarien lisävaakavoimat on lisättävä kuormiin. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
