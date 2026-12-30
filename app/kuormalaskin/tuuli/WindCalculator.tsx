"use client";
import { useMemo } from "react";
import { TERRAINS, WIND_DEFAULT, gust, validateWind, wind, type Terrain, type WindDir, type WindInput } from "@/lib/kuormat/wind";
import { Field, Num, Select } from "@/app/rakennelaskin/seina/fields";
import { Calc, Problems, Rows, Warnings, fmt, numField, sgn, useStored } from "../shared";

/** Pohjakuva: tuuli ylhäältä, D ylhäällä, E alhaalla, A–C molemmilla sivuilla. Yksikkö m. */
function Plan({ d }: { d: WindDir }) {
  const k = Math.max(d.b / 250, d.d / 230), fs = 12 * k, side = d.zones.filter((z) => z.id < "D");
  let y = 0;
  const pad = 95 * k, top = 62 * k, bot = 30 * k, w = 13 * k;
  return (
    <svg viewBox={`${-pad} ${-top} ${d.b + 2 * pad} ${d.d + top + bot}`} style={{ maxHeight: 340 }} role="img"
      aria-label={`Seinävyöhykkeet pohjassa, tuuli sivua ${fmt(d.b, 1)} m vastaan: ${side.map((z) => `${z.id} ${fmt(z.width)} m`).join(", ")}`}>
      <rect className="conc" x={0} y={0} width={d.b} height={d.d} style={{ strokeWidth: k, fillOpacity: 0.25 }} />
      {[0.2, 0.5, 0.8].map((t) => <g key={t}>
        <path className="load" d={`M${d.b * t} ${-52 * k}V${-32 * k}`} style={{ strokeWidth: 2.5 * k }} />
        <path className="load-head" d={`M${d.b * t} ${-24 * k}l${-5 * k} ${-10 * k}h${10 * k}Z`} />
      </g>)}
      <text className="load-text" style={{ fontSize: fs }} x={d.b / 2} y={16 * k} textAnchor="middle">D</text>
      <text className="load-text" style={{ fontSize: fs }} x={d.b / 2} y={d.d - 7 * k} textAnchor="middle">E</text>
      <text style={{ fontSize: fs }} x={d.b / 2} y={d.d + 20 * k} textAnchor="middle">b = {fmt(d.b, 1)} m</text>
      {side.map((z, n) => {
        const y1 = y; y += z.width;
        const m = (y1 + y) / 2 + fs * 0.35;
        return <g key={z.id}>
          {[-w, d.b].map((x) => <rect key={x} className="steel" x={x} y={y1} width={w} height={z.width} style={{ strokeWidth: k, fillOpacity: 0.65 - 0.2 * n }} />)}
          <text style={{ fontSize: fs }} x={-w - 6 * k} y={m} textAnchor="end"><tspan className="load-text">{z.id}</tspan> {fmt(z.width)} m</text>
          <text style={{ fontSize: fs }} x={d.b + w + 6 * k} y={m}>{z.id}</text>
        </g>;
      })}
    </svg>
  );
}

function Direction({ d, i }: { d: WindDir; i: WindInput }) {
  const many = d.strips.length > 1, side = d.key.toUpperCase();
  return (
    <>
      <h2>Tuuli sivua {side} vastaan</h2>
      <figure style={{ marginTop: 0 }}><figcaption>Seinävyöhykkeet pohjassa, e = {fmt(d.e, 1)} m, h/d = {fmt(d.hd)}</figcaption><Plan d={d} /></figure>
      <div className="scroll"><table className="values load-table">
        <thead><tr><th>Vyöhyke</th>{many && <th>Korkeus<small>m</small></th>}<th>Leveys<small>m</small></th><th>q<sub>p</sub>(z<sub>e</sub>)<small>kN/m²</small></th><th>c<sub>pe,10</sub></th><th>c<sub>pe,1</sub></th><th>c<sub>pe</sub><small>A = {fmt(i.area, 1)} m²</small></th><th>Suurin paine<small>kN/m²</small></th><th>Suurin imu<small>kN/m²</small></th></tr></thead>
        <tbody>{d.rows.map((r) => (
          <tr key={r.id + r.z1}><td><strong>{r.id}</strong></td>{many && <td>{fmt(r.z1, 1)}–{fmt(r.z2, 1)}</td>}<td>{fmt(r.width)}</td><td>{fmt(r.qp)}</td><td>{sgn(r.c10)}</td><td>{sgn(r.c1)}</td><td>{sgn(r.c)}</td>
            <td>{r.press > 0 ? sgn(r.press) : "–"}</td><td>{r.suct < 0 ? sgn(r.suct) : "–"}</td></tr>
        ))}</tbody>
      </table></div>
      {d.roof.length > 0 && <>
        <figcaption style={{ marginTop: 16 }}>Tasakatto, e = {fmt(d.roofE, 1)} m</figcaption>
        <div className="scroll"><table className="values load-table">
          <thead><tr><th>Vyöhyke</th><th>Koko<small>m</small></th><th>c<sub>pe</sub><small>A = {fmt(i.area, 1)} m²</small></th><th>Suurin paine<small>kN/m²</small></th><th>Suurin imu<small>kN/m²</small></th></tr></thead>
          <tbody>{d.roof.map((r, k) => <tr key={k}><td><strong>{r.id}</strong></td><td>{r.size}</td><td>{sgn(r.c)}</td><td>{r.press > 0 ? sgn(r.press) : "–"}</td><td>{r.suct < 0 ? sgn(r.suct) : "–"}</td></tr>)}</tbody>
        </table></div>
      </>}
      <Rows rows={[["Seinien tuulikuorman resultantti F", `${fmt(d.F, 1)} kN`], ["Kaatava momentti maanpinnan tasossa", `${fmt(d.M, 0)} kNm`], ["Korrelaatiokerroin, 7.2.2(3)", fmt(d.corr)]]} />
    </>
  );
}

interface HeightInput { z: number[]; cp: number }
const HEIGHTS: HeightInput = { z: [2, 5, 10, 15, 20], cp: 1 };
const okZ = (z: number) => Number.isFinite(z) && z >= 0 && z <= 200;

/** Puuskanopeuspaine ja tuulenpaine w = cp·qp(z) vapaasti valituilla korkeuksilla, rakennuksen mitoista riippumatta. */
function Heights({ i }: { i: WindInput }) {
  const [s, set] = useStored<HeightInput>("kuormalaskin.tuuli.korkeudet.v1", HEIGHTS, (v) => Array.isArray(v.z) && v.z.length > 0 && v.z.length <= 20 && v.z.every(okZ) && Number.isFinite(v.cp));
  const ok = i.vb >= 10 && i.vb <= 50 && i.co >= 1 && i.co <= 2, q = (z: number) => gust(z, i.terrain, i.vb, i.co);
  const zs = s.z.filter(okZ), top = Math.max(...zs, 5), qTop = ok ? q(top).qp : 1;
  const X = (p: number) => 60 + (p / qTop) * 380, Y = (z: number) => 230 - (z / top) * 210;
  const curve = Array.from({ length: 61 }, (_, k) => (k * top) / 60);
  return (
    <fieldset className="loads">
      <legend>Tuulenpaine eri korkeuksilla</legend>
      <div className="uloke-place" style={{ clear: "both", margin: "0 0 12px" }}><Field label={<>Painekerroin c<sub>p</sub></>}><Num label="Painekerroin cp" value={s.cp} onChange={(cp) => set((p) => ({ ...p, cp }))} /></Field></div>
      <div className="scroll"><table className="load-table heights">
        <thead><tr><th>Korkeus z<small>m</small></th><th>v<sub>m</sub>(z)<small>m/s</small></th><th>I<sub>v</sub>(z)</th><th>q<sub>p</sub>(z)<small>kN/m²</small></th><th>w = c<sub>p</sub> · q<sub>p</sub><small>kN/m²</small></th><th><span className="sr">Poista</span></th></tr></thead>
        <tbody>{s.z.map((z, k) => {
          const g = ok && okZ(z) ? q(z) : null;
          return <tr key={k}>
            <td><Num label={`Korkeus ${k + 1}`} value={z} onChange={(x) => set((p) => ({ ...p, z: p.z.map((y, n) => (n === k ? x : y)) }))} /></td>
            <td>{g ? fmt(g.vm, 1) : "–"}</td><td>{g ? fmt(g.Iv, 3) : "–"}</td><td>{g ? fmt(g.qp) : "–"}</td><td><strong>{g && Number.isFinite(s.cp) ? fmt(s.cp * g.qp) : "–"}</strong></td>
            <td><button className="del" aria-label={`Poista korkeus ${k + 1}`} disabled={s.z.length < 2} onClick={() => set((p) => ({ ...p, z: p.z.filter((_, n) => n !== k) }))}>×</button></td>
          </tr>;
        })}</tbody>
      </table></div>
      <button className="add" disabled={s.z.length >= 20} onClick={() => set((p) => ({ ...p, z: [...p.z, Math.min(200, Math.max(0, ...p.z.filter(okZ)) + 5)] }))}>Lisää korkeus</button>
      {ok && <figure>
        <figcaption>Puuskanopeuspaine q<sub>p</sub>(z), kN/m²</figcaption>
        <svg viewBox="0 0 520 250" role="img" aria-label={`Puuskanopeuspaine: ${zs.map((z) => `${fmt(z, 1)} m ${fmt(q(z).qp)} kN/m²`).join(", ")}`}>
          <path className="wash" d={`M60 230${curve.map((z) => `L${X(q(z).qp)} ${Y(z)}`).join("")}L60 ${Y(top)}Z`} />
          <path className="axis" d="M60 14V230H450" fill="none" />
          <path className="cap" d={`M${curve.map((z) => `${X(q(z).qp)} ${Y(z)}`).join("L")}`} />
          {[...new Set(zs)].sort((a, b) => a - b).reduce<number[]>((a, z) => (a.length && Y(a[a.length - 1]) - Y(z) < 14 ? a : [...a, z]), []).map((z) => <g key={z}>
            <circle className="pt" cx={X(q(z).qp)} cy={Y(z)} r={4.5} />
            <text x={52} y={Y(z) + 4} textAnchor="end">{fmt(z, z % 1 ? 1 : 0)} m</text><text className="load-text" x={X(q(z).qp) + 10} y={Y(z) + 4}>{fmt(q(z).qp)}</text>
          </g>)}
        </svg>
      </figure>}
      <p className="hint">Maasto ja tuulennopeus otetaan yllä olevista tiedoista. Arvolla c<sub>p</sub> = 1 tulos on puuskanopeuspaine. Esimerkiksi tuulenpuoleisella seinällä ulko- ja sisäpuolinen kerroin yhdessä ovat noin 0,8 + 0,3 = 1,1. Korkeuden {TERRAINS[i.terrain].zmin} m alapuolella paine on vakio tässä maastoluokassa.</p>
    </fieldset>
  );
}

export default function WindCalculator() {
  const [i, setI] = useStored<WindInput>("rakennelaskin.kuormat.tuuli.v1", WIND_DEFAULT, (v) => v.terrain in TERRAINS && !validateWind(v).length);
  const r = useMemo(() => wind(i), [i]), N = numField(i, setI), v = r.values;
  return (
    <Calc title="Tuulikuorma" code="SFS-EN 1991-1-4">
      <section className="inputs" aria-label="Lähtötiedot">
        <fieldset>
          <legend>Tuuli ja maasto</legend>
          <Field label="Maastoluokka"><Select<Terrain> label="Maastoluokka" value={i.terrain} onChange={(terrain) => setI((p) => ({ ...p, terrain }))} options={(Object.keys(TERRAINS) as Terrain[]).sort((a, b) => TERRAINS[a].z0 - TERRAINS[b].z0).map((t) => [t, TERRAINS[t].label] as const)} /></Field>
          {N("vb", "Tuulennopeuden perusarvo vb,0", "m/s", <>Perusarvo v<sub>b,0</sub></>)}
          {N("co", "Pinnanmuotokerroin co", undefined, <>Pinnanmuotokerroin c<sub>o</sub></>)}
          {N("cscd", "Rakennekerroin cscd", undefined, <>Rakennekerroin c<sub>s</sub>c<sub>d</sub></>)}
          <p className="hint" style={{ gridColumn: "1 / -1" }}>Suomessa v<sub>b,0</sub> on 21 m/s koko maassa. Mäen tai jyrkänteen päällä c<sub>o</sub> on yli 1.</p>
        </fieldset>
        <fieldset>
          <legend>Rakennus</legend>
          {N("x", "Sivu X", "m")}{N("y", "Sivu Y", "m")}{N("h", "Korkeus h", "m")}
          {N("area", "Osan kuormitusala A", "m²")}
          {N("cpiMax", "Sisäpuolinen painekerroin, suurin", undefined, <>Sisäpuolinen c<sub>pi</sub>, suurin</>)}
          {N("cpiMin", "Sisäpuolinen painekerroin, pienin", undefined, <>Sisäpuolinen c<sub>pi</sub>, pienin</>)}
          <Field label="Tasakatto"><Select label="Tasakatto" value={i.roof ? "k" : "e"} onChange={(x) => setI((p) => ({ ...p, roof: x === "k" }))} options={[["k", "Laske vyöhykkeet"], ["e", "Ei lasketa"]]} /></Field>
          {i.roof && N("hp", "Kaiteen korkeus", "m")}
          <p className="hint" style={{ gridColumn: "1 / -1" }}>Kuormitusala on mitoitettavan osan ala, esimerkiksi kiinnikkeelle 1 m² ja rungolle vähintään 10 m². Arvot +0,2 ja −0,3 sopivat, kun julkisivussa ei ole hallitsevaa aukkoa (7.2.9).</p>
        </fieldset>
        <Heights i={i} />
        <button onClick={() => setI(WIND_DEFAULT)}>Palauta esimerkki</button>
      </section>
      <section className="results" aria-label="Tulokset">
        <p className="wall-id">Tuulikuorma</p>
        {!v ? <Problems errors={r.errors} /> : <>
          <div className="verdict good">
            <strong>q<sub>p</sub>(h) = {fmt(v.g.qp)} kN/m²</strong>
            <span>Julkisivun suurin paine {sgn(v.maxPress.press)} kN/m² (vyöhyke {v.maxPress.id}) ja suurin imu {sgn(v.maxSuct.suct)} kN/m² (vyöhyke {v.maxSuct.id}). Ominaisarvoja.</span>
          </div>
          <Warnings items={r.warnings} />
          <h2>Puuskanopeuspaine korkeudella h</h2>
          <Rows rows={[[<>Maastokerroin k<sub>r</sub></>, fmt(v.g.kr, 3)], [<>Rosoisuuskerroin c<sub>r</sub>(h)</>, fmt(v.g.cr)], [<>Keskituulennopeus v<sub>m</sub>(h)</>, `${fmt(v.g.vm, 1)} m/s`], [<>Turbulenssin intensiteetti I<sub>v</sub>(h)</>, fmt(v.g.Iv, 3)]]} />
          {v.dirs.map((d) => <Direction key={d.key} d={d} i={i} />)}
        </>}
        <h2>Rajaukset</h2>
        <p className="hint">Paineet sisältävät ulko- ja sisäpuolisen paineen yhteisvaikutuksen. Positiivinen paine painaa pintaa sisäänpäin ja negatiivinen vetää ulospäin. Laskuri koskee pohjaltaan suorakaiteen muotoista rakennusta. Resultantti lasketaan seinien D ja E paineista, eikä siinä ole kattoa, kaidetta, kitkaa tai epäkeskisyyttä. Tasakatto oletetaan teräväräystäiseksi tai kaiteelliseksi. Laskuri ei käsittele kaltevia kattoja, katoksia, naapurirakennusten vaikutusta eikä pyörreirtoamista. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
      </section>
    </Calc>
  );
}
