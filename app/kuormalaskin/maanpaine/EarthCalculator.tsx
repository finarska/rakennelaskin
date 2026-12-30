"use client";
import { useMemo } from "react";
import { EARTH_DEFAULT, earth, validateEarth, type Bal, type EarthInput, type Level, type Soil } from "@/lib/kuormat/earth";
import { Field, Num, Select } from "@/app/rakennelaskin/seina/fields";
import { Calc, Problems, Rows, Warnings, fmt, numField, useStored } from "../shared";

/** Painekuvio: maa, pintakuorma ja vesi päällekkäin seinästä oikealle. */
function Diagram({ levels, H, bal }: { levels: Level[]; H: number; bal: Bal[] | null }) {
  // Tasaava paine piirretään samassa mittakaavassa seinän vasemmalle puolelle.
  const max = Math.max(...levels.map((l) => l.e + l.q + l.u), 1e-9), maxB = bal ? Math.max(...bal.map((l) => l.e + l.u)) : 0;
  const k = bal ? Math.min(250 / max, 130 / Math.max(maxB, 1e-9)) : 330 / max, wx = bal ? 220 : 126, X = (p: number) => wx + 24 + p * k, XB = (p: number) => wx - p * k, Y = (z: number) => 24 + (z / H) * 260;
  const band = (lo: (l: Level) => number, hi: (l: Level) => number) => `M${levels.map((l) => `${X(lo(l))} ${Y(l.z)}`).join("L")}L${[...levels].reverse().map((l) => `${X(hi(l))} ${Y(l.z)}`).join("L")}Z`;
  const bandB = (lo: (l: Bal) => number, hi: (l: Bal) => number) => `M${bal!.map((l) => `${XB(lo(l))} ${Y(l.z)}`).join("L")}L${[...bal!].reverse().map((l) => `${XB(hi(l))} ${Y(l.z)}`).join("L")}Z`;
  const hasQ = levels.some((l) => l.q > 0), hasUB = !!bal?.some((l) => l.u > 0), hasU = hasUB || levels.some((l) => l.u > 0);
  const zx = bal ? 44 : 118;
  const marks = levels.filter((l, k) => { const n = levels[k + 1]; return !(n && n.z === l.z && Math.abs(n.e + n.q - l.e - l.q) < 1e-6); });
  return (
    <figure>
      <figcaption>Vaakapaine seinää vastaan, ominaisarvot kN/m²</figcaption>
      <div className="legend"><span><b className="k-box" style={{ background: "var(--concrete)" }} />Maa</span>{hasQ && <span><b className="k-box" style={{ background: "var(--s2)" }} />Pintakuorma</span>}{hasU && <span><b className="k-box" style={{ background: "var(--s1)" }} />Vesi</span>}</div>
      <svg viewBox="0 0 600 306" role="img" aria-label={`Painekuvio: ${levels.map((l) => `${fmt(l.z)} m ${fmt(l.e + l.q + l.u, 1)} kN/m²`).join(", ")}`}>
        <rect className="conc" x={wx} y={24} width={24} height={260} style={{ strokeWidth: 1 }} />
        <path d={band(() => 0, (l) => l.e)} style={{ fill: "var(--concrete)", stroke: "var(--surface)" }} />
        {hasQ && <path d={band((l) => l.e, (l) => l.e + l.q)} style={{ fill: "var(--s2)", stroke: "var(--surface)" }} />}
        {hasU && <path d={band((l) => l.e + l.q, (l) => l.e + l.q + l.u)} style={{ fill: "var(--s1)", stroke: "var(--surface)" }} />}
        {bal && <>
          <path d={bandB(() => 0, (l) => l.e)} style={{ fill: "var(--concrete)", stroke: "var(--surface)" }} />
          {hasUB && <path d={bandB((l) => l.e, (l) => l.e + l.u)} style={{ fill: "var(--s1)", stroke: "var(--surface)" }} />}
          <path className="dim" style={{ strokeWidth: 1 }} d={`M${XB(0)} ${Y(bal[0].z)}h-150`} />
          <text className="load-text" x={XB(maxB) - 6} y={Y(H) + 14} textAnchor="end">{fmt(maxB, 1)}</text>
          <text x={XB(0) - 6} y={Y(bal[0].z) - 6} textAnchor="end">Tasaava paine</text>
        </>}
        {marks.map((l, k) => {
          const twin = marks[k + 1]?.z === l.z ? -4 : marks[k - 1]?.z === l.z ? 14 : 4;
          return <g key={k}><text className="load-text" x={X(l.e + l.q + l.u) + 6} y={Y(l.z) + twin}>{fmt(l.e + l.q + l.u, 1)}</text>{twin !== 14 && <text x={zx} y={Y(l.z) + 4} textAnchor="end">{fmt(l.z)} m</text>}</g>;
        })}
      </svg>
    </figure>
  );
}

const neg = (x: { E: number; M: number }) => ({ E: -x.E, M: -x.M });
const okSoils = (v: EarthInput) => Array.isArray(v.soils) && v.soils.every((s) => s && typeof s === "object") && [v.state, v.state2].every((x) => x === "lepo" || x === "aktiivi");

export default function EarthCalculator() {
  const [i, setI] = useStored<EarthInput>("rakennelaskin.kuormat.maanpaine.v1", EARTH_DEFAULT, (v) => okSoils(v) && !validateEarth(v).length);
  const r = useMemo(() => earth(i), [i]), N = numField(i, setI), v = r.values;
  const setSoil = (k: number, p: Partial<Soil>) => setI((s) => ({ ...s, soils: s.soils.map((x, n) => (n === k ? { ...x, ...p } : x)) }));
  const active = i.state === "aktiivi";
  const cols: ["t" | "g" | "gsat" | "phi" | "c", string][] = [["t", "paksuus"], ["g", "tilavuuspaino"], ["gsat", "kyllästetty tilavuuspaino"], ["phi", "kitkakulma"], ...(active ? [["c", "koheesio"] as ["c", string]] : [])];
  return (
    <Calc title="Maanpaine" code="SFS-EN 1997-1">
      <section className="inputs" aria-label="Lähtötiedot">
        <fieldset>
          <legend>Seinä ja kuormat</legend>
          {N("H", "Maata vasten oleva korkeus H", "m", "Korkeus H maata vasten")}
          <Field label="Maanpaine"><Select label="Maanpaine" value={i.state} onChange={(state) => setI((p) => ({ ...p, state }))} options={[["lepo", "Lepopaine"], ["aktiivi", "Aktiivipaine"]]} /></Field>
          {N("beta", "Maanpinnan kaltevuus β", "°")}
          {active && N("delta", "Seinäkitka δ/φ")}
          {N("q", "Pintakuorma q", "kN/m²")}
          {N("comp", "Tiivistyspaine vähintään", "kN/m²")}
          <Field label="Pohjavesi"><Select label="Pohjavesi" value={i.water ? "k" : "e"} onChange={(x) => setI((p) => ({ ...p, water: x === "k" }))} options={[["e", "Kuivatettu, ei vettä"], ["k", "Vedenpinta"]]} /></Field>
          {i.water && N("zw", "Vedenpinnan syvyys", "m")}
          <Field label="Seuraamusluokka"><Select label="Seuraamusluokka" value={String(i.KFI)} onChange={(x) => setI((p) => ({ ...p, KFI: Number(x) }))} options={[["1.1", "CC3, KFI 1,1"], ["1", "CC2, KFI 1,0"], ["0.9", "CC1, KFI 0,9"]]} /></Field>
          <p className="hint" style={{ gridColumn: "1 / -1" }}>Käytä lepopainetta, kun seinä on tuettu, kuten kellarin seinä. Aktiivipaine sopii tukimuurille, joka pääsee siirtymään. Tiivistyspaine on pienin vaakapaine tiivistetyssä täytössä. Jätä se nollaksi, jos sitä ei tarvita.</p>
        </fieldset>
        <fieldset className="loads">
          <legend>Maakerrokset ylhäältä alas</legend>
          <div className="scroll"><table className="load-table">
            <thead><tr><th>Maalaji</th><th>Paksuus<small>m</small></th><th>γ<small>kN/m³</small></th><th>γ<sub>sat</sub><small>kN/m³</small></th><th>φ′<small>°</small></th>{active && <th>c′<small>kN/m²</small></th>}<th><span className="sr">Poista</span></th></tr></thead>
            <tbody>{i.soils.map((s, k) => (
              <tr key={k}>
                <td><input aria-label={`Kerroksen ${k + 1} nimi`} value={s.name} onChange={(e) => setSoil(k, { name: e.target.value })} /></td>
                {cols.map(([c, t]) => <td key={c}><Num label={`Kerroksen ${k + 1} ${t}`} value={s[c]} onChange={(x) => setSoil(k, { [c]: x })} /></td>)}
                <td><button className="del" aria-label={`Poista kerros ${k + 1}`} disabled={i.soils.length < 2} onClick={() => setI((p) => ({ ...p, soils: p.soils.filter((_, n) => n !== k) }))}>×</button></td>
              </tr>
            ))}</tbody>
          </table></div>
          <button className="add" disabled={i.soils.length >= 6} onClick={() => setI((p) => ({ ...p, soils: [...p.soils, { ...p.soils[p.soils.length - 1], name: `Kerros ${p.soils.length + 1}` }] }))}>Lisää kerros</button>
          <p className="hint">Alin kerros jatkuu seinän alareunaan asti. Maan arvot ovat esimerkkejä, joten käytä pohjatutkimuksen tai täyttömateriaalin ominaisarvoja.</p>
        </fieldset>
        <fieldset>
          <legend>Toisen puolen tasaava paine</legend>
          <Field label="Tasaava paine"><Select label="Tasaava paine" value={i.bal ? "k" : "e"} onChange={(x) => setI((p) => ({ ...p, bal: x === "k" }))} options={[["e", "Ei"], ["k", "Mukana"]]} /></Field>
          {i.bal && <>
            {N("H2", "Maan korkeus alareunasta", "m")}
            <Field label="Paineen tyyppi"><Select label="Tasaavan paineen tyyppi" value={i.state2} onChange={(state2) => setI((p) => ({ ...p, state2 }))} options={[["lepo", "Lepopaine"], ["aktiivi", "Aktiivipaine"]]} /></Field>
            {N("g2", "Toisen puolen tilavuuspaino γ", "kN/m³", "Tilavuuspaino γ")}
            {N("phi2", "Toisen puolen kitkakulma φ′", "°", "Kitkakulma φ′")}
            {N("hw2", "Toisen puolen vedenpinnan korkeus alareunasta", "m", "Vedenpinta alareunasta")}
            {i.hw2 > 0 && N("gsat2", "Toisen puolen kyllästetty tilavuuspaino", "kN/m³", <>Kyllästetty γ<sub>sat</sub></>)}
          </>}
          <p className="hint" style={{ gridColumn: "1 / -1" }}>Seinän toisella puolella oleva maa, esimerkiksi sokkelin sisäpuolinen täyttö, painaa vastakkaiseen suuntaan ja vähennetään maanpaineesta. Vedenpinta 0 m tarkoittaa, ettei vettä ole.</p>
        </fieldset>
        <button onClick={() => setI(EARTH_DEFAULT)}>Palauta esimerkki</button>
      </section>
      <section className="results" aria-label="Tulokset">
        <p className="wall-id">Maanpaine</p>
        {!v ? <Problems errors={r.errors} /> : <>
          <div className="verdict good"><strong>{v.bal ? "Nettoresultantti" : "Resultantti"} {fmt(v.total.E, 1)} kN/m</strong><span>Ominaisarvo seinämetriä kohti{v.total.E > 0 && v.total.M > 0 && v.total.M / v.total.E <= i.H ? `, vaikutuskorkeus ${fmt(v.total.M / v.total.E)} m alareunasta` : ""}. Mitoitusarvo {fmt(Math.max(...v.design.map((d) => d.E)), 1)} kN/m.</span></div>
          <Warnings items={r.warnings} />
          <Diagram levels={v.levels} H={i.H} bal={v.bal ? v.bal.pts : null} />
          <h2>Paineet syvyyden mukaan</h2>
          <div className="scroll"><table className="values load-table">
            <thead><tr><th>Syvyys<small>m</small></th><th>Kerros</th><th>K</th><th>σ′<sub>v</sub><small>kN/m²</small></th><th>Maa<small>kN/m²</small></th><th>Pintakuorma<small>kN/m²</small></th><th>Vesi<small>kN/m²</small></th><th>Yhteensä<small>kN/m²</small></th></tr></thead>
            <tbody>{v.levels.filter((l, k, a) => !(k > 0 && a[k - 1].z === l.z && a[k - 1].soil === l.soil)).map((l, k) => <tr key={k}><td>{fmt(l.z)}</td><td>{i.soils[l.soil].name || l.soil + 1}</td><td>{fmt(l.K, 3)}</td><td>{fmt(l.sv, 1)}</td><td>{fmt(l.e, 1)}</td><td>{fmt(l.q, 1)}</td><td>{fmt(l.u, 1)}</td><td>{fmt(l.e + l.q + l.u, 1)}</td></tr>)}</tbody>
          </table></div>
          {v.bal && <>
            <h2>Nettopaine, toinen puoli vähennetty</h2>
            <div className="scroll"><table className="values load-table">
              <thead><tr><th>Syvyys<small>m</small></th><th>Maanpaine yhteensä<small>kN/m²</small></th><th>Tasaava paine<small>kN/m²</small></th><th>Nettopaine<small>kN/m²</small></th></tr></thead>
              <tbody>{v.net.map((n, k) => <tr key={k}><td>{fmt(n.z)}</td><td>{fmt(n.main, 1)}</td><td>{fmt(n.bal, 1)}</td><td><strong>{fmt(n.main - n.bal, 1)}</strong></td></tr>)}</tbody>
            </table></div>
          </>}
          <h2>Voimat seinämetriä kohti</h2>
          <div className="scroll"><table className="values load-table">
            <thead><tr><th>Kuorma</th><th>Resultantti<small>kN/m</small></th><th>Momentti alareunan suhteen<small>kNm/m</small></th></tr></thead>
            <tbody>{([["Maa", v.soil], ["Pintakuorma", v.surcharge], ["Vesi", v.water], ...(v.bal ? [["Tasaava maa", neg(v.bal.soil)], ...(v.bal.water.E > 0 ? [["Tasaava vesi", neg(v.bal.water)] as const] : [])] as const : []), ["Ominaisarvot yhteensä", v.total], ...v.design.map((d) => [`Mitoitusarvo, ${d.label}`, d] as const), ...(v.bal ? v.alone.map((d) => [`Ilman tasaavaa painetta, ${d.label}`, d] as const) : [])] as (readonly [string, { E: number; M: number }])[]).map(([n, x]) => <tr key={n}><td>{n}</td><td>{fmt(x.E, 1)}</td><td>{fmt(x.M, 1)}</td></tr>)}</tbody>
          </table></div>
        </>}
        <h2>Rajaukset</h2>
        <p className="hint">Seinä oletetaan pystysuoraksi ja maa normaalikonsolidoituneeksi. Momentti on ulokkeena toimivan seinän momentti alareunassa; ylhäältä tuetun seinän momentti lasketaan erikseen. Mitoitusarvoissa maa ja vesi ovat pysyviä kuormia (1,35·K<sub>FI</sub> tai 1,15·K<sub>FI</sub>) ja pintakuorma muuttuva (1,5·K<sub>FI</sub>). Tasaava paine on edullinen kuorma kertoimella 0,9. Laskuri ei käsittele passiivipainetta tasaavallakaan puolella, piste- ja viivakuormia maanpinnalla, routaa eikä seinän kaatumista, liukumista tai pohjapainetta. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
      </section>
    </Calc>
  );
}
