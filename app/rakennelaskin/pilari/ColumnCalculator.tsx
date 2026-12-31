"use client";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_INPUT, designColumn, emptyLoad, suggest, validate, type AxisKey, type AxisLoad, type ColumnInput, type ColumnLoad, type Fire } from "@/lib/pilari/design";
import { COVER_DUR, type Exposure } from "@/lib/seina/design";
import { LOAD_TYPES, type LoadType } from "@/lib/seina/loads";
import { CONCRETES, type Cement } from "@/lib/seina/materials";
import { columnFireOpen, searchColumn, type ColumnVary } from "@/lib/haku";
import { Haku, STEPS, type Step } from "../Haku";
import { Field, Num, Select, Sym } from "../seina/fields";
import { InteractionChart, type ChartPoint } from "../seina/figures";
import { SectionDrawing } from "./SectionDrawing";

// Vanha nimi säilytetty, jotta selaimiin tallennetut lähtötiedot eivät katoa.
const KEY = "rakennelaskuri.pilari.v1";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: T[]) => a.map((x) => [x, x] as const);

export default function ColumnCalculator() {
  const [name, setName] = useState("P1");
  const [i, setI] = useState<ColumnInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>("20");
  const [vary, setVary] = useState<ColumnVary>("both");

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input && Array.isArray(s.input.loads)) {
        const merged = { ...DEFAULT_INPUT, ...s.input } as ColumnInput;
        if (!validate(merged).length) { setI(merged); setName(String(s.name ?? "P1")); }
      }
    } catch { /* viallinen tallennus ohitetaan */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ name, input: i })); } catch { /* tallennus ei käytössä */ }
  }, [i, name, loaded]);

  const r = useMemo(() => designColumn(i), [i]);
  const patch = (p: Partial<ColumnInput>) => { setNote(""); setI((s) => ({ ...s, ...p })); };
  const set = <K extends keyof ColumnInput>(k: K) => (v: ColumnInput[K]) => patch({ [k]: v } as Partial<ColumnInput>);
  const setLoad = (k: number, p: (l: ColumnLoad) => Partial<ColumnLoad>) => { setNote(""); setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p(l) } : l)) })); };
  const num = (k: { [K in keyof ColumnInput]: ColumnInput[K] extends number ? K : never }[keyof ColumnInput], label: string) =>
    <Num label={label} value={i[k] as number} onChange={set(k) as (v: number) => void} />;

  const onSuggest = () => {
    const s = suggest(i);
    if (!s) return setNote("Mikään kokeiltu raudoitus (T12–T32) ei riitä. Kasvata pilarin mittoja tai betonin lujuutta.");
    setI(s);
    const fire = designColumn(s).checks.find((c) => c.id === "fire");
    const bars = s.round ? `${s.nRound}T${s.phi}` : `${2 * s.nB + 2 * s.nH - 4}T${s.phi}`;
    setNote(`Pienin riittävä raudoitus: ${bars}, haat T${s.phiL} k${s.sL}.${fire && !fire.ok ? " Palonkesto ei täyty tai sitä ei voi arvioida tällä menetelmällä." : ""}`);
  };

  const keys: AxisKey[] = i.biaxial ? ["h", "b"] : ["h"];
  const cols: [keyof AxisLoad, string, string][] = i.cantilever
    ? [["Mt", "M ylhäällä", "kNm"], ["H", "H ylhäällä", "kN"], ["q", "q", "kN/m"]]
    : [["Mt", "M ylhäällä", "kNm"], ["Mb", "M alhaalla", "kNm"], ["q", "q", "kN/m"]];
  const v = r.values, g = r.governing;
  const failed = r.checks.filter((c) => !c.ok && !c.na), unknown = r.checks.filter((c) => c.na);
  const dirName = (k: AxisKey) => (i.round ? "" : `, ${k}-suunta`);

  return (
    <main className="calc">
      <div className="head">
        <h1>Teräsbetonipilari <span>SFS-EN 1992-1-1 + Suomen kansallinen liite</span></h1>
        <div className="actions">
          <button onClick={() => { patch(DEFAULT_INPUT); setName("P1"); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Pilari</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Muoto"><Select label="Muoto" value={i.round ? "o" : "s"} onChange={(x) => set("round")(x === "o")} options={[["s", "Suorakaide"], ["o", "Pyöreä"]]} /></Field>
            <Field label={i.round ? "Halkaisija" : "Sivumitta h"} unit="mm">{num("h", i.round ? "Halkaisija" : "Sivumitta h")}</Field>
            {!i.round && <Field label="Sivumitta b" unit="mm">{num("b", "Sivumitta b")}</Field>}
            <Field label="Korkeus l" unit="mm">{num("l", "Korkeus")}</Field>
            <Field label="Tuenta">
              <Select label="Tuenta" value={i.cantilever ? "m" : "t"} onChange={(x) => patch(x === "m" ? { cantilever: true, betaH: 2.2, betaB: 2.2 } : { cantilever: false, betaH: 1, betaB: 1 })}
                options={[["t", "Molemmat päät"], ["m", "Mastopilari"]]} />
            </Field>
            <Field label={<>Nurjahdus l<sub>0</sub>/l{i.round ? "" : ", h-suunta"}</>}>{num("betaH", "Nurjahduspituuskerroin, h-suunta")}</Field>
            {!i.round && <Field label={<>Nurjahdus l<sub>0</sub>/l, b-suunta</>}>{num("betaB", "Nurjahduspituuskerroin, b-suunta")}</Field>}
            <Field label="Seuraamusluokka">
              <Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => set("KFI")(Number(x))}
                options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} />
            </Field>
          </fieldset>

          <fieldset>
            <legend>Materiaalit ja olosuhteet</legend>
            <Field label="Betoni"><Select label="Betoni" value={i.concrete} onChange={set("concrete")} options={opts(Object.keys(CONCRETES))} /></Field>
            <Field label="Teräs"><Select label="Teräs" value={String(i.fyk)} onChange={(x) => set("fyk")(Number(x))} options={[["500", "B500B"], ["600", "B600"]]} /></Field>
            <Field label={<>Osavarmuus γ<sub>C</sub>, γ<sub>S</sub></>}>
              <Select label="Osavarmuusluvut" value={i.reducedGamma ? "r" : "n"} onChange={(x) => set("reducedGamma")(x === "r")} options={[["n", "1,5 ja 1,15"], ["r", "1,35 ja 1,10"]]} />
            </Field>
            <Field label="Rasitusluokka"><Select label="Rasitusluokka" value={i.exposure} onChange={set("exposure")} options={opts(Object.keys(COVER_DUR) as Exposure[])} /></Field>
            <Field label="Käyttöikä"><Select label="Käyttöikä" value={i.life100 ? "100" : "50"} onChange={(x) => set("life100")(x === "100")} options={[["50", "50 vuotta"], ["100", "100 vuotta"]]} /></Field>
            <Field label="Ilman kosteus RH" unit="%">{num("RH", "Suhteellinen kosteus")}</Field>
            <Field label={<>Kuormitus alkaa t<sub>0</sub></>} unit="d">{num("t0", "Kuormituksen alkamisikä")}</Field>
            <Field label="Sementti"><Select<Cement> label="Sementti" value={i.cement} onChange={set("cement")} options={opts<Cement>(["S", "N", "R"])} /></Field>
            <Field label="Palonkesto"><Select<Fire> label="Palonkesto" value={i.fire} onChange={set("fire")} options={[["-", "Ei tarkisteta"], ...opts<Fire>(["R 30", "R 60", "R 90", "R 120", "R 180", "R 240"])]} /></Field>
          </fieldset>

          <fieldset>
            <legend>Raudoitus</legend>
            <Field label="Pääteräs ø" unit="mm">{num("phi", "Pääteräksen halkaisija")}</Field>
            {i.round ? <Field label="Päätankoja" unit="kpl">{num("nRound", "Päätankojen määrä")}</Field> : <>
              <Field label="Tankoja b-sivulla" unit="kpl">{num("nB", "Tankoja b-sivulla")}</Field>
              <Field label="Tankoja h-sivulla" unit="kpl">{num("nH", "Tankoja h-sivulla")}</Field>
            </>}
            <Field label="Haka ø" unit="mm">{num("phiL", "Haan halkaisija")}</Field>
            <Field label="Hakaväli k" unit="mm">{num("sL", "Hakaväli")}</Field>
            <Field label={<>Betonipeite c<sub>nom</sub></>} unit="mm">{num("cover", "Betonipeite")}</Field>
            <Field label={<>Mittapoikkeama Δc<sub>dev</sub></>} unit="mm">{num("dCdev", "Mittapoikkeama")}</Field>
            <div className="suggest">
              <button className="primary" onClick={onSuggest}>Ehdota raudoitus</button>
              <span role="status">{note}</span>
            </div>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Betonipeite mitataan haan pintaan.{!i.round && " Sivun tankomäärään lasketaan myös nurkkatangot."}</p>
          </fieldset>

          <fieldset className="haku-set">
            <legend>Pienin riittävä poikkileikkaus</legend>
            <Haku input={i} search={(x) => searchColumn(x, Number(step), vary)} onPick={(s) => { setNote(""); setI(s); }} button="Etsi pienin ratkaisu" auto
              none="Mikään kokeiltu koko (enintään 1200 mm, sivusuhde enintään 4) ei riitä. Tarkista lähtötiedot tai nosta betonin lujuutta."
              heads={["Koko", "Raudoitus", "Teräs kg/m"]} note={() => `Pienin on ylimpänä. Isommat koot ovat mukana, jos ne vähentävät terästä vähintään 5 %. Teräsmäärässä ei ole jatkoksia eikä ankkurointeja.${columnFireOpen(i) ? " Palonkestoa ei ole tarkistettu, koska menetelmä A ei sovellu tähän pilariin." : ""}`}>
              {!i.round && <Field label="Muuttuva mitta"><Select<ColumnVary> label="Muuttuva mitta" value={vary} onChange={setVary} options={[["both", "Neliö, h = b"], ["h", "Vain h"], ["b", "Vain b"]]} /></Field>}
              <Field label="Mittojen jako"><Select<Step> label="Mittojen jako" value={step} onChange={setStep} options={STEPS} /></Field>
            </Haku>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Haku muuttaa mitat ja raudoituksen sekä kasvattaa betonipeitettä, jos rasitusluokka tai palo sitä vaatii. Pääraudoitus on alle 4 % betonin alasta.</p>
          </fieldset>

          <fieldset className={`loads${i.biaxial ? " wide" : ""}`}>
            <legend>Ominaiskuormat</legend>
            <div className="scroll">
              <Field label="Taivutus">
                <Select label="Taivutus" value={i.biaxial ? "2" : "1"} onChange={(x) => set("biaxial")(x === "2")} options={[["1", i.round ? "Yksi suunta" : "Vain h-suunta"], ["2", "Kaksi suuntaa"]]} />
              </Field>
              <table>
                <thead>
                  <tr>
                    <th>Nimi</th><th>Tyyppi</th><th>N<small>kN</small></th>
                    {keys.flatMap((k) => cols.map(([c, t, u]) => <th key={k + c}>{t}{i.biaxial && <small>{k}-suunta</small>}<small>{u}</small></th>))}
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
                        <td key={d + c}><Num label={`Kuorman ${k + 1} ${t}, ${d}-suunta`} value={l[d][c]} onChange={(x) => setLoad(k, (p) => ({ [d]: { ...p[d], [c]: x } }))} /></td>
                      )))}
                      <td><button className="del" aria-label={`Poista kuorma ${l.name}`} onClick={() => patch({ loads: i.loads.filter((_, n) => n !== k) })}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="add" disabled={i.loads.length >= 8} onClick={() => patch({ loads: [...i.loads, emptyLoad()] })}>Lisää kuorma</button>
            <p className="hint">
              Pilarin omapaino (25 kN/m³) lisätään automaattisesti. N on puristuksena positiivinen. Epäkeskisen kuorman momentti on M = N·e.
              {" "}Momentit{i.cantilever ? ", vaakavoima H" : ""} ja vaakakuorma q ovat samanmerkkisiä, kun ne taivuttavat pilaria samaan suuntaan.
              {" "}Tuuli tarkistetaan molempiin suuntiin.{i.biaxial && " Anna h- ja b-suunnan tuuli omilla riveillään: niitä ei yhdistetä samanaikaisiksi."}
              {i.cantilever && !i.round && " Jos mastopilari on b-suunnassa tuettu yläpäästään, pienennä b-suunnan nurjahduskerrointa."}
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
                <strong>{r.ok ? "Pilari kestää" : failed.length ? "Pilari ei täytä vaatimuksia" : "Palonkesto jää tarkistamatta"}</strong>
                <span>Suurin käyttöaste {pct(r.maxUtil)}. {r.ok ? `${r.comboCount} kuormitusyhdistelmää tarkistettu.` : failed.length ? `Ei täyty: ${failed.map((c) => c.title).join("; ")}.` : "Muut tarkistukset täyttyvät."}{failed.length > 0 && unknown.length > 0 && " Palonkestoa ei voitu arvioida."}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <SectionDrawing i={i} />
              {r.axes.map((ax) => {
                const pts: ChartPoint[] = r.points.map((p) => ({ where: p.where, combo: p.combo, N: p.N, M: p.axes[ax.key]!.M, MRd: p.axes[ax.key]!.MRd, util: p.axes[ax.key]!.util }));
                return <InteractionChart key={ax.key} per="" title={`Kestävyyskäyrä ja kuormitusyhdistelmät${dirName(ax.key)}`}
                  r={{ curve: ax.curve, points: pts, governing: pts.reduce((a, p) => (p.util > a.util ? p : a)) }} />;
              })}
              <h2>Tarkistukset</h2>
              <div className="checks">
                {r.checks.map((c) => (
                  <div key={c.id} className="check">
                    <div><strong>{c.title}</strong><small><Sym>{c.clause}</Sym></small></div>
                    <div>{c.na ? c.value : <Sym>{c.value}</Sym>}<br /><Sym>{c.limit}</Sym></div>
                    <div className={c.ok ? "ok" : "no"}>{c.ok ? "OK" : c.na ? "Ei arvioitu" : "Ei täyty"}{c.util !== null && <small>{pct(c.util)}</small>}</div>
                  </div>
                ))}
              </div>
              <h2>Laskennan välitulokset</h2>
              <dl>
                {([
                  ["Betonin mitoituslujuus fcd = 0,85·fck/γC", `${f(v.fcd, 1)} MPa`],
                  ["Teräksen mitoituslujuus fyd", `${f(v.fyd)} MPa`],
                  ["Pääraudoitus As", `${v.n}T${f(i.phi)}, ${f(v.As)} mm² (${f(v.rho * 100, 2)} %)`],
                  ["Pilarin omapaino", `${f(v.selfWeight, 1)} kN`],
                  ["Virumaluku φ(∞,t0) (liite B)", f(v.phiInf, 2)],
                  ["Keskeinen puristuskestävyys NRd", `${f(v.NRd0)} kN`],
                  ...r.axes.flatMap((a) => [
                    [`Nurjahduspituus l0${dirName(a.key)}`, `${f(a.l0)} mm`],
                    [`Hoikkuus λ${dirName(a.key)}`, f(a.lambda, 1)],
                    [`Rajahoikkuus λlim, pienin${dirName(a.key)}`, f(Math.min(...r.points.map((p) => p.axes[a.key]!.lambdaLim ?? Infinity)), 1)],
                    [`Tehollinen korkeus d (5.35)${dirName(a.key)}`, `${f(a.d)} mm`],
                    [`Mittaepätarkkuus ei (5.2)${dirName(a.key)}`, `${f(a.ei, 1)} mm`],
                    [`Vähimmäisepäkeskisyys e0 (6.1(4))${dirName(a.key)}`, `${f(a.e0, 1)} mm`],
                  ]),
                  ["Määräävä kohta ja yhdistelmä", `${g.where}, ${g.combo}`],
                  ...r.axes.flatMap((a) => {
                    const x = g.axes[a.key]!;
                    return [
                      [`1. kertaluvun momentti M0Ed${dirName(a.key)}`, `${f(x.M0, 1)} kNm`],
                      ...(x.lambdaLim !== null ? [
                        [`Virumisaste φef${dirName(a.key)}`, f(x.phiEf, 2)],
                        [`Kertoimet Kr ja Kφ${dirName(a.key)}`, x.slender ? `${f(x.Kr, 2)} ja ${f(x.Kphi, 2)}` : "ei hoikka"],
                        [`2. kertaluvun epäkeskisyys e2${dirName(a.key)}`, x.slender ? `${f(x.e2, 1)} mm` : "0, koska λ ≤ λlim"],
                      ] : []),
                    ];
                  }),
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt><Sym>{a}</Sym></dt><dd>{b}</dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee yksittäistä pilaria, joka on tuettu molemmista päistään, tai alapäästään jäykästi kiinnitettyä mastopilaria. Se ei tarkista vinoa leikkausta, halkeamaleveyttä, ankkurointia, jatkoksia, konsoleita, perustusliitosta eikä mastopilarin yläpään siirtymää. Mastopilariin tukeutuvien muiden pilarien lisävaakavoimat on lisättävä kuormiin. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
