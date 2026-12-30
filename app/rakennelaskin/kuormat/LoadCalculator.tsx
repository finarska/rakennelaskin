"use client";
import { useEffect, useState } from "react";
import EarthPanel from "./EarthPanel";
import SnowPanel from "./SnowPanel";
import WindPanel from "./WindPanel";

const TABS = [["tuuli", "Tuulikuorma"], ["lumi", "Lumikuorma"], ["maanpaine", "Maanpaine"]] as const;
type Tab = (typeof TABS)[number][0];

/** Valittu osio on osoitteen #-osassa, joten siihen voi linkittää suoraan. */
export default function LoadCalculator() {
  const [tab, setTab] = useState<Tab>("tuuli");
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1); if (TABS.some(([k]) => k === h)) setTab(h as Tab); };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const pick = (t: Tab) => { setTab(t); history.replaceState(null, "", `#${t}`); };
  return (
    <main className="calc">
      <div className="head">
        <h1>Kuormalaskin <span>SFS-EN 1991-1-3, 1991-1-4 ja 1997-1 + Suomen kansalliset liitteet</span></h1>
        <div className="actions"><button onClick={() => window.print()}>Tulosta laskelma</button></div>
      </div>
      <nav className="tabs" aria-label="Kuorma">
        {TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => pick(k)}>{l}</button>)}
      </nav>
      {tab === "tuuli" ? <WindPanel /> : tab === "lumi" ? <SnowPanel /> : <EarthPanel />}
    </main>
  );
}
