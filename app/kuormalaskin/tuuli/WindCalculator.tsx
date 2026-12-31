"use client";
import { useMemo } from "react";
import type { RoofType } from "@/lib/kuormat/roof";
import { TERRAINS, WIND_DEFAULT, eaves, gust, validateWind, wind, type Terrain, type WindDir, type WindInput } from "@/lib/kuormat/wind";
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

/** Fup ja Flow alaindeksillä. */
const Zone = ({ id }: { id: string }) => <>{id[0]}{id.length > 1 && <sub>{id.slice(1)}</sub>}</>;

/** Katon vyöhykkeet pohjassa, tuuli ylhäältä. Kapeiden vyöhykkeiden tunnukset ovat kuvan vieressä. */
function RoofPlan({ d, zones, ridge }: { d: WindDir; zones: WindDir["roof"][number]["zones"]; ridge: "poikki" | "suuntaan" | null }) {
  const k = Math.max(d.b / 300, d.d / 240), fs = 12 * k, pad = (520 * k - d.b) / 2;
  return (
    <svg viewBox={`${-pad} ${-46 * k} 520 1`.replace("520 1", `${d.b + 2 * pad} ${d.d + 54 * k}`)} role="img" aria-label={`Katon vyöhykkeet: ${zones.map((z) => z.id).join(", ")}`}>
      {[0.2, 0.5, 0.8].map((t) => <g key={t}>
        <path className="load" d={`M${d.b * t} ${-40 * k}V${-20 * k}`} style={{ strokeWidth: 2.5 * k }} />
        <path className="load-head" d={`M${d.b * t} ${-10 * k}l${-5 * k} ${-10 * k}h${10 * k}Z`} />
      </g>)}
      {zones.map((z, n) => z.rects.map(([x, y, w, h], m) => {
        const fits = w > 16 * k && h > 14 * k, left = x < 1e-9;
        return <g key={`${n}-${m}`}>
          <rect className="steel" x={x} y={y} width={w} height={h} style={{ strokeWidth: k, fillOpacity: Math.max(0.1, 0.6 - 0.12 * n) }} />
          {fits ? <text className="load-text" style={{ fontSize: fs }} x={x + w / 2} y={y + h / 2 + fs * 0.35} textAnchor="middle">{z.id}</text>
            : (left || Math.abs(x + w - d.b) < 1e-9 || z.id === "G") && <text style={{ fontSize: fs }} x={left && z.id !== "G" ? -6 * k : z.id === "G" ? x + w / 2 : d.b + 6 * k} y={z.id === "G" ? -2 * k : y + h / 2 + fs * 0.35} textAnchor={z.id === "G" ? "middle" : left ? "end" : "start"}>{z.id === "G" && m > 0 ? "" : z.id}</text>}
        </g>;
      }))}
      {ridge && <path className="limit" style={{ strokeWidth: 3 * k, stroke: "var(--ink)", strokeDasharray: "none" }} d={ridge === "poikki" ? `M0 ${d.d / 2}H${d.b}` : `M${d.b / 2} 0V${d.d}`} />}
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
        <thead><tr><th>Vyöhyke</th>{many && <th>Korkeus<small>m</small></th>}<th>Leveys<small>m</small></th><th>q<sub>p</sub>(z<sub>e</sub>)<small>kN/m²</small></th><th>c<sub>pe,10</sub></th><th>c<sub>pe,1</sub></th><th>c<sub>pe</sub><small>A</small></th><th>Suurin paine<small>kN/m²</small></th><th>Suurin imu<small>kN/m²</small></th></tr></thead>
        <tbody>{d.rows.map((r) => (
          <tr key={r.id + r.z1}><td><strong>{r.id}</strong></td>{many && <td>{fmt(r.z1, 1)}–{fmt(r.z2, 1)}</td>}<td>{fmt(r.width)}</td><td>{fmt(r.qp)}</td><td>{sgn(r.c10)}</td><td>{sgn(r.c1)}</td><td>{sgn(r.c)}</td>
            <td>{r.press > 0 ? sgn(r.press) : "–"}</td><td>{r.suct < 0 ? sgn(r.suct) : "–"}</td></tr>
        ))}</tbody>
      </table></div>
      {d.roof.map((g) => <div key={g.title}>
        <figure><figcaption>{g.title}</figcaption><RoofPlan d={d} zones={g.zones} ridge={g.title.startsWith("Harja") ? (d.key === i.ridge ? "poikki" : "suuntaan") : null} /></figure>
        <div className="scroll"><table className="values load-table">
          <thead><tr><th>Vyöhyke</th><th>Koko<small>m, vaakaprojektio</small></th><th>c<sub>pe</sub><small>imu</small></th><th>c<sub>pe</sub><small>paine</small></th><th>Suurin paine<small>kN/m²</small></th><th>Suurin imu<small>kN/m²</small></th></tr></thead>
          <tbody>{g.zones.map((r) => <tr key={r.id}><td><strong><Zone id={r.id} /></strong></td><td>{r.rects.length > 1 ? `${r.rects.length} × ` : ""}{fmt(r.rects[0][2])} × {fmt(r.rects[0][3])}</td><td>{r.neg === null ? "–" : sgn(r.neg)}</td><td>{r.pos === null ? "–" : sgn(r.pos)}</td><td>{r.press > 0 ? sgn(r.press) : "–"}</td><td>{r.suct < 0 ? sgn(r.suct) : "–"}</td></tr>)}</tbody>
        </table></div>
      </div>)}
      <h2>Kokonaisvoima, tuuli sivua {side} vastaan</h2>
      <div className="scroll"><table className="values load-table">
        <thead><tr><th>Laskentatapa</th><th>Kerroin</th><th>Voima F<sub>w</sub><small>kN</small></th><th>Kaatava momentti<small>kNm</small></th></tr></thead>
        <tbody>
          <tr><td>Pintapaineet D ja E</td><td>γ<sub>e</sub> = {fmt(d.corr)}</td><td>{d.F >= d.Fcf ? <strong>{fmt(d.F, 1)}</strong> : fmt(d.F, 1)}</td><td>{d.M >= d.Mcf ? <strong>{fmt(d.M, 0)}</strong> : fmt(d.M, 0)}</td></tr>
          <tr><td>Voimakerroin</td><td>c<sub>f</sub> = {fmt(d.cf)}, λ = {fmt(d.lambda, 1)}</td><td>{d.Fcf > d.F ? <strong>{fmt(d.Fcf, 1)}</strong> : fmt(d.Fcf, 1)}</td><td>{d.Mcf > d.M ? <strong>{fmt(d.Mcf, 0)}</strong> : fmt(d.Mcf, 0)}</td></tr>
        </tbody>
      </table></div>
      <p className="hint">Tavat ovat vaihtoehtoisia (RIL 201-1, 5.3.1S ja 5.3.2S). Suurempi arvo on lihavoitu, ja se on varmalla puolella. Voimakerroin sisältää kitkan.</p>
    </>
  );
}

const CASES = ["h ≤ b", "b < h ≤ 2b", "h > 2b"] as const;
const CASE_TEXT = [
  "Korkeus on enintään leveyden suuruinen, joten koko seinälle käytetään seinän yläreunan painetta.",
  "Korkeus on 1–2 kertaa leveys. Alaosalle leveyden b korkeuteen asti käytetään korkeuden b painetta ja yläosalle seinän yläreunan painetta.",
  "Korkeus on yli kaksi kertaa leveys. Alimman ja ylimmän osan korkeus on b. Niiden välissä kullekin vyöhykkeelle käytetään sen oman yläreunan painetta.",
];
const caseOf = (h: number, b: number) => (h <= b ? 0 : h <= 2 * b ? 1 : 2);

/** Kuvan 7.4 kolme tapausta rinnakkain, voimassa oleva korostettuna. */
function Cases({ active }: { active: number }) {
  const parts = [[52], [52, 28], [40, 14, 14, 40]]; // osien korkeudet alhaalta ylös
  return (
    <svg viewBox="0 0 520 158" role="img" aria-label={`Vyöhykejaon kolme tapausta, voimassa ${CASES[active]}`}>
      {parts.map((hs, n) => {
        const x = 40 + n * 170, w = [80, 52, 40][n], on = n === active;
        let y = 124;
        return <g key={n} opacity={on ? 1 : 0.4}>
          {hs.map((t, m) => {
            y -= t;
            const q = 26 + ((124 - y) / 108) * 30, x2 = x + w + 12;
            return <g key={m}>
              <rect className="steel" x={x} y={y} width={w} height={t} style={{ strokeWidth: 1 }} />
              {(n < 2 || m === 0 || m === hs.length - 1) && <text x={x + w / 2} y={y + t / 2 + 4} textAnchor="middle">{n === 0 ? "h" : n === 1 && m === 1 ? "h − b" : "b"}</text>}
              <rect className="load" x={x2} y={y} width={q} height={t} style={{ strokeWidth: 1.5, fill: "var(--s2)", fillOpacity: 0.25 }} />
            </g>;
          })}
          <text className={on ? "load-text" : undefined} x={x + w / 2 + 20} y={148} textAnchor="middle">{CASES[n]}</text>
        </g>;
      })}
    </svg>
  );
}

/** Tuulenpuoleinen seinä edestä ja paine korkeuden mukaan: porras = mitoituksessa käytettävä, katkoviiva = qp(z). */
function Elevation({ d, i, cp }: { d: WindDir; i: WindInput; cp: number }) {
  const k = Math.min(190 / d.b, 230 / i.h), w = Math.max(d.b * k, 44), H = Math.max(i.h * k, 90), distorted = w !== d.b * k || H !== i.h * k;
  const base = 24 + H, Y = (z: number) => base - (z / i.h) * H, xw = 64 + (190 - w) / 2, x0 = 300, qm = d.strips[d.strips.length - 1].qp, X = (q: number) => x0 + (q / qm) * 120;
  const curve = Array.from({ length: 61 }, (_, n) => (n * i.h) / 60);
  let lastY = Infinity;
  return (
    <figure>
      <figcaption>Tuuli sivua {d.key.toUpperCase()} vastaan: b = {fmt(d.b, 1)} m, h = {fmt(i.h, 1)} m, {CASES[caseOf(i.h, d.b)]}</figcaption>
      <div className="legend"><span><b className="k-box" style={{ background: "var(--s2)" }} />Käytettävä paine</span><span><b className="k-limit" />Paine korkeuden mukaan ilman vyöhykejakoa</span></div>
      <svg viewBox={`0 0 520 ${base + 34}`} role="img" aria-label={`Korkeusvyöhykkeet: ${d.strips.map((s) => `${fmt(s.z1, 1)}–${fmt(s.z2, 1)} m ${fmt(cp * s.qp)} kN/m²`).join(", ")}`}>
        {d.strips.map((s, n) => {
          const y = Y(s.z2), t = Y(s.z1) - y, label = t >= 13, showZ = lastY - y >= 13;
          if (showZ) lastY = y;
          return <g key={n}>
            <rect className="steel" x={xw} y={y} width={w} height={t} style={{ strokeWidth: 1, fillOpacity: 0.15 + (0.45 * (n + 1)) / d.strips.length }} />
            <path className="grid" d={`M${xw + w} ${y}H${x0}`} />
            {showZ && <text x={xw - 8} y={y + 4} textAnchor="end">{fmt(s.z2, 1)} m</text>}
            <rect className="load" x={x0} y={y} width={X(s.qp) - x0} height={t} style={{ strokeWidth: 1.5, fill: "var(--s2)", fillOpacity: 0.25 }} />
            {label && <text className="load-text" x={X(s.qp) + 8} y={y + t / 2 + 4}>{fmt(cp * s.qp)} kN/m²</text>}
          </g>;
        })}
        <path className="limit" fill="none" d={`M${curve.map((z) => `${X(gust(z, i.terrain, i.vb, i.co).qp)} ${Y(z)}`).join("L")}`} />
        <path className="axis" d={`M40 ${base}H440`} />
        <path className="dim" style={{ strokeWidth: 1 }} d={`M${xw} ${base + 10}H${xw + w}M${xw} ${base + 6}v8M${xw + w} ${base + 6}v8`} />
        <text x={xw + w / 2} y={base + 27} textAnchor="middle">b = {fmt(d.b, 1)} m</text>
      </svg>
      {distorted && <p className="hint">Seinän leveys ja korkeus on piirretty eri mittakaavassa.</p>}
    </figure>
  );
}

/** Tuulenpaine korkeusvyöhykkeittäin, 7.2.2(1) ja kuva 7.4. Vyöhykkeet määrää leveys b, ei kerrosjako. */
function Heights({ i, dirs }: { i: WindInput; dirs: WindDir[] | null }) {
  const [s, set] = useStored("kuormalaskin.tuuli.painekerroin.v1", { cp: 1 }, (v) => Number.isFinite(v.cp));
  const cp = Number.isFinite(s.cp) ? s.cp : 1;
  return (
    <fieldset className="loads">
      <legend>Tuulenpaine eri korkeuksilla</legend>
      <p className="hint" style={{ clear: "both", margin: "0 0 12px" }}>Painetta ei porrasteta kerroksittain. Vyöhykkeet määräytyvät tuulta vastaan olevan leveyden b ja korkeuden h suhteesta, ja koko vyöhykkeelle käytetään sen yläreunan painetta, joka on vyöhykkeen suurin (EN 1991-1-4, 7.2.2 ja kuva 7.4).</p>
      <div className="uloke-place" style={{ margin: "0 0 12px" }}><Field label={<>Painekerroin c<sub>p</sub></>}><Num label="Painekerroin cp" value={s.cp} onChange={(x) => set({ cp: x })} /></Field></div>
      {!dirs ? <p className="hint">Korjaa lähtötiedot, niin vyöhykkeet lasketaan.</p> : dirs.map((d) => (
        <div key={d.key}>
          <Elevation d={d} i={i} cp={cp} />
          <Cases active={caseOf(i.h, d.b)} />
          <p className="hint">{CASE_TEXT[caseOf(i.h, d.b)]}</p>
          <div className="scroll"><table className="values load-table heights">
            <thead><tr><th>Vyöhyke<small>m</small></th><th>z<sub>e</sub><small>m</small></th><th>q<sub>p</sub>(z<sub>e</sub>)<small>kN/m²</small></th><th>D: q<sub>p</sub> · c<sub>pe</sub><small>kN/m²</small></th><th>E: q<sub>p</sub> · c<sub>pe</sub><small>kN/m²</small></th><th>w = c<sub>p</sub> · q<sub>p</sub><small>kN/m²</small></th></tr></thead>
            <tbody>{[...d.strips].reverse().map((x) => <tr key={x.z1}><td>{fmt(x.z1, 1)}–{fmt(x.z2, 1)}</td><td>{fmt(x.z2, 1)}</td><td>{fmt(x.qp)}</td>{(["D", "E"] as const).map((n) => <td key={n}>{sgn(x.qp * d.zones.find((o) => o.id === n)!.c10)}</td>)}<td><strong>{fmt(cp * x.qp)}</strong></td></tr>)}</tbody>
          </table></div>
        </div>
      ))}
      <p className="hint">Sarakkeet D ja E ovat ulkopuolinen paine tuulen ja suojan puolella kertoimella c<sub>pe,10</sub>. Arvolla c<sub>p</sub> = 1 viimeinen sarake on puuskanopeuspaine. Esimerkiksi tuulenpuoleisella seinällä ulko- ja sisäpuolinen kerroin yhdessä ovat noin 0,8 + 0,3 = 1,1. Suomessa sivuseinille ja suojanpuoleiselle seinälle käytetään samoja vyöhykkeitä.</p>
    </fieldset>
  );
}

export default function WindCalculator() {
  const [i, setI] = useStored<WindInput>("rakennelaskin.kuormat.tuuli.v1", WIND_DEFAULT, (v) => v.terrain in TERRAINS && ["ei", "tasa", "harja", "pulpetti"].includes(v.roofType) && ["x", "y"].includes(v.ridge) && !validateWind(v).length);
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
          <Field label="Katto"><Select<RoofType> label="Katto" value={i.roofType} onChange={(roofType) => setI((p) => ({ ...p, roofType }))} options={[["tasa", "Tasakatto"], ["harja", "Harjakatto"], ["pulpetti", "Pulpettikatto"], ["ei", "Ei lasketa"]]} /></Field>
          {i.roofType === "tasa" && N("hp", "Kaiteen korkeus", "m")}
          {(i.roofType === "harja" || i.roofType === "pulpetti") && <>
            {N("slope", "Katon kaltevuus", "°")}
            <Field label={i.roofType === "harja" ? "Harjan suunta" : "Räystään suunta"}><Select<"x" | "y"> label="Harjan tai räystään suunta" value={i.ridge} onChange={(ridge) => setI((p) => ({ ...p, ridge }))} options={[["x", "Sivun X suuntaan"], ["y", "Sivun Y suuntaan"]]} /></Field>
          </>}
          {i.h > 2 * Math.min(i.x, i.y) && N("hs", "Välivyöhykkeen korkeus enintään", "m")}
          {(i.roofType === "harja" || i.roofType === "pulpetti") && v && <p className="hint" style={{ gridColumn: "1 / -1" }}>Korkeus h mitataan {i.roofType === "harja" ? "harjalle" : "yläräystäälle"}. {i.roofType === "harja" ? "Räystään" : "Alaräystään"} korkeudeksi tulee {fmt(eaves(i))} m.</p>}
          <p className="hint" style={{ gridColumn: "1 / -1" }}>Kuormitusala on mitoitettavan osan ala, esimerkiksi kiinnikkeelle 1 m² ja rungolle vähintään 10 m². Kertoimissa käytetään enintään vyöhykkeen omaa alaa. Arvot +0,2 ja −0,3 sopivat, kun julkisivussa ei ole hallitsevaa aukkoa (7.2.9).</p>
        </fieldset>
        <Heights i={i} dirs={v ? v.dirs : null} />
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
        <p className="hint">Paineet sisältävät ulko- ja sisäpuolisen paineen yhteisvaikutuksen. Positiivinen paine painaa pintaa sisäänpäin ja negatiivinen vetää ulospäin. Laskuri koskee pohjaltaan suorakaiteen muotoista rakennusta. Kokonaisvoima lasketaan alalle b · h harjan tai yläräystään korkeuteen asti. Siinä ei ole kaidetta eikä epäkeskisyyttä. Harjakaton tuulenpuoleisella ja suojanpuoleisella lappeella imu- ja painearvot yhdistetään neljäksi tapaukseksi, mutta samalla lappeella niitä ei sekoiteta. Tasakatto oletetaan teräväräystäiseksi tai kaiteelliseksi. Laskuri ei käsittele aumakattoja, sisätaitteisia kattoja, katoksia, räystäiden alapintaa, naapurirakennusten vaikutusta eikä pyörreirtoamista. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
      </section>
    </Calc>
  );
}
