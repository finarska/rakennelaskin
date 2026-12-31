"use client";
import { useEffect, useMemo, useState } from "react";
import { SYSTEMS, type BeamLoad, type System } from "@/lib/palkki/statics";
import { LOAD_TYPES, type LoadType } from "@/lib/seina/loads";
import { STEELS, type Steel } from "@/lib/teras/materials";
import { profilesOf, SERIES_LABEL, type AnySeries } from "@/lib/teras/profiles";
import { DEFAULT_INPUT, designSteelBeam, RESTRAINTS, suggest, validate, type LoadLevel, type Restraint, type SteelBeamInput, type SteelFire } from "@/lib/teraspalkki/design";
import { ForceDiagrams } from "../palkki/figures";
import { searchSteelBeam } from "@/lib/haku";
import { Haku } from "../Haku";
import { Field, Num, Select, Sym } from "../seina/fields";
import { SteelSection } from "./SteelSection";

const KEY = "rakennelaskin.teraspalkki.v1";
const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (u: number) => (Number.isFinite(u) ? `${f(Math.ceil(u * 100 - 1e-9))} %` : "ylittyy");
const opts = <T extends string>(a: readonly T[]) => a.map((x) => [x, x] as const);
const hollow = (s: AnySeries) => s === "SHS" || s === "RHS" || s === "CHS";

export default function SteelBeamCalculator() {
  const [name, setName] = useState("TP1");
  const [i, setI] = useState<SteelBeamInput>(DEFAULT_INPUT);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (s?.input && Array.isArray(s.input.loads)) {
        const merged = { ...DEFAULT_INPUT, ...s.input } as SteelBeamInput;
        if (!validate(merged).length) { setI(merged); setName(String(s.name ?? "TP1")); }
      }
    } catch { /* viallinen tallennus ohitetaan */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ name, input: i })); } catch { /* tallennus ei käytössä */ }
  }, [i, name, loaded]);

  const r = useMemo(() => designSteelBeam(i), [i]);
  const patch = (p: Partial<SteelBeamInput>) => { setNote(""); setI((s) => ({ ...s, ...p })); };
  const set = <K extends keyof SteelBeamInput>(k: K) => (v: SteelBeamInput[K]) => patch({ [k]: v });
  const setLoad = (k: number, p: Partial<BeamLoad>) => { setNote(""); setI((s) => ({ ...s, loads: s.loads.map((l, n) => (n === k ? { ...l, ...p } : l)) })); };
  const num = (k: { [K in keyof SteelBeamInput]: SteelBeamInput[K] extends number ? K : never }[keyof SteelBeamInput], label: string) =>
    <Num label={label} value={i[k] as number} onChange={set(k) as (v: number) => void} />;

  /** Sarjaa vaihdettaessa valitaan korkeudeltaan lähin profiili. */
  const onSeries = (series: AnySeries) => {
    const h = r.profile?.h ?? 300;
    patch({ series, profile: profilesOf(series, i.forming).reduce((a, b) => (Math.abs(b.h - h) < Math.abs(a.h - h) ? b : a)).name });
  };
  const onSystem = (system: System) => patch({ system, ...(system === "cantilever" ? { deflLimit: 150 } : i.system === "cantilever" ? { deflLimit: 400 } : {}) });
  const onSuggest = () => {
    if (validate(i).length) return setNote("Korjaa ensin lähtötiedot.");
    const s = suggest(i);
    if (!s) return setNote(i.fire !== "-" && !i.protectedFire
      ? "Mikään sarjan profiili ei riitä. Suojaamaton teräs kestää palossa harvoin: kokeile palosuojattua."
      : "Mikään sarjan profiili ei riitä. Vaihda sarjaa, lisää kiepahdustukia tai jäykisteet.");
    setI(s);
    setNote(`Kevein riittävä: ${s.profile}, ${f(profilesOf(s.series, s.forming).find((p) => p.name === s.profile)!.mass, 1)} kg/m.`);
  };

  const v = r.values, p = r.profile, pointLoad = i.loads.some((l) => l.P !== 0), freeEnd = i.system === "simple" || i.system === "propped";
  return (
    <main className="calc">
      <div className="head">
        <h1>Teräspalkki <span>SFS-EN 1993-1-1 + Suomen kansallinen liite</span></h1>
        <div className="actions">
          <button onClick={() => { setI(DEFAULT_INPUT); setName("TP1"); setNote(""); }}>Palauta esimerkki</button>
          <button onClick={() => window.print()}>Tulosta laskelma</button>
        </div>
      </div>

      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Palkki</legend>
            <Field label="Tunnus"><input aria-label="Tunnus" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Tuenta"><Select<System> label="Tuenta" value={i.system} onChange={onSystem} options={Object.entries(SYSTEMS) as [System, string][]} /></Field>
            <Field label={i.system === "cantilever" ? "Ulokkeen pituus L" : "Jänneväli L"} unit="mm">{num("L", "Jänneväli")}</Field>
            <Field label="Seuraamusluokka">
              <Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => set("KFI")(Number(x))} options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} />
            </Field>
            <Field label="Sarja"><Select<AnySeries> label="Sarja" value={i.series} onChange={onSeries} options={Object.entries(SERIES_LABEL) as [AnySeries, string][]} /></Field>
            <Field label="Profiili"><Select label="Profiili" value={i.profile} onChange={set("profile")} options={profilesOf(i.series, i.forming).map((x) => [x.name, x.name] as const)} /></Field>
            {hollow(i.series) && <Field label="Putken valmistus"><Select<"cold" | "hot"> label="Putken valmistus" value={i.forming} onChange={set("forming")} options={[["cold", "Kylmämuovattu"], ["hot", "Kuumamuovattu"]]} /></Field>}
            <Field label="Teräslaji"><Select<Steel> label="Teräslaji" value={i.steel} onChange={set("steel")} options={opts(STEELS)} /></Field>
            <div className="suggest">
              <button className="primary" onClick={onSuggest}>Ehdota profiili</button>
              <span role="status">{note}</span>
            </div>
            <Haku input={i} search={searchSteelBeam} onPick={(s) => { setNote(""); setI(s); }} button="Vertaa kaikkia sarjoja" auto={false}
              none="Minkään sarjan profiili ei riitä. Kokeile lujempaa teräslajia tai lisää tuentaa."
              heads={["Profiili", "Korkeus", "Massa kg/m"]} note={() => `Kunkin sarjan kevein riittävä profiili teräslajilla ${i.steel}, kevein ylimpänä.${i.stiffened ? "" : " Putkilta ei ole tarkistettu seinämän paikallista kestävyyttä tuella ja pistekuormien kohdalla."}`} />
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
            <p className="hint">Palkin omapaino lisätään automaattisesti. Tasainen kuorma vaikuttaa koko palkin matkalla. Alaspäin vaikuttava kuorma on positiivinen.{i.system === "cantilever" ? " Uloke on kiinni vasemmasta päästä." : ""}</p>
          </fieldset>

          <fieldset>
            <legend>Kiepahdustuenta</legend>
            <Field label="Sivuttaistuenta"><Select<Restraint> label="Sivuttaistuenta" value={i.restraint} onChange={set("restraint")} options={Object.entries(RESTRAINTS) as [Restraint, string][]} /></Field>
            {i.restraint === "points" && <Field label="Kiepahdusvälejä" unit="kpl">{num("nSeg", "Kiepahdusvälien määrä")}</Field>}
            {i.restraint !== "full" && <Field label="Kuorma vaikuttaa"><Select<LoadLevel> label="Kuorman vaikutuskorkeus" value={i.level} onChange={set("level")} options={[["top", "Ylälaipalla"], ["mid", "Painopisteessä"], ["bottom", "Alalaipalla"]]} /></Field>}
            <p className="hint" style={{ gridColumn: "1 / -1" }}>{{
              none: `Palkin kiertyminen on estetty tuilla.${i.system === "cantilever" ? " Ulokkeen pää on vapaa." : ""}`,
              points: `Tuet jakavat palkin yhtä pitkiin väleihin ja estävät sekä sivusiirtymän että kiertymisen.${i.system === "cantilever" ? " Myös ulokkeen pää on tuettu." : ""}`,
              top: "Laatta tai levy tukee yläpinnan sivusuunnassa koko matkalla. Alapinnan puristus tarkistetaan tukien välillä ilman tukea.",
              full: "Kiepahdusta ei tarkisteta.",
            }[i.restraint]}</p>
          </fieldset>

          <fieldset>
            <legend>Tuet, taipuma ja palo</legend>
            {!hollow(i.series) && <Field label="Uumajäykisteet"><Select label="Uumajäykisteet" value={i.stiffened ? "k" : "e"} onChange={(x) => set("stiffened")(x === "k")} options={[["e", "Ei jäykisteitä"], ["k", "Tuilla ja kuormilla"]]} /></Field>}
            {!hollow(i.series) && !i.stiffened && freeEnd && <Field label="Tukipinnan pituus" unit="mm">{num("ssSupport", "Tukipinnan pituus palkin suunnassa")}</Field>}
            {!hollow(i.series) && !i.stiffened && pointLoad && <Field label="Pistekuorman pituus" unit="mm">{num("ssLoad", "Pistekuorman pituus palkin suunnassa")}</Field>}
            <Field label="Taipumaraja"><Select label="Taipumaraja" value={String(i.deflLimit)} onChange={(x) => set("deflLimit")(Number(x))} options={["150", "200", "250", "300", "400", "500"].map((x) => [x, `L/${x}`] as const)} /></Field>
            <Field label="Esikorotus" unit="mm">{num("camber", "Esikorotus")}</Field>
            <Field label="Palonkesto"><Select<SteelFire> label="Palonkesto" value={i.fire} onChange={set("fire")} options={[["-", "Ei tarkisteta"], ...opts<SteelFire>(["R 15", "R 30", "R 60", "R 90", "R 120"])]} /></Field>
            {i.fire !== "-" && <Field label="Palosuojaus"><Select label="Palosuojaus" value={i.protectedFire ? "k" : "e"} onChange={(x) => set("protectedFire")(x === "k")} options={[["k", "Palosuojattu"], ["e", "Suojaamaton"]]} /></Field>}
            {i.fire !== "-" && i.series !== "CHS" && <Field label="Palolle alttiina"><Select label="Palolle alttiina" value={String(i.sides)} onChange={(x) => set("sides")(x === "3" ? 3 : 4)} options={[["3", "3 sivua"], ["4", "4 sivua"]]} /></Field>}
            <p className="hint" style={{ gridColumn: "1 / -1" }}>Suomen kansallisen liitteen taipumarajoja: välipohjan pääkannattaja L/400, vesikaton pääkannattaja L/300, katto-orsi L/200, uloke L/150.</p>
          </fieldset>
        </section>

        <section className="results" aria-label="Tulokset">
          <p className="wall-id">{name}</p>
          {r.errors.length > 0 ? (
            <div className="verdict bad"><strong>Tarkista lähtötiedot</strong><ul>{r.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
          ) : v && p && (
            <>
              <div className={`verdict ${r.ok ? "good" : "bad"}`}>
                <strong>{r.ok ? "Palkki kestää" : "Palkki ei täytä vaatimuksia"}</strong>
                <span>Suurin käyttöaste {pct(r.maxUtil)}. {r.ok ? "" : `Ei täyty: ${r.checks.filter((c) => !c.ok).map((c) => c.title.toLowerCase()).join("; ")}.`}</span>
              </div>
              {r.warnings.length > 0 && <ul className="warn">{r.warnings.map((w) => <li key={w}><Sym>{w}</Sym></li>)}</ul>}
              <SteelSection p={p} />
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
                  ["Myötölujuus fy", `${f(v.fy)} MPa`],
                  ["Poikkileikkausluokka taivutuksessa", String(v.cls)],
                  ["Massa", `${f(p.mass, 1)} kg/m, yhteensä ${f((p.mass * i.L) / 1000)} kg`],
                  ["Pinta-ala A", `${f(p.A)} mm²`],
                  ["Jäyhyysmomentti Iy", `${f(p.Iy / 1e4)} cm⁴`],
                  ["Taivutusvastus Wel / Wpl", `${f(p.Wely / 1e3)} / ${f(p.Wply / 1e3)} cm³`],
                  ["Vääntöjäyhyys It", `${f(p.It / 1e4, 1)} cm⁴`],
                  ...(v.ltb ? [
                    ["Kriittinen kiepahdusmomentti Mcr", `${f(v.ltb.Mcr / 1e6, 1)} kNm`],
                    ["Kiepahdushoikkuus λLT", f(v.ltb.lambda, 2)],
                    ["Määräävä kiepahdusväli", `${f(v.ltb.from)}–${f(v.ltb.from + v.ltb.L)} mm, ${v.ltb.combo}`],
                  ] : []),
                  ["Suurin tukireaktio, vasen (murtorajatila)", `${f(v.RA, 1)} kN`],
                  ...(v.RB === null ? [] : [["Suurin tukireaktio, oikea (murtorajatila)", `${f(v.RB, 1)} kN`]]),
                  ["Taipuma ilman esikorotusta", `${f(v.w, 1)} mm`],
                  ["Taipuma muuttuvista kuormista", `${f(v.wQ, 1)} mm`],
                  ["Alin ominaistaajuus (arvio)", Number.isFinite(v.f1) ? `${f(v.f1, 1)} Hz` : "–"],
                  ...(v.thetaCr === null ? [] : [
                    ["Kriittinen lämpötila θcr", `${f(v.thetaCr)} °C`],
                    [`Suojaamattoman teräksen lämpötila, ${i.fire}`, `${f(v.thetaA!)} °C`],
                    ["Poikkileikkaustekijä Am/V", `${f(v.AmV)} 1/m`],
                  ]),
                ] as [string, string][]).map(([a, b]) => <div key={a}><dt><Sym>{a}</Sym></dt><dd>{b}</dd></div>)}
              </dl>
            </>
          )}
          <h2>Rajaukset</h2>
          <p className="hint">Laskuri koskee yhtä jänneväliä tai uloketta, jossa profiili on sama koko matkalla. Se ei tarkista poikkileikkausluokkaa 4, normaalivoimaa, vääntöä, vinoa taivutusta, putken seinämän paikallista kestävyyttä, reikiä, liitoksia, jäykisteitä eikä palosuojauksen paksuutta. Suoraan tuen kohdalle merkitty pistekuorma ei ole mukana tukireaktiossa. Profiilien saatavuus on varmistettava toimittajalta. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
      </div>
    </main>
  );
}
