"use client";
import { useEffect, useMemo, useState } from "react";
import { COVER_DUR, DEFAULT_INPUT, designWall, suggest, validate, type Exposure, type Fire, type WallInput } from "@/lib/seina/design";
import { LOAD_TYPES, type LoadRow, type LoadType } from "@/lib/seina/loads";
import { CONCRETES, type Cement } from "@/lib/seina/materials";
import { searchWall } from "@/lib/haku";
import { Haku, STEPS, type Step } from "../Haku";
import { Field, Num, Select, Sym } from "./fields";
import { InteractionChart, SectionDrawing } from "./figures";

// Vanha nimi säilytetty, jotta selaimiin tallennetut lähtötiedot eivät katoa.
const KEY = "rakennelaskuri.seina.v1";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: T[]) => a.map((x) => [x, x] as const);

export default function WallCalculator() {
  const [name, setName] = useState("S1");
  const [i, setI] = useState<WallInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>("10");

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input && Array.isArray(s.input.loads)) {
        const merged = { ...DEFAULT_INPUT, ...s.input } as WallInput;
        if (!validate(merged).length) { setI(merged); setName(String(s.name ?? "S1")); }
      }
    } catch { /* viallinen tallennus ohitetaan */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ name, input: i })); } catch { /* tallennus ei käytössä */ }
  }, [i, name, loaded]);

  const r = useMemo(() => designWall(i), [i]);
  const set = <K extends keyof WallInput>(k: K) => (v: WallInput[K]) => { setNote(""); setI((p) => ({ ...p, [k]: v })); };
  const setLoad = (k: number, p: Partial<LoadRow>) => { setNote(""); setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p } : l)) })); };
  const num = (k: { [K in keyof WallInput]: WallInput[K] extends number ? K : never }[keyof WallInput], label: string) =>
    <Num label={label} value={i[k] as number} onChange={set(k) as (v: number) => void} />;

  const onSuggest = () => {
    const s = suggest(i);
    if (!s) return setNote("Mikään kokeiltu raudoitus (T8–T25, k100–k400) ei riitä. Kasvata seinän paksuutta tai betonin lujuutta.");
    setI(s);
    setNote(`Pienin riittävä pystyraudoitus: T${s.phiV} k${s.sV}, vaaka T${s.phiH} k${s.sH}.`);
  };

  const v = r.values, g = r.governing;
  return (
    <main className="calc">
      <div className="head">
        <h1>Teräsbetoniseinä <span>SFS-EN 1992-1-1 + Suomen kansallinen liite</span></h1>
        <div className="actions">
          <button onClick={() => { setI(DEFAULT_INPUT); setName("S1"); setNote(""); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Seinä</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Paksuus h" unit="mm">{num("h", "Paksuus")}</Field>
            <Field label={<>Vapaa korkeus l<sub>w</sub></>} unit="mm">{num("lw", "Vapaa korkeus")}</Field>
            <Field label="Pituus" unit="mm">{num("L", "Pituus")}</Field>
            <Field label={<>Nurjahduspituus l<sub>0</sub>/l<sub>w</sub></>}>{num("beta", "Nurjahduspituuskerroin")}</Field>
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
              <Select label="Osavarmuusluvut" value={i.reducedGamma ? "r" : "n"} onChange={(x) => set("reducedGamma")(x === "r")}
                options={[["n", "1,5 ja 1,15"], ["r", "1,35 ja 1,10"]]} />
            </Field>
            <Field label="Rasitusluokka"><Select label="Rasitusluokka" value={i.exposure} onChange={set("exposure")} options={opts(Object.keys(COVER_DUR) as Exposure[])} /></Field>
            <Field label="Käyttöikä"><Select label="Käyttöikä" value={i.life100 ? "100" : "50"} onChange={(x) => set("life100")(x === "100")} options={[["50", "50 vuotta"], ["100", "100 vuotta"]]} /></Field>
            <Field label="Ilman kosteus RH" unit="%">{num("RH", "Suhteellinen kosteus")}</Field>
            <Field label={<>Kuormitus alkaa t<sub>0</sub></>} unit="d">{num("t0", "Kuormituksen alkamisikä")}</Field>
            <Field label="Sementti"><Select<Cement> label="Sementti" value={i.cement} onChange={set("cement")} options={opts<Cement>(["S", "N", "R"])} /></Field>
            <Field label="Palonkesto"><Select<Fire> label="Palonkesto" value={i.fire} onChange={set("fire")} options={[["-", "Ei tarkisteta"], ...opts<Fire>(["REI 30", "REI 60", "REI 90", "REI 120", "REI 180", "REI 240"])]} /></Field>
            <Field label="Palorasitus"><Select label="Palorasitus" value={String(i.fireSides)} onChange={(x) => set("fireSides")(x === "2" ? 2 : 1)} options={[["1", "Yksi puoli"], ["2", "Kaksi puolta"]]} /></Field>
          </fieldset>

          <fieldset>
            <legend>Raudoitus</legend>
            <Field label="Kerrokset"><Select label="Kerrokset" value={i.twoLayers ? "2" : "1"} onChange={(x) => set("twoLayers")(x === "2")} options={[["2", "Kaksi pintaa"], ["1", "Keskeinen"]]} /></Field>
            <Field label="Uloimpana"><Select label="Uloimpana" value={i.verticalOutside ? "p" : "v"} onChange={(x) => set("verticalOutside")(x === "p")} options={[["v", "Vaakateräkset"], ["p", "Pystyteräkset"]]} /></Field>
            <Field label="Pystyteräs ø" unit="mm">{num("phiV", "Pystyteräksen halkaisija")}</Field>
            <Field label="Pystyjako k" unit="mm">{num("sV", "Pystyterästen jako")}</Field>
            <Field label="Vaakateräs ø" unit="mm">{num("phiH", "Vaakateräksen halkaisija")}</Field>
            <Field label="Vaakajako k" unit="mm">{num("sH", "Vaakaterästen jako")}</Field>
            <Field label={<>Betonipeite c<sub>nom</sub></>} unit="mm">{num("cover", "Betonipeite")}</Field>
            <Field label={<>Mittapoikkeama Δc<sub>dev</sub></>} unit="mm">{num("dCdev", "Mittapoikkeama")}</Field>
            <div className="suggest">
              <button className="primary" onClick={onSuggest}>Ehdota raudoitus</button>
              <span role="status">{note}</span>
            </div>
          </fieldset>

          <fieldset className="haku-set">
            <legend>Pienin riittävä poikkileikkaus</legend>
            <Haku input={i} search={(x) => searchWall(x, Number(step))} onPick={(s) => { setNote(""); setI(s); }} button="Etsi pienin ratkaisu" auto
              none="Mikään kokeiltu paksuus (enintään 600 mm tai neljäsosa pituudesta) ei riitä. Tarkista lähtötiedot tai nosta betonin lujuutta."
              heads={["Paksuus", "Raudoitus", "Teräs kg/m²"]} note={() => "Pienin on ylimpänä. Isommat koot ovat mukana, jos ne vähentävät terästä vähintään 5 %. Teräsmäärässä ei ole jatkoksia eikä ankkurointeja."}>
              <Field label="Mittojen jako"><Select<Step> label="Mittojen jako" value={step} onChange={setStep} options={STEPS} /></Field>
            </Haku>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Haku muuttaa paksuuden ja raudoituksen sekä kasvattaa betonipeitettä, jos rasitusluokka tai palo sitä vaatii. Pystyraudoitus on enintään 2 % betonin alasta.</p>
          </fieldset>

          <fieldset className="loads">
            <legend>Ominaiskuormat seinämetriä kohti</legend>
            <div className="scroll">
              <table>
                <thead>
                  <tr><th>Nimi</th><th>Tyyppi</th><th>N<small>kN/m</small></th><th>e ylhäällä<small>mm</small></th><th>e alhaalla<small>mm</small></th><th>q ylhäällä<small>kN/m²</small></th><th>q alhaalla<small>kN/m²</small></th><th><span className="sr">Poista</span></th></tr>
                </thead>
                <tbody>
                  {i.loads.map((l, k) => (
                    <tr key={k}>
                      <td><input aria-label={`Kuorman ${k + 1} nimi`} value={l.name} onChange={(e) => setLoad(k, { name: e.target.value })} /></td>
                      <td><Select<LoadType> label={`Kuorman ${k + 1} tyyppi`} value={l.type} onChange={(type) => setLoad(k, { type })} options={(Object.keys(LOAD_TYPES) as LoadType[]).map((t) => [t, LOAD_TYPES[t].label] as const)} /></td>
                      {(["N", "eTop", "eBot", "qTop", "qBot"] as const).map((c) => (
                        <td key={c}><Num label={`Kuorman ${k + 1} ${c}`} value={l[c]} onChange={(x) => setLoad(k, { [c]: x })} /></td>
                      ))}
                      <td><button className="del" aria-label={`Poista kuorma ${l.name}`} onClick={() => setI((s) => ({ ...s, loads: s.loads.filter((_, n) => n !== k) }))}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="add" disabled={i.loads.length >= 8} onClick={() => setI((s) => ({ ...s, loads: [...s.loads, { name: "Kuorma", type: "G", N: 0, eTop: 0, eBot: 0, qTop: 0, qBot: 0 }] }))}>Lisää kuorma</button>
            <p className="hint">Seinän omapaino (25 kN/m³) lisätään automaattisesti. N on puristuksena positiivinen. Epäkeskisyys e ja vaakapaine q ovat samanmerkkisiä, kun ne taivuttavat seinää samaan suuntaan. Tuuli tarkistetaan molempiin suuntiin.</p>
          </fieldset>
        </section>

        <section className="results" aria-label="Tulokset">
          <p className="wall-id">{name}</p>
          {r.errors.length > 0 ? (
            <div className="verdict bad"><strong>Tarkista lähtötiedot</strong><ul>{r.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
          ) : v && g && (
            <>
              <div className={`verdict ${r.ok ? "good" : "bad"}`}>
                <strong>{r.ok ? "Seinä kestää" : "Seinä ei täytä vaatimuksia"}</strong>
                <span>Suurin käyttöaste {pct(r.maxUtil)}. {r.ok ? `${r.comboCount} kuormitusyhdistelmää tarkistettu.` : `Ei täyty: ${r.checks.filter((c) => !c.ok).map((c) => c.title.toLowerCase()).join(", ")}.`}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <SectionDrawing i={i} />
              <InteractionChart r={r} />
              <h2>Tarkistukset</h2>
              <div className="checks">
                {r.checks.map((c) => (
                  <div key={c.id} className="check">
                    <div><strong>{c.title}</strong><small><Sym>{c.clause}</Sym></small></div>
                    <div><Sym>{c.value}</Sym><br /><Sym>{c.limit}</Sym></div>
                    <div className={c.ok ? "ok" : "no"}>{c.ok ? "OK" : "Ei täyty"}{c.util !== null && <small>{pct(c.util)}</small>}</div>
                  </div>
                ))}
              </div>
              <h2>Laskennan välitulokset</h2>
              <dl>
                {([
                  ["Betonin mitoituslujuus fcd = 0,85·fck/γC", `${f(v.fcd, 1)} MPa`],
                  ["Teräksen mitoituslujuus fyd", `${f(v.fyd)} MPa`],
                  ["Pystyraudoitus As,v", `${f(v.AsV)} mm²/m (${f(v.rhoV * 100, 2)} %)`],
                  ["Vaakaraudoitus As,h", `${f(v.AsH)} mm²/m`],
                  ["Tehollinen korkeus d", `${f(v.d)} mm`],
                  ["Seinän omapaino", `${f(v.selfWeight, 1)} kN/m`],
                  ["Nurjahduspituus l0", `${f(v.l0)} mm`],
                  ["Hoikkuus λ", f(v.lambda, 1)],
                  ["Rajahoikkuus λlim, pienin", f(Math.min(...r.points.map((p) => p.lambdaLim ?? Infinity)), 1)],
                  ["Mittaepätarkkuus ei (5.2)", `${f(v.ei, 1)} mm`],
                  ["Vähimmäisepäkeskisyys e0 (6.1(4))", `${f(v.e0, 1)} mm`],
                  ["Virumaluku φ(∞,t0) (liite B)", f(v.phiInf, 2)],
                  ["Keskeinen puristuskestävyys NRd", `${f(v.NRdMax)} kN/m`],
                  ["Määräävä kohta ja yhdistelmä", `${g.where}, ${g.combo}`],
                  ["1. kertaluvun momentti M0Ed", `${f(g.M0, 1)} kNm/m`],
                  ...(g.where === "Keskialue" ? [
                    ["Virumisaste φef", f(g.phiEf, 2)],
                    ["Kertoimet Kr ja Kφ", g.slender ? `${f(g.Kr, 2)} ja ${f(g.Kphi, 2)}` : "ei hoikka"],
                    ["2. kertaluvun epäkeskisyys e2", g.slender ? `${f(g.e2, 1)} mm` : "0, koska λ ≤ λlim"],
                  ] : []),
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt><Sym>{a}</Sym></dt><dd>{b}</dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee jäykistettyä, ylhäältä ja alhaalta tuettua seinää, jonka momentit lasketaan nivelpäisenä 1 m kaistana. Se ei tarkista seinän tason suuntaista leikkausta ja jäykistystä, pistekuormia, aukkojen pieliä, halkeamaleveyttä, ankkurointia eikä jatkoksia. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
