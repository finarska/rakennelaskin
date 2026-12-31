import Link from "next/link";
import s from "./page.module.css";

export type Rivi = { href: string; nimi: string; kuvaus: string; kuva: React.ReactNode };

// Osion valintasivu: samat rivit ja sama ruudukko kuin aloitussivulla.
export default function Valintasivu({ otsikko, rivit }: { otsikko: string; rivit: Rivi[] }) {
  return (
    <main className={`${s.sivu} ${s.valinta}`}>
      <h1>{otsikko}</h1>
      <nav className={s.laskurit} aria-label={otsikko}>
        {rivit.map((r) => (
          <Link key={r.href} className={s.kortti} href={r.href}>
            {r.kuva}
            <strong>{r.nimi}</strong>
            <span>{r.kuvaus}</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
