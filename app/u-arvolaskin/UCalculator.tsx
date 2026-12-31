"use client";
import { useMemo } from "react";
import { RATIO_MAX, displayOrder, lambdaRatio, thicknessFor, uvalue, validateU, woodL, woodShare, type Layer, type Part, type UInput } from "@/lib/uarvo/calc";
import { MATERIALS, type MaterialId } from "@/lib/uarvo/materials";
import { TYPES, fromType, layer, outerLayers, typeOf } from "@/lib/uarvo/types";
import { Field, Num, Select } from "@/app/rakennelaskin/seina/fields";
import { Problems, Rows, Warnings, fmt, numField, useStored } from "@/app/kuormalaskin/shared";
import { LayerDrawing } from "./LayerDrawing";

const TITLE: Record<Part, string> = { seina: "Seinän U-arvo", alapohja: "Alapohjan U-arvo", ylapohja: "Yläpohjan U-arvo" };
const GROUPS = { eriste: "Eristeet", betoni: "Betoni ja laasti", puu: "Puu", tiili: "Tiili", levy: "Levyt", muu: "Muut" };
const oneOf = (v: unknown, o: string[]) => o.includes(v as string);
const wellFormed = (part: Part) => (v: UInput) =>
  Array.isArray(v.layers) && v.layers.length <= 12 && v.layers.every((l) => l && typeof l === "object" && Object.hasOwn(MATERIALS, l.m) && typeof l.name === "string" && typeof l.frame === "boolean") &&
  !!typeOf(part, v.type) && oneOf(v.base, ["ilma", "ryominta", "maa"]) && oneOf(v.use, ["lammin", "puolilammin", "loma"]) && oneOf(v.gap, ["0", "1", "2"]) &&
  oneOf(v.edge, ["ei", "vaaka", "pysty"]) && oneOf(v.fw, ["0.02", "0.05", "0.1"]) && !validateU(v).length;

export default function UCalculator({ part }: { part: Part }) {
  const initial = useMemo(() => fromType(part, TYPES[part][0].id), [part]);
  const [i, setI] = useStored<UInput>(`u-arvolaskin.${part}.v1`, initial, wellFormed(part));
  const outer = outerLayers(part, i), { order, num } = displayOrder(part, i.layers.length, outer.length);
  // Laskennan ulkopuoliset kerrokset ovat seinässä ja yläpohjassa ennen, alapohjassa jälkeen laskettavien.
  const down = part === "alapohja", extra = (down ? [...outer].reverse() : outer).map((o, k) => ({ ...o, no: down ? i.layers.length + k + 1 : k + 1 }));
  const r = useMemo(() => uvalue(part, i, num), [part, i]);
  const step = down ? -1 : 1, N = numField(i, setI), v = r.values, type = typeOf(part, i.type)!;
  const set = (p: Partial<UInput>) => setI((s) => ({ ...s, ...p }));
  const setLayer = (k: number, p: Partial<Layer>) => setI((s) => ({ ...s, layers: s.layers.map((l, n) => (n === k ? { ...l, ...p } : l)) }));
  const remove = (k: number) => setI((s) => ({ ...s, layers: s.layers.filter((_, n) => n !== k), main: s.main > k || s.main === s.layers.length - 1 ? Math.max(0, s.main - 1) : s.main }));
  const swap = (k: number, to: number) => setI((s) => {
    const a = [...s.layers]; [a[to], a[k]] = [a[k], a[to]];
    return { ...s, layers: a, main: s.main === k ? to : s.main === to ? k : s.main };
  });
  const add = () => setI((s) => (down ? { ...s, layers: [...s.layers, layer("villa", 50)] } : { ...s, layers: [layer("villa", 50), ...s.layers], main: s.main + 1 }));
  const outRows = extra.map((o) => <tr key={`u${o.no}`} className="u-out"><td>{o.no}</td><td>{o.name}</td><td colSpan={5}>{o.kind === "maa" ? "lasketaan maan λ:lla" : i.base === "ryominta" ? "lasketaan ryömintätilan arvoilla" : "ei lasketa"}</td></tr>);
  const RsiRow = v && <tr key="rsi"><td>Sisäpuolinen pintavastus R<sub>si</sub></td><td /><td /><td /><td>{fmt(v.Rsi)}</td></tr>;
  const RseRow = v && <tr key="rse"><td>{i.base === "maa" ? "Maan pintavastus" : "Ulkopuolinen pintavastus"} R<sub>se</sub></td><td /><td /><td /><td>{fmt(v.Rse)}</td></tr>;
  const groups = [...new Set(TYPES[part].map((t) => t.group))], ground = i.base === "maa";
  const best = v ? v.need : null;
  return (
    <main className="calc">
      <div className="head">
        <h1>{TITLE[part]} <span>SFS-EN ISO 6946{part === "alapohja" ? " ja 13370" : ""}</span></h1>
        <div className="actions"><button onClick={() => window.print()}>Tulosta laskelma</button></div>
      </div>
      <div className="cols">
        <section className="inputs" aria-label="Lähtötiedot">
          <fieldset className="u-type">
            <legend>Rakenne</legend>
            <Field label="Rakennetyyppi">
              <select aria-label="Rakennetyyppi" value={i.type} onChange={(e) => setI((s) => fromType(part, e.target.value, s))}>
                {groups.map((g) => <optgroup key={g} label={g}>{TYPES[part].filter((t) => t.group === g).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}
              </select>
            </Field>
            <Field label="Käyttötarkoitus"><Select label="Käyttötarkoitus" value={i.use} onChange={(use) => setI((s) => ({ ...s, use, target: fromType(part, s.type, { ...s, use }).target }))} options={[["lammin", "Lämmin tila"], ["puolilammin", "Puolilämmin tila"], ["loma", "Loma-asunto"]]} /></Field>
            <p className="hint u-wide">Rakennetyypin vaihto palauttaa sen valmiit kerrokset.</p>
          </fieldset>
          <fieldset className="loads">
            <legend>{part === "seina" ? "Ainekerrokset ulkoa sisälle" : "Ainekerrokset ylhäältä alas"}</legend>
            <div className="scroll"><table className="load-table u-layers">
              <thead><tr><th>Nro</th><th>Aine</th><th>Paksuus<small>mm</small></th><th>λ<small>W/(mK)</small></th><th>Puurunko</th><th><span className="sr">Siirrä</span></th><th><span className="sr">Poista</span></th></tr></thead>
              <tbody>{!down && outRows}{order.map((k) => [i.layers[k], k] as const).map(([l, k]) => (
                <tr key={k}>
                  <td>{num(k)}</td>
                  <td>
                    <select aria-label={`Kerroksen ${num(k)} aine`} value={l.m} onChange={(e) => { const m = e.target.value as MaterialId; setLayer(k, { m, name: MATERIALS[m].name, l: MATERIALS[m].l }); }}>
                      {Object.entries(GROUPS).map(([g, n]) => <optgroup key={g} label={n}>{(Object.keys(MATERIALS) as MaterialId[]).filter((m) => MATERIALS[m].group === g).map((m) => <option key={m} value={m}>{MATERIALS[m].name}</option>)}</optgroup>)}
                    </select>
                    {l.m === "muu" && <input aria-label={`Kerroksen ${num(k)} nimi`} value={l.name} maxLength={60} onChange={(e) => setLayer(k, { name: e.target.value })} />}
                  </td>
                  <td><Num label={`Kerroksen ${num(k)} paksuus`} value={l.d} onChange={(d) => setLayer(k, { d })} /></td>
                  <td><Num label={`Kerroksen ${num(k)} lämmönjohtavuus`} value={l.l} onChange={(x) => setLayer(k, { l: x })} /></td>
                  <td><input type="checkbox" aria-label={`Kerroksessa ${num(k)} on puurunko`} checked={l.frame} onChange={(e) => setLayer(k, { frame: e.target.checked })} /></td>
                  <td><button className="del" aria-label={`Siirrä kerros ${num(k)} ylemmäs`} disabled={!i.layers[k + step]} onClick={() => swap(k, k + step)}>↑</button></td>
                  <td><button className="del" aria-label={`Poista kerros ${num(k)}`} disabled={i.layers.length < 2} onClick={() => remove(k)}>×</button></td>
                </tr>
              ))}{down && outRows}</tbody>
            </table></div>
            <button className="add" disabled={i.layers.length >= 12} onClick={add}>Lisää kerros</button>
            {i.layers.some((l) => l.frame) && (
              <div className="scroll u-frames"><table className="load-table u-layers">
                <thead><tr><th>Puurunko</th><th>Puun leveys<small>mm</small></th><th>Jako k<small>mm</small></th><th>Muut puut<small>% alasta</small></th><th>Puun λ<small>W/(mK)</small></th><th>Puuta<small>%</small></th><th>λ-suhde<small>enint. 5</small></th></tr></thead>
                <tbody>{order.map((k) => [i.layers[k], k] as const).map(([l, k]) => l.frame && (
                  <tr key={k}>
                    <td>{num(k)} {l.name}</td>
                    {([["b", "puun leveys"], ["s", "runkojako"], ["extra", "muut puut"]] as const).map(([c, n]) => <td key={c}><Num label={`Kerroksen ${num(k)} ${n}`} value={l[c]} onChange={(x) => setLayer(k, { [c]: x })} /></td>)}
                    <td><Num label={`Kerroksen ${num(k)} puun lämmönjohtavuus`} value={woodL(l)} onChange={(lw) => setLayer(k, { lw })} /></td>
                    <td>{Number.isFinite(woodShare(l)) ? fmt(100 * woodShare(l), 1) : "–"}</td>
                    <td className={lambdaRatio(l) > RATIO_MAX + 1e-9 ? "no" : undefined}>{Number.isFinite(lambdaRatio(l)) ? fmt(woodL(l) / l.l, 1) : "–"}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            <p className="hint">Lämmönjohtavuudet ovat tyypillisiä arvoja. Vaihda eristeille valitun tuotteen λ<sub>U</sub>. λ-suhde on puun ja eristeen lämmönjohtavuuksien suhde. Muut puut tarkoittaa esimerkiksi ala- ja yläohjauspuita. {i.vent ? "Tuuletusvälin ulkopuolisia kerroksia ei lasketa mukaan." : ""}</p>
          </fieldset>
          <fieldset>
            <legend>Reunaehdot ja korjaukset</legend>
            {i.base === "ilma" && <Field label="Tuuletusväli ulkopinnassa"><Select label="Tuuletusväli ulkopinnassa" value={i.vent ? "k" : "e"} onChange={(x) => set({ vent: x === "k" })} options={[["k", "On, hyvin tuulettuva"], ["e", "Ei"]]} /></Field>}
            <Field label="Raot eristeessä"><Select label="Raot eristeessä" value={i.gap} onChange={(gap) => set({ gap })} options={[["0", "Ei rakoja, ΔU″ 0"], ["1", "Rakoja, ΔU″ 0,01"], ["2", "Ilma kiertää, ΔU″ 0,04"]]} /></Field>
            {!ground && <>
              {N("fn", "Eristeen lävistävät kiinnikkeet", "/m²")}
              {i.fn > 0 && <>{N("fd", "Kiinnikkeen halkaisija", "mm")}{N("fl", "Kiinnikkeen lämmönjohtavuus", "W/mK", "Kiinnikkeen λ")}</>}
            </>}
            <p className="hint u-wide">{ground ? "Raot otetaan huomioon laatan eristeessä." : "Ruostumaton teräs λ = 17, hiiliteräs 50 W/(mK). Ansaat k600, kun vinotangot ovat 300 mm välein, vastaavat 5,6 kiinnikettä/m². Muovikiinnikkeille määrä on 0."}</p>
          </fieldset>
          {i.base !== "ilma" && (
            <fieldset>
              <legend>{ground ? "Lattia ja maa" : "Lattia ja ryömintätila"}</legend>
              {N("A", "Lattian pinta-ala A", "m²")}
              {N("P", "Ulkoseinien piiri P", "m")}
              {N("w", "Ulkoseinän paksuus", "m")}
              {N("lg", "Maan lämmönjohtavuus", "W/mK", "Maan λ")}
              {ground ? <>
                <Field label="Reunaeriste"><Select label="Reunaeriste" value={i.edge} onChange={(edge) => set({ edge })} options={[["ei", "Ei lasketa"], ["vaaka", "Vaakasuora"], ["pysty", "Pystysuora"]]} /></Field>
                {i.edge !== "ei" && <>{N("D", i.edge === "vaaka" ? "Reunaeristeen leveys" : "Reunaeristeen syvyys", "m")}{N("dn", "Reunaeristeen paksuus", "mm")}{N("ln", "Reunaeristeen lämmönjohtavuus", "W/mK", "Reunaeristeen λ")}</>}
              </> : <>
                {N("h", "Lattian korkeus maasta", "m")}
                {N("Uw", "Ryömintätilan seinän U", "W/m²K")}
                {N("Rg", "Maanpinnan eristeen R", "m²K/W")}
                {N("open", "Tuuletusaukot lattia-alasta", "‰")}
                {N("v", "Tuulen keskinopeus", "m/s")}
                <Field label="Tuulisuus"><Select label="Tuulisuus" value={i.fw} onChange={(fw) => set({ fw })} options={[["0.02", "Suojainen"], ["0.05", "Tavanomainen"], ["0.1", "Avoin"]]} /></Field>
              </>}
              <p className="hint u-wide">Maan λ: savi ja siltti 1,5, hiekka ja sora 2,0, kallio 3,5 W/(mK). Jos maalaji ei ole tiedossa, käytä arvoa 2,0.</p>
            </fieldset>
          )}
          <fieldset>
            <legend>Eristeen paksuus tavoitteesta</legend>
            {N("target", "Tavoiteltu U-arvo", "W/m²K")}
            <Field label="Mitoitettava kerros"><Select label="Mitoitettava kerros" value={String(i.main)} onChange={(x) => set({ main: Number(x) })} options={order.map((k) => [String(k), `${num(k)} ${i.layers[k].name}`] as const)} /></Field>
            <div className="suggest">
              <button className="primary" disabled={!best} onClick={() => { const d = thicknessFor(part, i); if (d) setLayer(i.main, { d }); }}>Aseta paksuus</button>
              <span>{!v ? "Korjaa ensin lähtötiedot." : best ? `Pienin riittävä paksuus on ${best} mm.` : "Tavoite ei täyty 1000 mm:n paksuudellakaan."}</span>
            </div>
          </fieldset>
          <button onClick={() => setI(initial)}>Palauta esimerkki</button>
        </section>
        <section className="results" aria-label="Tulokset">
          <p className="wall-id">{type.name}</p>
          {!v ? <Problems errors={r.errors} /> : <>
            <div className={`verdict ${v.rough ? "rough" : v.ok ? "good" : "bad"}`}>
              <strong>U = {fmt(v.U)} W/(m²K)</strong>
              <span>{v.rough ? "Suuntaa-antava, laskentamenetelmä ei sovi rakenteelle. " : ""}{v.ok ? "Täyttää vertailuarvon" : "Suurempi kuin vertailuarvo"} {fmt(v.ref.U)} W/(m²K), {v.ref.name}.{v.ok ? "" : " Ylitys pitää kompensoida rakennuksen lämpöhäviöiden tasauslaskelmassa."}</span>
            </div>
            <Warnings items={r.warnings} />
            <LayerDrawing part={part} layers={i.layers} outer={outer} ties={!ground && i.fn > 0} deck={i.type === "poimulevy"} />
            <h2>Kerrosten lämmönvastukset</h2>
            <div className="scroll"><table className="values load-table">
              <thead><tr><th>{part === "seina" ? "Kerros ulkoa sisälle" : "Kerros ylhäältä alas"}</th><th>Paksuus<small>mm</small></th><th>λ<small>W/(mK)</small></th><th>Puuta<small>%</small></th><th>R<small>m²K/W</small></th></tr></thead>
              <tbody>
                {down ? RsiRow : RseRow}
                {order.map((k) => [i.layers[k], k] as const).map(([l, k]) => <tr key={k}><td>{num(k)} {l.name}</td><td>{l.d.toLocaleString("fi-FI")}</td><td>{fmt(l.l, 3)}</td><td>{l.frame ? fmt(100 * v.rows[k].f, 1) : "–"}</td><td>{fmt(v.rows[k].R, 3)}</td></tr>)}
                {down ? RseRow : RsiRow}
              </tbody>
            </table></div>
            <h2>Laskennan vaiheet</h2>
            <Rows rows={[
              ["Kokonaisvastuksen ylälikiarvo", `${fmt(v.upper, 3)} m²K/W`],
              ["Kokonaisvastuksen alalikiarvo", `${fmt(v.lower, 3)} m²K/W`],
              ["Kokonaisvastus, keskiarvo", `${fmt(v.R, 3)} m²K/W`],
              ["U ilman korjauksia", `${fmt(v.U0, 4)} W/(m²K)`],
              ["Rakojen korjaus ΔUg", `${fmt(v.dUg, 4)} W/(m²K)`],
              ...(ground ? [] : [["Kiinnikkeiden korjaus ΔUf", `${fmt(v.dUf, 4)} W/(m²K)`] as [string, string]]),
              ...(v.slab ? [
                ["Lattian mitta B = A / (0,5·P)", `${fmt(v.slab.B)} m`], ["Ekvivalentti paksuus dt", `${fmt(v.slab.dt)} m`], ["Laatan ja maan U-arvo", `${fmt(v.slab.U0, 4)} W/(m²K)`],
                ...(i.edge !== "ei" ? [["Reunaeristeen vaikutus 2·ΔΨ / B", `${fmt((2 * v.slab.psi) / v.slab.B, 4)} W/(m²K)`]] : []),
              ] as [string, string][] : []),
              ...(v.crawl ? [
                ["Lattian U ilman ryömintätilaa", `${fmt(v.Uc, 4)} W/(m²K)`], ["Lattian mitta B = A / (0,5·P)", `${fmt(v.crawl.B)} m`],
                ["Maan kautta Ug", `${fmt(v.crawl.Ug, 4)} W/(m²K)`], ["Seinien ja tuuletuksen kautta Ux", `${fmt(v.crawl.Ux, 4)} W/(m²K)`],
              ] as [string, string][] : []),
              [<strong key="u">Lopullinen U-arvo</strong>, <strong key="v">{fmt(v.U, 4)} W/(m²K)</strong>],
            ]} />
          </>}
          <h2>Rajaukset</h2>
          <p className="hint">
            Vertailuarvot ovat ympäristöministeriön asetuksesta 1010/2017, 24 §. Ne eivät ole enimmäisarvoja, vaan lähtökohta rakennuksen lämpöhäviön laskentaan. Vertailu tehdään kahteen desimaaliin pyöristetyllä U-arvolla.
            {" "}Laskuri ei sisällä liitosten viivamaisia kylmäsiltoja, kuten nurkkia, ikkunoiden pieliä ja sokkeliliitoksia, eikä tarkista kosteusteknistä toimivuutta. Metallirunkoiset seinät ja {part === "ylapohja" ? "käännetyt katot" : "I-palkkien uumat"} pitää laskea erikseen.
            {part === "seina" && " Maanpaineseinät eivät kuulu laskuriin."}
            {part === "alapohja" && " Ryömintätilan pohjan oletetaan olevan enintään 0,5 m ympäröivän maanpinnan alapuolella. Pohjaveden vaikutusta ei lasketa."}
            {" "}Rakennesuunnittelija vastaa tulosten tarkistamisesta.
          </p>
        </section>
      </div>
    </main>
  );
}
