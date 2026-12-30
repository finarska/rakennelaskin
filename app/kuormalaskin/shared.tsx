"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Field, Num } from "@/app/rakennelaskin/seina/fields";

export const fmt = (x: number, n = 2) => (Math.abs(x) < 0.5 * 10 ** -n ? 0 : x).toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
export const sgn = (x: number, n = 2) => (x > 0.5 * 10 ** -n ? "+" : "") + fmt(x, n);

/** Syöte, joka säilyy selaimessa. Viallinen tai vanhentunut tallennus ohitetaan. */
export function useStored<T extends object>(key: string, initial: T, valid: (v: T) => boolean) {
  const [v, setV] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) ?? "null");
      const m = { ...initial, ...s } as T;
      if (s && (Object.keys(initial) as (keyof T)[]).every((k) => typeof m[k] === typeof initial[k]) && valid(m)) setV(m);
    } catch { /* ohitetaan */ }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* tallennus ei käytössä */ }
  }, [key, v, loaded]);
  return [v, setV] as const;
}

export function Calc({ title, code, children }: { title: string; code: string; children: ReactNode }) {
  return (
    <main className="calc">
      <div className="head">
        <h1>{title} <span>{code} + Suomen kansallinen liite</span></h1>
        <div className="actions"><button onClick={() => window.print()}>Tulosta laskelma</button></div>
      </div>
      <div className="cols">{children}</div>
    </main>
  );
}

type NumKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];
export const numField = <T,>(i: T, setI: (f: (p: T) => T) => void) =>
  function N(k: NumKey<T>, label: string, unit?: string, shown: ReactNode = label) {
    return <Field key={String(k)} label={shown} unit={unit}><Num label={label} value={i[k] as number} onChange={(x) => setI((p) => ({ ...p, [k]: x }))} /></Field>;
  };

export function Problems({ errors }: { errors: string[] }) {
  return <div className="verdict bad"><strong>Tarkista lähtötiedot</strong><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></div>;
}
export const Warnings = ({ items }: { items: string[] }) => items.length > 0 && <ul className="warn">{items.map((w) => <li key={w}>{w}</li>)}</ul>;
export const Rows = ({ rows }: { rows: [ReactNode, ReactNode][] }) => <dl>{rows.map(([a, b], k) => <div key={k}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;
