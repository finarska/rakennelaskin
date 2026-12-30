"use client";
import { useEffect, useState, type ReactNode } from "react";

const parse = (s: string) => (s.trim() === "" ? NaN : Number(s.trim().replace(/\s/g, "").replace("−", "-").replace(",", ".")));
const show = (v: number) => (Number.isFinite(v) ? String(v).replace(".", ",") : "");

/** Lukukenttä, joka hyväksyy sekä pilkun että pisteen desimaalierottimena. */
export function Num({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const [text, setText] = useState(show(value));
  useEffect(() => {
    setText((t) => (Object.is(parse(t), value) ? t : show(value)));
  }, [value]);
  return (
    <input type="text" inputMode="text" aria-label={label} value={text} aria-invalid={Number.isNaN(parse(text))}
      onChange={(e) => { setText(e.target.value); onChange(parse(e.target.value)); }} />
  );
}

export function Field({ label, unit, children }: { label: ReactNode; unit?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="ctl">{children}{unit && <i>{unit}</i>}</span>
    </label>
  );
}

export function Select<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

/** Muotoilee suureiden alaindeksit, esim. "MEd" → M ja alaindeksi Ed. */
const SYMBOL = /(?<![\wåäö])(?:My,Ed|Mz,Ed|My,Rd|Mz,Rd|Mb,Rd|Nc,Rd|Nb,Rd|Vpl,Rd|Lcr,y|Lcr,z|Lcr|kyy|kyz|kzy|kzz|χLT|θcr|CmLT|Cmy|Cmz|fy|fu|Am(?=\/V))(?![\wåäö])|(φ)(\(∞,t0\)|ef)|(As),([vh]|min)|(VRd|cmin),(c|dur|s|max)|(scl),tmax|(l0),fi|(Mb,Rd|MV,Rd|λLT|χLT|FEd|FRd|VRd|θcr|θa|η1|η2|σa|fy|γM0|γM1|γM2|f1|MEdh|MEdb|MEd|MRd|NEd|NRd|VEd|M0Ed|cnom|Δcdev|μfi|λlim|fcd|fyd|fck|γC|bw|emax|Kr|Kφ|Ac|dg|lw|l0|ei|e0|e2|wk|wmax|FE|σs|σc|ρw|fctm|lbd|kt|k2|k3|Ecm|Mcr|εcs|Asw|As)(?![\wåäö])/g;
export function Sym({ children }: { children: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of children.matchAll(SYMBOL)) {
    const t = m[0];
    const cut = t.startsWith("Δ") ? 2 : 1;
    out.push(children.slice(last, m.index), t.slice(0, cut), <sub key={m.index}>{t.slice(cut)}</sub>);
    last = m.index + t.length;
  }
  out.push(children.slice(last));
  return <>{out}</>;
}
