"use client";
import { useMemo } from "react";
import { SHAPES, SNOW_DEFAULT, snow, validateSnow, type Exposure, type RoofShape, type SnowCase, type SnowInput } from "@/lib/kuormat/snow";
import { Field, Select } from "@/app/rakennelaskin/seina/fields";
import { Calc, Problems, Rows, Warnings, fmt, numField, useStored } from "../shared";

const MAP = "https://ym.fi/documents/1410903/38439968/Kuormat_lisays_2019-5070311E_F267_47BC_A593_AEAA20EA31FE-153592.pdf";
const slopes = (s: RoofShape) => s === "pulpetti" || s === "harja" || s === "saha";

/** Kuormakuvio katon päällä. Lapekuvioissa x on lappeen numero, muuten metrejä. */
function Diagram({ c, i, max }: { c: SnowCase; i: SnowInput; max: number }) {
  const W = 460, x1 = c.pts[c.pts.length - 1].x, X = (x: number) => 70 + (x / x1) * W, K = max > 0 ? 80 / max : 0;
  const base = 118, Y = (s: number) => base - s * K, up = i.shape === "ylempi", met = !slopes(i.shape);
  const rise = (a: number) => Math.min(42, (W / Math.max(x1, 2)) * Math.tan((Math.min(a, 80) * Math.PI) / 180));
  const roofY = base + 60;
  let roof = "";
  if (i.shape === "pulpetti") roof = `M${X(0)} ${roofY}L${X(1)} ${roofY - rise(i.a1)}V${roofY + 14}H${X(0)}Z`;
  else if (!met) {
    const n = x1 / 2, r = Math.max(rise(i.a1), rise(i.a2), 4);
    roof = `M${X(0)} ${roofY}${Array.from({ length: n }, (_, k) => `L${X(2 * k + 1)} ${roofY - r}L${X(2 * k + 2)} ${roofY}`).join("")}V${roofY + 14}H${X(0)}Z`;
  } else roof = `M${X(0)} ${base + 12}H${X(x1)}V${base + 26}H${X(0)}Z`;
  // Sama arvo näytetään vain kerran tasaisella osalla; epäjatkuvuuskohdassa arvot ovat eri lappeilla.
  const labels = c.pts.flatMap((p, k) => {
    const q = c.pts[k + 1], before = c.pts[k - 1];
    if (q && Math.abs(q.s - p.s) < 1e-9 && q.x > p.x) return [{ x: (p.x + q.x) / 2, s: p.s, a: "middle" as const }];
    if (before && Math.abs(before.s - p.s) < 1e-9 && before.x < p.x) return [];
    if ((before && before.x === p.x) || (q && q.x === p.x && Math.abs(q.s - p.s) < 1e-9)) return [];
    return [{ x: p.x, s: p.s, a: p.x === 0 ? ("start" as const) : p.x === x1 ? ("end" as const) : ("middle" as const) }];
  });
  const bottom = met ? base + 56 : roofY + 20;
  return (
    <figure>
      <figcaption>{c.label}</figcaption>
      <svg viewBox={`0 0 600 ${bottom + 6}`} role="img" aria-label={`${c.label}: ${c.pts.map((p) => `${fmt(p.s)} kN/m²`).join(", ")}`}>
        <path className="conc" d={roof} style={{ strokeWidth: 1 }} />
        {met && <rect className="conc" x={X(0) - (up ? 40 : 8)} y={up ? 4 : base - 24} width={up ? 40 : 8} height={up ? base + 22 : 50} style={{ strokeWidth: 1 }} />}
        <path className="wash" d={`M${X(0)} ${base}${c.pts.map((p) => `L${X(p.x)} ${Y(p.s)}`).join("")}L${X(x1)} ${base}Z`} style={{ fillOpacity: 0.3 }} />
        <path className="cap" d={`M${X(0)} ${base}${c.pts.map((p) => `L${X(p.x)} ${Y(p.s)}`).join("")}L${X(x1)} ${base}Z`} />
        {labels.map((l, k) => <text key={k} className="load-text" x={X(l.x) + (l.a === "start" ? 4 : 0)} y={Y(l.s) - 6} textAnchor={l.a}>{fmt(l.s)} kN/m²</text>)}
        {met && c.pts.filter((p, k) => k > 0).map((p) => <g key={p.x}>
          <path className="dim" style={{ strokeWidth: 1 }} d={`M${X(p.x)} ${base + 28}v8`} /><text x={X(p.x)} y={base + 50} textAnchor="middle">{fmt(p.x)} m</text>
        </g>)}
      </svg>
    </figure>
  );
}

export default function SnowCalculator() {
  const [i, setI] = useStored<SnowInput>("rakennelaskin.kuormat.lumi.v1", SNOW_DEFAULT, (v) => v.shape in SHAPES && ["tuulinen", "normaali", "suojainen"].includes(v.exposure) && !validateSnow(v).length);
  const r = useMemo(() => snow(i), [i]), N = numField(i, setI), v = r.values;
  const yes = (k: "guard" | "guardUp", label: string) => <Field label={label}><Select label={label} value={i[k] ? "k" : "e"} onChange={(x) => setI((p) => ({ ...p, [k]: x === "k" }))} options={[["e", "Ei"], ["k", "Kyllä"]]} /></Field>;
  const s = i.shape;
  return (
    <Calc title="Lumikuorma" code="SFS-EN 1991-1-3">
      <section className="inputs" aria-label="Lähtötiedot">
        <fieldset>
          <legend>Lumi ja maasto</legend>
          {N("sk", "Maanpinnan lumikuorma sk", "kN/m²", <>Lumi maassa s<sub>k</sub></>)}
          <Field label="Tuulensuojaisuus"><Select<Exposure> label="Tuulensuojaisuus" value={i.exposure} onChange={(exposure) => setI((p) => ({ ...p, exposure }))} options={[["tuulinen", "Tuulinen, Ce 0,8"], ["normaali", "Normaali, Ce 1,0"], ["suojainen", "Suojainen, Ce 1,2"]]} /></Field>
          {N("short", "Koko katon lyhyempi sivu", "m")}{N("long", "Koko katon pitempi sivu", "m")}
          {N("Ct", "Lämpökerroin Ct", undefined, <>Lämpökerroin C<sub>t</sub></>)}
          <p className="hint" style={{ gridColumn: "1 / -1" }}>Katso paikkakunnan s<sub>k</sub> <a href={MAP} target="_blank" rel="noreferrer">ympäristöministeriön kartasta (kuva 1)</a> ja interpoloi käyrien välillä. Oletus 2,5 on vain esimerkki. Yli 50 m leveän katon kerroin C<sub>e</sub> korotetaan automaattisesti.</p>
        </fieldset>
        <fieldset>
          <legend>Katto</legend>
          <Field label="Tilanne"><Select<RoofShape> label="Tilanne" value={s} onChange={(shape) => setI((p) => ({ ...p, shape }))} options={(Object.keys(SHAPES) as RoofShape[]).map((k) => [k, SHAPES[k]] as const)} /></Field>
          {s === "pulpetti" && N("a1", "Kaltevuus", "°")}
          {(s === "harja" || s === "saha") && <>{N("a1", "Vasemman lappeen kaltevuus", "°")}{N("a2", "Oikean lappeen kaltevuus", "°")}</>}
          {slopes(s) && yes("guard", "Lumieste tai kaide")}
          {s === "ylempi" && <>
            {N("h", "Korkeusero h", "m")}
            {N("b1", "Ylemmän rakennuksen leveys b1", "m", <>Ylemmän leveys b<sub>1</sub></>)}
            {N("b2", "Alemman katon leveys b2", "m", <>Alemman leveys b<sub>2</sub></>)}
            {N("L", "Alemman katon pituus seinän suunnassa", "m", "Alemman pituus seinän suunnassa")}
            {N("aUp", "Ylemmän katon kaltevuus", "°")}
            {i.aUp > 15 && <>{N("bUp", "Ylemmän lappeen vaakamitta", "m")}{yes("guardUp", "Ylemmällä katolla lumieste")}</>}
          </>}
          {s === "este" && <>{N("h", "Esteen korkeus h", "m")}{N("b2", "Katon leveys esteestä", "m")}</>}
          <p className="hint" style={{ gridColumn: "1 / -1" }}>{s === "ylempi" ? "Leveydet mitataan kohtisuoraan korkeampaa seinää vastaan. Ylemmän katon kaltevuus tarkoittaa alempaa kattoa kohti viettävää lapetta. Alempi katto oletetaan tasaiseksi." : s === "este" ? "Este on esimerkiksi kaide, ilmanvaihtokonehuone tai savupiippu. Katto oletetaan lähes tasaiseksi." : "Lumieste tai kaide estää lumen liukumisen, jolloin muotokerroin on vähintään 0,8."}</p>
        </fieldset>
        <button onClick={() => setI(SNOW_DEFAULT)}>Palauta esimerkki</button>
      </section>
      <section className="results" aria-label="Tulokset">
        <p className="wall-id">Lumikuorma</p>
        {!v ? <Problems errors={r.errors} /> : <>
          <div className="verdict good"><strong>Suurin lumikuorma {fmt(v.max)} kN/m²</strong><span>{SHAPES[s]}, s = μ · C<sub>e</sub> · C<sub>t</sub> · s<sub>k</sub>. Ominaisarvo katon vaakaprojektiolle.</span></div>
          <Warnings items={r.warnings} />
          {v.cases.map((c) => <Diagram key={c.label} c={c} i={i} max={v.max} />)}
          <h2>Laskennan välitulokset</h2>
          <Rows rows={v.steps} />
        </>}
        <h2>Rajaukset</h2>
        <p className="hint">Tarkista rakenne jokaisella kuormitustapauksella, sillä suurin kuorma ei aina ole määräävä. Laskuri ei käsittele kaarikattoja, usean kinostuman yhteisvaikutusta samassa kohdassa, lumiesteen kuormaa eikä jäätä. Kuvat eivät ole mittakaavassa. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
      </section>
    </Calc>
  );
}
