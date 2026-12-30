import Link from "next/link";
import s from "./page.module.css";

// Uusi alisivu: lisää kansio app/<nimi>/ ja sille linkki tähän.
export default function Home() {
  return (
    <main className={s.sivu}>
      <h1>eraste.fi</h1>
      <nav className={s.laskurit} aria-label="Laskurit">
        <Link className={s.kortti} href="/rakennelaskuri">
          <Palkki />
          <strong>Rakennelaskuri</strong>
          <span>Teräsbetoniseinän, -pilarin ja -palkin mitoitus eurokoodien ja Suomen kansallisten liitteiden mukaan.</span>
        </Link>
        {/* Oma projektinsa, ohjaus tiedostossa next.config.ts. Siksi <a> eikä <Link>. */}
        <a className={`${s.kortti} ${s.lataus}`} href="/latauslaskin">
          <Tuntihinnat />
          <strong>Latauslaskin</strong>
          <span>Sähköauton halvimmat lataustunnit pörssisähköllä ja vuosikulujen vertailu polttomoottoriautoon.</span>
        </a>
      </nav>
    </main>
  );
}

// Kuvituskuva: raudoitettu palkki, pääty poikkileikkauksena.
function Palkki() {
  const haat = Array.from({ length: 9 }, (_, i) => 196 + i * 40);
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#27343b" />
      <path d="M60 78 110 44H480V78Z" fill="#a9b5b9" />
      <path d="M160 78H480V218H160Z" fill="#6f7f86" />
      <path d="M160 218H480V260H110Z" fill="#1c262b" />
      <g fill="none" stroke="#4b5a61" strokeWidth="3">
        {haat.map((x) => <path key={x} d={`M${x} 92V204`} />)}
      </g>
      <path d="M160 98H480M160 194H480M160 182H480" stroke="#e0793c" strokeWidth="5" />
      <rect x="60" y="78" width="100" height="140" fill="#cfd8da" />
      <rect x="74" y="92" width="72" height="112" rx="9" fill="none" stroke="#4b5a61" strokeWidth="4" />
      <g fill="#e0793c">
        {[[85, 103], [135, 103], [85, 193], [110, 193], [135, 193]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="7" />)}
      </g>
    </svg>
  );
}

// Kuvituskuva: vuorokauden tuntihinnat, halvimmat tunnit korostettuina. Ei oikeaa hintatietoa.
function Tuntihinnat() {
  const h = [92, 70, 48, 40, 36, 42, 58, 96, 128, 142, 136, 124, 118, 112, 120, 138, 160, 184, 192, 176, 150, 126, 104, 84];
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#17443f" />
      {h.map((k, i) => (
        <rect key={i} x={12 + i * 19} y={260 - k} width="14" height={k + 4} rx="3" fill={k <= 60 ? "#f3d36b" : "#3b7a71"} />
      ))}
      <path d="M94 62 66 112H86L78 154 112 98H90Z" fill="#f3d36b" />
    </svg>
  );
}
