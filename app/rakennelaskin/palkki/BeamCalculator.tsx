"use client";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_INPUT, designBeam, suggest, validate, type BeamInput, type Fire } from "@/lib/palkki/design";
import { SYSTEMS, type BeamLoad, type System } from "@/lib/palkki/statics";
import { searchBeam } from "@/lib/haku";
import { Haku, STEPS, type Step } from "../Haku";
import { COVER_DUR, type Exposure } from "@/lib/seina/design";
import { LOAD_TYPES, type LoadType } from "@/lib/seina/loads";
import { CONCRETES, type Cement } from "@/lib/seina/materials";
import { Field, Num, Select, Sym } from "../seina/fields";
import { ForceDiagrams, SectionDrawing } from "./figures";

// Vanha nimi säilytetty, jotta selaimiin tallennetut lähtötiedot eivät katoa.
const KEY = "rakennelaskuri.palkki.v1";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: T[]) => a.map((x) => [x, x] as const);

export default function BeamCalculator() {
  const [name, setName] = useState("P1");
  const [i, setI] = useState<BeamInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>("20");
  const [vary, setVary] = useState<"h" | "b">("h");

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input && Array.isArray(s.input.loads)) {
        const merged = { ...DEFAULT_INPUT, ...s.input } as BeamInput;
        if (!validate(merged).length) { setI(merged); setName(String(s.name ?? "P1")); }
      }
    } catch { /* viallinen tallennus ohitetaan */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ name, input: i })); } catch { /* tallennus ei käytössä */ }
  }, [i, name, loaded]);

  const r = useMemo(() => designBeam(i), [i]);
  const set = <K extends keyof BeamInput>(k: K) => (v: BeamInput[K]) => { setNote(""); setI((p) => ({ ...p, [k]: v })); };
  const setLoad = (k: number, p: Partial<BeamLoad>) => { setNote(""); setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p } : l)) })); };
  const num = (k: { [K in keyof BeamInput]: BeamInput[K] extends number ? K : never }[keyof BeamInput], label: string) =>
    <Num label={label} value={i[k] as number} onChange={set(k) as (v: number) => void} />;

  const onSuggest = () => {
    const s = suggest(i);
    if (!s) return setNote("Mikään kokeiltu raudoitus ei riitä. Kasvata palkin korkeutta tai leveyttä, tai lisää haan leikkeitä.");
    setI(s);
    const left = designBeam(s).checks.filter((c) => !c.ok).map((c) => c.title.toLowerCase());
    setNote(`Kevein riittävä: alhaalla ${s.nB} T${s.phiB}, ylhäällä ${s.nT} T${s.phiT}, haat T${s.phiS} k${s.sS}.${left.length ? ` Korjaa vielä: ${left.join(", ")}.` : ""}`);
  };

  const v = r.values, freeEnd = i.system === "simple" || i.system === "propped";
  return (
    <main className="calc">
      <div className="head">
        <h1>Teräsbetonipalkki <span>SFS-EN 1992-1-1 + Suomen kansallinen liite</span></h1>
        <div className="actions">
          <button onClick={() => { setI(DEFAULT_INPUT); setName("P1"); setNote(""); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Palkki</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Tuenta"><Select<System> label="Tuenta" value={i.system} onChange={set("system")} options={Object.entries(SYSTEMS) as [System, string][]} /></Field>
            <Field label={i.system === "cantilever" ? "Ulokkeen pituus L" : "Jänneväli L"} unit="mm">{num("L", "Jänneväli")}</Field>
            <Field label="Korkeus h" unit="mm">{num("h", "Korkeus")}</Field>
            <Field label={<>Leveys b<sub>w</sub></>} unit="mm">{num("bw", "Leveys")}</Field>
            <Field label="Poikkileikkaus"><Select label="Poikkileikkaus" value={i.flange ? "t" : "s"} onChange={(x) => set("flange")(x === "t")} options={[["s", "Suorakaide"], ["t", "T, laatta mukana"]]} /></Field>
            {i.flange && <Field label={<>Toimiva leveys b<sub>eff</sub></>} unit="mm">{num("bf", "Laatan toimiva leveys")}</Field>}
            {i.flange && <Field label={<>Laatan paksuus h<sub>f</sub></>} unit="mm">{num("hf", "Laatan paksuus")}</Field>}
            <Field label="Taipumaraja"><Select label="Taipumaraja" value={String(i.deflLimit)} onChange={(x) => set("deflLimit")(Number(x))} options={["150", "200", "250", "300", "400", "500"].map((x) => [x, `L/${x}`] as const)} /></Field>
            <Field label="Seuraamusluokka">
              <Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => set("KFI")(Number(x))}
                options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} />
            </Field>
          </fieldset>

          <fieldset className="loads">
            <legend>Ominaiskuormat</legend>
            <div className="scroll">
              <table className="beam-loads">
                <thead>
                  <tr><th>Nimi</th><th>Tyyppi</th><th>Tasainen q<small>kN/m</small></th><th>Piste P<small>kN</small></th><th>P:n etäisyys a<small>mm vasemmalta</small></th><th><span className="sr">Poista</span></th></tr>
                </thead>
                <tbody>
                  {i.loads.map((l, k) => (
                    <tr key={k}>
                      <td><input aria-label={`Kuorman ${k + 1} nimi`} value={l.name} onChange={(e) => setLoad(k, { name: e.target.value })} /></td>
                      <td><Select<LoadType> label={`Kuorman ${k + 1} tyyppi`} value={l.type} onChange={(type) => setLoad(k, { type })} options={(Object.keys(LOAD_TYPES) as LoadType[]).map((t) => [t, LOAD_TYPES[t].label] as const)} /></td>
                      {([["q", "tasainen kuorma"], ["P", "pistekuorma"], ["a", "etäisyys"]] as const).map(([c, t]) => (
                        <td key={c}><Num label={`Kuorman ${k + 1} ${t}`} value={l[c]} onChange={(x) => setLoad(k, { [c]: x })} /></td>
                      ))}
                      <td><button className="del" aria-label={`Poista kuorma ${l.name}`} onClick={() => setI((s) => ({ ...s, loads: s.loads.filter((_, n) => n !== k) }))}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="add" disabled={i.loads.length >= 12} onClick={() => setI((s) => ({ ...s, loads: [...s.loads, { name: "Kuorma", type: "G", q: 0, P: 0, a: 0 }] }))}>Lisää kuorma</button>
            <p className="hint">Palkin omapaino b<sub>w</sub>·h (25 kN/m³) lisätään automaattisesti, laatan paino ei. Tasainen kuorma vaikuttaa koko palkin matkalla. Alaspäin vaikuttava kuorma on positiivinen.{i.system === "cantilever" ? " Uloke on kiinni vasemmasta päästä." : ""}</p>
          </fieldset>

          <fieldset>
            <legend>Raudoitus</legend>
            <Field label="Alapinnan tangot" unit="kpl">{num("nB", "Alapinnan tankojen määrä")}</Field>
            <Field label="Alapinnan ø" unit="mm">{num("phiB", "Alapinnan tangon halkaisija")}</Field>
            <Field label="Yläpinnan tangot" unit="kpl">{num("nT", "Yläpinnan tankojen määrä")}</Field>
            <Field label="Yläpinnan ø" unit="mm">{num("phiT", "Yläpinnan tangon halkaisija")}</Field>
            <Field label="Haan ø" unit="mm">{num("phiS", "Haan halkaisija")}</Field>
            <Field label="Hakajako k" unit="mm">{num("sS", "Hakajako")}</Field>
            <Field label="Haan leikkeet" unit="kpl">{num("legs", "Haan leikkeiden määrä")}</Field>
            <Field label="Puristusteräkset"><Select label="Puristusteräkset" value={i.useComp ? "k" : "e"} onChange={(x) => set("useComp")(x === "k")} options={[["e", "Ei hyödynnetä"], ["k", "Hyödynnetään"]]} /></Field>
            <Field label={<>Betonipeite c<sub>nom</sub></>} unit="mm">{num("cover", "Betonipeite hakaan")}</Field>
            <Field label={<>Mittapoikkeama Δc<sub>dev</sub></>} unit="mm">{num("dCdev", "Mittapoikkeama")}</Field>
            {freeEnd && <Field label="Ankkurointi tuella" unit="mm">{num("lbd", "Käytettävissä oleva ankkurointipituus tuella")}</Field>}
            <div className="suggest">
              <button className="primary" onClick={onSuggest}>Ehdota raudoitus</button>
              <span role="status">{note}</span>
            </div>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Tangot jaetaan automaattisesti useampaan kerrokseen, jos ne eivät mahdu yhteen.{freeEnd ? " Ankkurointi tuella on alatankojen suora pituus tuen reunasta tangon päähän." : ""}</p>
          </fieldset>

          <fieldset className="haku-set">
            <legend>Pienin riittävä poikkileikkaus</legend>
            <Haku input={i} search={(x) => searchBeam(x, Number(step), vary)} onPick={(s) => { setNote(""); setI(s); }} button="Etsi pienin ratkaisu" auto
              none="Mikään kokeiltu koko ei riitä. Kokeile toista muuttuvaa mittaa, pidempää ankkurointia tuella tai lujempaa betonia."
              heads={["Leveys × korkeus", "Raudoitus", "Teräs kg/m"]} note={() => "Pienin on ylimpänä. Isommat koot ovat mukana, jos ne vähentävät terästä vähintään 5 %. Teräsmäärässä ei ole jatkoksia eikä ankkurointeja."}>
              <Field label="Muuttuva mitta"><Select<"h" | "b"> label="Muuttuva mitta" value={vary} onChange={setVary} options={[["h", "Korkeus"], ["b", "Leveys"]]} /></Field>
              <Field label="Mittojen jako"><Select<Step> label="Mittojen jako" value={step} onChange={setStep} options={STEPS} /></Field>
            </Haku>
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Haku muuttaa valitun mitan ja raudoituksen sekä kasvattaa betonipeitettä, jos rasitusluokka tai palo sitä vaatii. Hakojen leikkeet ja ankkurointipituus pysyvät ennallaan.</p>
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
        </section>

        <section className="results" aria-label="Tulokset">
          <p className="wall-id">{name}</p>
          {r.errors.length > 0 ? (
            <div className="verdict bad"><strong>Tarkista lähtötiedot</strong><ul>{r.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
          ) : v && (
            <>
              <div className={`verdict ${r.ok ? "good" : "bad"}`}>
                <strong>{r.ok ? "Palkki kestää" : "Palkki ei täytä vaatimuksia"}</strong>
                <span>Suurin käyttöaste {pct(r.maxUtil)}. {r.ok ? "" : `Ei täyty: ${r.checks.filter((c) => !c.ok).map((c) => c.title.toLowerCase()).join("; ")}.`}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <SectionDrawing i={i} r={r} />
              <ForceDiagrams r={r} />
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
                  ["Betonin vetolujuus fctm", `${f(v.fctm, 1)} MPa`],
                  ["Palkin omapaino", `${f(r.effects!.selfWeight, 2)} kN/m`],
                  ["Alapinnan raudoitus ja tehollinen korkeus", `${f(v.AsB)} mm², d = ${f(v.dB)} mm`],
                  ["Yläpinnan raudoitus ja tehollinen korkeus", `${f(v.AsT)} mm², d = ${f(v.dT)} mm`],
                  ["Hakaraudoitus Asw/s", `${f(v.Asw)} mm²/m`],
                  ["Puristusvyöhykkeen korkeus x (ala / ylä vedetty)", `${f(v.xPos)} / ${f(v.xNeg)} mm`],
                  ["Leikkauskestävyys ilman hakoja VRd,c", `${f(v.VRdc, 1)} kN`],
                  ["Leikkauskestävyys haoilla VRd,s", `${f(v.VRds, 1)} kN (cot θ = ${f(v.cot, 2)})`],
                  ["Suurin tukireaktio, vasen (murtorajatila)", `${f(Math.max(r.effects!.Vmax[0], 0), 1)} kN`],
                  ...(i.system === "cantilever" ? [] : [["Suurin tukireaktio, oikea (murtorajatila)", `${f(Math.max(-r.effects!.Vmin[r.effects!.Vmin.length - 1], 0), 1)} kN`]]),
                  ["Virumaluku φ(∞,t0) (liite B)", f(v.phiInf, 2)],
                  ["Kutistuma εcs", `${f(v.eps * 1000, 2)} ‰`],
                  ["Halkeilumomentti Mcr", `${f(v.Mcr, 1)} kNm`],
                  ["Halkeilun jakautumiskerroin ζ", f(v.zeta, 2)],
                  ["Kutistuman osuus taipumasta", `${f(v.wShrink, 1)} mm`],
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt><Sym>{a}</Sym></dt><dd>{b}</dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee yhtä jänneväliä tai uloketta, jossa poikkileikkaus ja raudoitus ovat samat koko matkalla. Se ei tarkista jatkuvan palkin kuormitustapauksia, vääntöä, tukipainetta, laatan ja uuman välistä leikkausta (6.2.4), kiepahdusta, reikiä, jatkoksia eikä yläterästen ankkurointia jäykkään tukeen. Jos vapaa tuki on valettu yhteen palkin kanssa, yläpintaan tarvitaan vähintään 15 % kentän raudoituksesta (9.2.1.2(1)). Suoraan tuen kohdalle merkitty pistekuorma ei ole mukana tukireaktiossa. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
