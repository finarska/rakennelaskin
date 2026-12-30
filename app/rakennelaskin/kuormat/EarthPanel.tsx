"use client";
import { useMemo } from "react";
import { EARTH_DEFAULT, earth, validateEarth, type EarthInput, type Level, type Soil } from "@/lib/kuormat/earth";
import { Field, Num, Select } from "../seina/fields";
import { Problems, Rows, Warnings, fmt, numField, useStored } from "./shared";

/** Painekuvio: maa, pintakuorma ja vesi päällekkäin seinästä oikealle. */
function Diagram({ levels, H }: { levels: Level[]; H: number }) {
  const max = Math.max(...levels.map((l) => l.e + l.q + l.u), 1e-9), X = (p: number) => 150 + (p / max) * 330, Y = (z: number) => 24 + (z / H) * 260;
  const band = (lo: (l: Level) => number, hi: (l: Level) => number) => `M${levels.map((l) => `${X(lo(l))} ${Y(l.z)}`).join("L")}L${[...levels].reverse().map((l) => `${X(hi(l))} ${Y(l.z)}`).join("L")}Z`;
  const hasQ = levels.some((l) => l.q > 0), hasU = levels.some((l) => l.u > 0);
  const marks = levels.filter((l, k) => { const n = levels[k + 1]; return !(n && n.z === l.z && Math.abs(n.e + n.q - l.e - l.q) < 1e-6); });
  return (
    <figure>
      <figcaption>Vaakapaine seinää vastaan, ominaisarvot kN/m²</figcaption>
      <div className="legend"><span><b className="k-box" style={{ background: "var(--concrete)" }} />Maa</span>{hasQ && <span><b className="k-box" style={{ background: "var(--s2)" }} />Pintakuorma</span>}{hasU && <span><b className="k-box" style={{ background: "var(--s1)" }} />Vesi</span>}</div>
      <svg viewBox="0 0 600 300" role="img" aria-label={`Painekuvio: ${levels.map((l) => `${fmt(l.z)} m ${fmt(l.e + l.q + l.u, 1)} kN/m²`).join(", ")}`}>
        <rect className="conc" x={126} y={24} width={24} height={260} style={{ strokeWidth: 1 }} />
        <path d={band(() => 0, (l) => l.e)} style={{ fill: "var(--concrete)", stroke: "var(--surface)" }} />
        {hasQ && <path d={band((l) => l.e, (l) => l.e + l.q)} style={{ fill: "var(--s2)", stroke: "var(--surface)" }} />}
        {hasU && <path d={band((l) => l.e + l.q, (l) => l.e + l.q + l.u)} style={{ fill: "var(--s1)", stroke: "var(--surface)" }} />}
        {marks.map((l, k) => {
          const twin = marks[k + 1]?.z === l.z ? -4 : marks[k - 1]?.z === l.z ? 14 : 4;
          return <g key={k}><text className="load-text" x={X(l.e + l.q + l.u) + 6} y={Y(l.z) + twin}>{fmt(l.e + l.q + l.u, 1)}</text>{twin !== 14 && <text x={118} y={Y(l.z) + 4} textAnchor="end">{fmt(l.z)} m</text>}</g>;
        })}
      </svg>
    </figure>
  );
}

const okSoils = (v: EarthInput) => Array.isArray(v.soils) && v.soils.every((s) => s && typeof s === "object") && (v.state === "lepo" || v.state === "aktiivi");

export default function EarthPanel() {
  const [i, setI] = useStored<EarthInput>("rakennelaskin.kuormat.maanpaine.v1", EARTH_DEFAULT, (v) => okSoils(v) && !validateEarth(v).length);
  const r = useMemo(() => earth(i), [i]), N = numField(i, setI), v = r.values;
  const setSoil = (k: number, p: Partial<Soil>) => setI((s) => ({ ...s, soils: s.soils.map((x, n) => (n === k ? { ...x, ...p } : x)) }));
  const active = i.state === "aktiivi";
  const cols: ["t" | "g" | "gsat" | "phi" | "c", string][] = [["t", "paksuus"], ["g", "tilavuuspaino"], ["gsat", "kyllästetty tilavuuspaino"], ["phi", "kitkakulma"], ...(active ? [["c", "koheesio"] as ["c", string]] : [])];
  return (
    <div className="cols">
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
        <button onClick={() => setI(EARTH_DEFAULT)}>Palauta esimerkki</button>
      </section>
      <section className="results" aria-label="Tulokset">
        <p className="wall-id">Maanpaine</p>
        {!v ? <Problems errors={r.errors} /> : <>
          <div className="verdict good"><strong>Resultantti {fmt(v.total.E, 1)} kN/m</strong><span>Ominaisarvo seinämetriä kohti, vaikutuskorkeus {fmt(v.total.E > 0 ? v.total.M / v.total.E : 0)} m alareunasta. Mitoitusarvo {fmt(Math.max(...v.design.map((d) => d.E)), 1)} kN/m.</span></div>
          <Warnings items={r.warnings} />
          <Diagram levels={v.levels} H={i.H} />
          <h2>Paineet syvyyden mukaan</h2>
          <div className="scroll"><table className="values load-table">
            <thead><tr><th>Syvyys<small>m</small></th><th>Kerros</th><th>K</th><th>σ′<sub>v</sub><small>kN/m²</small></th><th>Maa<small>kN/m²</small></th><th>Pintakuorma<small>kN/m²</small></th><th>Vesi<small>kN/m²</small></th><th>Yhteensä<small>kN/m²</small></th></tr></thead>
            <tbody>{v.levels.filter((l, k, a) => !(k > 0 && a[k - 1].z === l.z && a[k - 1].soil === l.soil)).map((l, k) => <tr key={k}><td>{fmt(l.z)}</td><td>{i.soils[l.soil].name || l.soil + 1}</td><td>{fmt(l.K, 3)}</td><td>{fmt(l.sv, 1)}</td><td>{fmt(l.e, 1)}</td><td>{fmt(l.q, 1)}</td><td>{fmt(l.u, 1)}</td><td>{fmt(l.e + l.q + l.u, 1)}</td></tr>)}</tbody>
          </table></div>
          <h2>Voimat seinämetriä kohti</h2>
          <div className="scroll"><table className="values load-table">
            <thead><tr><th>Kuorma</th><th>Resultantti<small>kN/m</small></th><th>Momentti alareunan suhteen<small>kNm/m</small></th></tr></thead>
            <tbody>{([["Maa", v.soil], ["Pintakuorma", v.surcharge], ["Vesi", v.water], ["Ominaisarvot yhteensä", v.total], ...v.design.map((d) => [`Mitoitusarvo, ${d.label}`, d] as const)] as (readonly [string, { E: number; M: number }])[]).map(([n, x]) => <tr key={n}><td>{n}</td><td>{fmt(x.E, 1)}</td><td>{fmt(x.M, 1)}</td></tr>)}</tbody>
          </table></div>
        </>}
        <h2>Rajaukset</h2>
        <p className="hint">Seinä oletetaan pystysuoraksi ja maa normaalikonsolidoituneeksi. Momentti on ulokkeena toimivan seinän momentti alareunassa; ylhäältä tuetun seinän momentti lasketaan erikseen. Mitoitusarvoissa maa ja vesi ovat pysyviä kuormia (1,35·K<sub>FI</sub> tai 1,15·K<sub>FI</sub>) ja pintakuorma muuttuva (1,5·K<sub>FI</sub>). Laskuri ei käsittele passiivipainetta, piste- ja viivakuormia maanpinnalla, routaa eikä seinän kaatumista, liukumista tai pohjapainetta. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
      </section>
    </div>
  );
}
