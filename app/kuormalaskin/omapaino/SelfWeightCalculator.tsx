"use client";
import { useMemo, useState } from "react";
import { G, GROUPS, MATERIALS, SOURCES, material, type Material } from "@/lib/kuormat/materials";
import { KINDS, MEMBER_DEFAULT, PRESETS, STRUCTURE_DEFAULT, fromPreset, layerOf, member, structure, validateMember, validateStructure, type Kind, type Layer, type MemberInput, type Shape, type StructureInput } from "@/lib/kuormat/selfweight";
import { SERIES_LABEL, profilesOf, type AnySeries } from "@/lib/teras/profiles";
import { Field, Num, Select } from "@/app/rakennelaskin/seina/fields";
import { Calc, Problems, Rows, fmt, numField, useStored } from "../shared";

const unitOf = (m: Material) => (m.unit === "vol" ? "kN/m³" : "kN/m²");
const val = (x: number) => x.toLocaleString("fi-FI", { maximumFractionDigits: x < 1 ? 3 : 2 });
const range = (m: Material) => (m.lo !== undefined ? `${val(m.lo)}–${val(m.g)}` : val(m.g));
const kg = (m: Material) => { const f = (x: number) => ((x * 1000) / G).toLocaleString("fi-FI", { maximumFractionDigits: m.unit === "vol" ? 0 : 1 }); return m.lo !== undefined ? `${f(m.lo)}–${f(m.g)}` : f(m.g); };

function MaterialSelect({ value, onChange, label, only }: { value: string; onChange: (id: string) => void; label: string; only?: Material["unit"] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {GROUPS.map((g) => { const ms = MATERIALS.filter((m) => m.group === g && (!only || m.unit === only)); return ms.length > 0 && <optgroup key={g} label={g}>{ms.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>; })}
    </select>
  );
}

function Source({ m }: { m: Material }) {
  const s = SOURCES[m.src] as { label: string; url?: string };
  return <>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a> : s.label}{m.note && <small className="own-note">{m.note}</small>}</>;
}

function MaterialTable({ add }: { add: (id: string) => void }) {
  const [q, setQ] = useState(""), [group, setGroup] = useState(""), [added, setAdded] = useState("");
  const list = MATERIALS.filter((m) => m.src !== "oma" && (!group || m.group === group) && `${m.name} ${m.group}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section className="results own-table" aria-labelledby="own-materials">
      <h2 id="own-materials" style={{ marginTop: 0 }}>Materiaalien painot</h2>
      <div className="own-filter">
        <input type="search" aria-label="Hae materiaalia" placeholder="Hae, esim. kipsilevy" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Materiaaliryhmä" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">Kaikki ryhmät</option>{GROUPS.filter((g) => g !== "Oma materiaali").map((g) => <option key={g}>{g}</option>)}</select>
      </div>
      <p className="sr" role="status">{added && `${added} lisätty rakenteeseen.`}</p>
      <div className="scroll own-list" tabIndex={0} role="region" aria-label="Materiaalitaulukko">
        <table className="values load-table">
          <thead><tr><th>Materiaali</th><th>Paino</th><th>Massa</th><th>Lähde</th><th><span className="sr">Lisää</span></th></tr></thead>
          <tbody>{list.map((m) => (
            <tr key={m.id}><td>{m.name}</td><td>{range(m)} {unitOf(m)}</td><td>{kg(m)} {m.unit === "vol" ? "kg/m³" : "kg/m²"}</td><td><Source m={m} /></td>
              <td><button className="del" aria-label={`Lisää ${m.name} rakenteeseen`} title="Lisää rakenteeseen" onClick={() => { add(m.id); setAdded(m.name); }}>+</button></td></tr>
          ))}</tbody>
        </table>
        {list.length === 0 && <p className="hint">Hakua vastaavaa materiaalia ei ole. Voit lisätä sen rakenteeseen kohdasta Oma materiaali.</p>}
      </div>
      <p className="hint">Kun lähteessä on vaihteluväli, laskuri käyttää ylärajaa. Jos omapaino on edullinen, esimerkiksi nosteessa tai kaatumisessa, vaihda painoksi alaraja. Käytä tuotteen omaa painoa, kun se on tiedossa.</p>
    </section>
  );
}

const okLayers = (v: StructureInput) => v.kind in KINDS && Array.isArray(v.layers) && v.layers.every((l) => l && typeof l === "object" && typeof l.ribs === "boolean" && typeof l.flat === "boolean");

export default function SelfWeightCalculator() {
  const [i, setI] = useStored<StructureInput>("rakennelaskin.kuormat.omapaino.v1", STRUCTURE_DEFAULT, (v) => okLayers(v) && !validateStructure(v).length);
  const [j, setJ] = useStored<MemberInput>("rakennelaskin.kuormat.omapaino.sauva.v1", MEMBER_DEFAULT, (v) => ["suorakaide", "pyorea", "profiili"].includes(v.shape) && v.series in SERIES_LABEL && !validateMember(v).length);
  const r = useMemo(() => structure(i), [i]), s = useMemo(() => member(j), [j]), v = r.values, w = s.values;
  const N = numField(i, setI), M = numField(j, setJ), wall = i.kind === "seina";
  const set = (n: number, p: Partial<Layer>) => setI((x) => ({ ...x, layers: x.layers.map((l, k) => (k === n ? { ...l, ...p } : l)) }));
  const add = (id: string) => setI((x) => ({ ...x, layers: [...x.layers, layerOf(id)] }));
  const move = (n: number) => setI((x) => { const a = [...x.layers]; [a[n - 1], a[n]] = [a[n], a[n - 1]]; return { ...x, layers: a }; });
  const profiles = profilesOf(j.series);
  return (
    <>
      <Calc title="Omapaino" code="SFS-EN 1991-1-1">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset>
            <legend>Rakenne</legend>
            <Field label="Aloita esimerkistä"><select aria-label="Aloita esimerkistä" value="" onChange={(e) => e.target.value && setI(fromPreset(e.target.value))}><option value="">Valitse…</option>{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Rakenteen tyyppi"><Select<Kind> label="Rakenteen tyyppi" value={i.kind} onChange={(kind) => setI((p) => ({ ...p, kind }))} options={(Object.keys(KINDS) as Kind[]).map((k) => [k, KINDS[k]] as const)} /></Field>
            {i.kind === "katto" && N("slope", "Katon kaltevuus", "°")}
            {N("L", wall ? "Seinän korkeus" : "Kuormitusleveys", "m")}
          </fieldset>
          <fieldset className="loads">
            <legend>{wall ? "Kerrokset ulkoa sisään" : "Kerrokset ylhäältä alas"}</legend>
            <ol className="own-layers">
              {i.layers.map((l, n) => {
                const m = material(l.m), at = `Kerros ${n + 1}`, vol = m?.unit === "vol";
                return (
                  <li key={n}>
                    <div className="own-mat"><MaterialSelect label={`${at}, materiaali`} value={l.m} onChange={(id) => { const x = layerOf(id); set(n, { m: id, g: x.g, t: x.t, flat: l.flat || x.flat }); }} />
                      <button className="del" disabled={n === 0} aria-label={`Siirrä kerros ${n + 1} ylemmäs`} title="Siirrä ylemmäs" onClick={() => move(n)}>↑</button>
                      <button className="del" aria-label={`Poista kerros ${n + 1}`} title="Poista" onClick={() => setI((x) => ({ ...x, layers: x.layers.filter((_, k) => k !== n) }))}>×</button></div>
                    <div className="own-nums">
                      {vol && <label><span>Paksuus mm</span><Num label={`${at}, paksuus mm`} value={l.t} onChange={(t) => set(n, { t })} /></label>}
                      <label><span>Paino {m && unitOf(m)}</span><Num label={`${at}, paino ${m ? unitOf(m) : ""}`} value={l.g} onChange={(g) => set(n, { g })} /></label>
                      {vol && <label><span>Peitto</span><select aria-label={`${at}, peitto`} value={l.ribs ? "r" : "k"} onChange={(e) => set(n, { ribs: e.target.value === "r" })}><option value="k">Koko ala</option><option value="r">Runko, k-jako</option></select></label>}
                      {vol && l.ribs && <><label><span>Leveys b mm</span><Num label={`${at}, leveys b mm`} value={l.b} onChange={(b) => set(n, { b })} /></label><label><span>Jako k mm</span><Num label={`${at}, jako k mm`} value={l.k} onChange={(k) => set(n, { k })} /></label></>}
                      {i.kind === "katto" && <label><span>Suunta</span><select aria-label={`${at}, suunta`} value={l.flat ? "v" : "l"} onChange={(e) => set(n, { flat: e.target.value === "v" })}><option value="l">Lappeella</option><option value="v">Vaakatasossa</option></select></label>}
                    </div>
                  </li>
                );
              })}
            </ol>
            <button className="add" onClick={() => add("tb")}>Lisää kerros</button>
            <p className="hint">Valitse tolpille, palkeille ja ruoteille peitoksi Runko. Niiden paino jaetaan silloin koko alalle suhteessa b/k. Rungon välissä oleva eriste lasketaan koko alalle, mikä on hieman varmalla puolella.</p>
          </fieldset>
          <button onClick={() => setI(STRUCTURE_DEFAULT)}>Palauta esimerkki</button>
        </section>
        <section className="results" aria-label="Tulokset">
          <p className="wall-id">Omapaino</p>
          {!v ? <Problems errors={r.errors} /> : <>
            <div className="verdict good"><strong>Omapaino g<sub>k</sub> = {fmt(v.g)} kN/m²</strong><span>{fmt(v.kg, 0)} kg/m²{i.kind === "katto" ? " vaakaneliötä kohden" : wall ? " seinäneliötä kohden" : ""}</span></div>
            <h2>Kerrosten painot</h2>
            <div className="scroll"><table className="values load-table own-result">
              <thead><tr><th>Kerros</th><th>kN/m²</th><th>kg/m²</th><th>Osuus</th></tr></thead>
              <tbody>{v.rows.map((x, n) => { const p = v.g > 0 ? (100 * x.g) / v.g : 0; return <tr key={n}><td>{x.name}</td><td>{fmt(x.g, 3)}</td><td>{fmt((x.g * 1000) / G, 1)}</td><td><span className="own-bar"><i style={{ width: `${p}%` }} /></span>{fmt(p, 0)} %</td></tr>; })}</tbody>
            </table></div>
            <h2>Kuormat</h2>
            <Rows rows={[
              [wall ? "Viivakuorma seinän alla, ominaisarvo" : "Viivakuorma kuormitusleveydeltä, ominaisarvo", `${fmt(v.line)} kN/m`],
              [<>Mitoitusarvo 1,35 · g<sub>k</sub> (6.10a)</>, `${fmt(1.35 * v.g)} kN/m² · ${fmt(1.35 * v.line)} kN/m`],
              [<>Mitoitusarvo 1,15 · g<sub>k</sub> (6.10b)</>, `${fmt(1.15 * v.g)} kN/m² · ${fmt(1.15 * v.line)} kN/m`],
              [<>Edullisena 0,9 · g<sub>k</sub></>, `${fmt(0.9 * v.g)} kN/m² · ${fmt(0.9 * v.line)} kN/m`],
            ]} />
          </>}
          <h2>Rajaukset</h2>
          <p className="hint">Mitoitusarvot ovat seuraamusluokalle CC2 (K<sub>FI</sub> = 1,0). Aukkoja ei vähennetä seinän painosta. Siirrettävät väliseinät käsitellään hyötykuormana (SFS-EN 1991-1-1, 6.3.1.2), eivätkä ne ole mukana. Rakennesuunnittelija vastaa tulosten tarkistamisesta.</p>
        </section>
        <section className="inputs" aria-label="Palkin tai pilarin lähtötiedot">
          <fieldset>
            <legend>Palkki tai pilari</legend>
            <Field label="Poikkileikkaus"><Select<Shape> label="Poikkileikkaus" value={j.shape} onChange={(shape) => setJ((p) => ({ ...p, shape }))} options={[["suorakaide", "Suorakaide"], ["pyorea", "Pyöreä"], ["profiili", "Teräsprofiili"]]} /></Field>
            {j.shape === "profiili" ? <>
              <Field label="Profiilisarja"><Select<AnySeries> label="Profiilisarja" value={j.series} onChange={(series) => setJ((p) => ({ ...p, series, profile: profilesOf(series)[0].name }))} options={(Object.keys(SERIES_LABEL) as AnySeries[]).map((k) => [k, SERIES_LABEL[k]] as const)} /></Field>
              <Field label="Profiili"><Select label="Profiili" value={j.profile} onChange={(profile) => setJ((p) => ({ ...p, profile }))} options={profiles.map((p) => [p.name, p.name] as const)} /></Field>
            </> : <>
              <Field label="Materiaali"><MaterialSelect only="vol" label="Palkin materiaali" value={j.m} onChange={(m) => setJ((p) => ({ ...p, m, g: material(m)!.g }))} /></Field>
              {M("g", "Tilavuuspaino", "kN/m³")}
              {M("b", j.shape === "pyorea" ? "Halkaisija" : "Leveys b", "mm")}
              {j.shape === "suorakaide" && M("h", "Korkeus h", "mm")}
            </>}
            {M("L", "Pituus", "m")}
          </fieldset>
        </section>
        <section className="results" aria-label="Palkin tai pilarin tulokset">
          {!w ? <Problems errors={s.errors} /> : <>
            <div className="verdict good"><strong>Palkki tai pilari {fmt(w.g)} kN/m</strong><span>{fmt(w.kg, 1)} kg/m</span></div>
            <Rows rows={[["Koko sauva", `${fmt(w.total)} kN · ${fmt(w.kg * j.L, 0)} kg`]]} />
          </>}
        </section>
      </Calc>
      <div className="calc" style={{ paddingTop: 0 }}><MaterialTable add={add} /></div>
    </>
  );
}
