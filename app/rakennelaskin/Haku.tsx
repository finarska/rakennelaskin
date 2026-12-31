"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Option, Search } from "@/lib/haku";

const f = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const nextFrame = () => new Promise((r) => setTimeout(r, 0));

/** Pienimmän riittävän ratkaisun haku ja vaihtoehtojen luettelo. Tulokset poistuvat, kun lähtötietoja muutetaan. */
export function Haku<T>({ input, search, onPick, button, auto, none, note, heads, children }: {
  input: T;
  search: (i: T) => Search<T>;
  onPick: (i: T) => void;
  button: string;
  auto: boolean; // valitaanko pienin heti
  none: string; // teksti, kun mikään ei riitä
  note: (o: Option<T>[]) => ReactNode;
  heads: [size: string, detail: string, steel: string];
  children?: ReactNode;
}) {
  const [state, setState] = useState<{ base: T; options: Option<T>[] } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const run = useRef(0), current = useRef(input);
  current.current = input;

  // Muuttunut lähtötieto keskeyttää haun ja vanhentaa tulokset
  useEffect(() => { run.current++; setProgress(null); }, [input]);
  useEffect(() => () => { run.current++; }, []);
  const shown = state && (state.base === input || state.options.some((o) => o.input === input)) ? state.options : null;

  const start = async () => {
    const id = ++run.current, base = input, g = search(base);
    setState(null);
    setProgress(0);
    for (;;) {
      await nextFrame();
      if (id !== run.current) return;
      const n = g.next();
      if (!n.done) { setProgress(n.value); continue; }
      if (current.current !== base) return;
      setProgress(null);
      setState({ base, options: n.value });
      if (auto && n.value.length) onPick(n.value[0].input);
      return;
    }
  };

  return (
    <div className="haku">
      {children}
      <div className="suggest">
        <button className="primary" disabled={progress !== null} onClick={start}>{button}</button>
        <span role="status">{progress !== null ? `Haetaan, ${f(progress * 100)} %` : shown && !shown.length ? none : ""}</span>
      </div>
      {shown && shown.length > 0 && (
        <>
          <div className="scroll">
            <table className="haku-table">
              <thead><tr><th>{heads[0]}</th><th>{heads[1]}</th><th>{heads[2]}</th><th>Käyttöaste</th><th><span className="sr">Valitse</span></th></tr></thead>
              <tbody>
                {shown.map((o) => (
                  <tr key={o.size}>
                    <td>{o.size}</td><td>{o.detail}</td><td>{f(o.steel, 1)}</td><td>{f(Math.ceil(o.util * 100 - 1e-9))} %</td>
                    <td>{o.input === input ? <strong className="ok">Valittu</strong> : <button aria-label={`Valitse ${o.size}`} onClick={() => onPick(o.input)}>Valitse</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">{note(shown)}</p>
        </>
      )}
    </div>
  );
}

export const STEPS = [["10", "10 mm"], ["20", "20 mm"], ["50", "50 mm"]] as const;
export type Step = (typeof STEPS)[number][0];
