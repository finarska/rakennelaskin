import Link from "next/link";
import s from "./page.module.css";

// Uusi alisivu: lisää kansio app/<nimi>/ ja sille linkki tähän.
export default function Home() {
  return (
    <div className={s.runko}>
      <main className={s.sivu}>
        <h1>
          <span className="sr">Eraste</span>
          <span aria-hidden="true"><Elogo />raste</span>
        </h1>
        <nav className={s.laskurit} aria-label="Laskurit">
          <Link className={s.kortti} href="/rakennelaskin">
            <Palkki />
            <strong>Rakennelaskin</strong>
            <span>Teräsbetoniseinän, -pilarin ja -palkin mitoitus eurokoodien ja Suomen kansallisten liitteiden mukaan.</span>
          </Link>
          <Link className={s.kortti} href="/kuormalaskin">
            <Kuormat />
            <strong>Kuormalaskin</strong>
            <span>Omapaino, tuulikuorma, lumikuorma kinostumineen ja maanpaine eurokoodien ja Suomen kansallisten liitteiden mukaan.</span>
          </Link>
          <Link className={s.kortti} href="/u-arvolaskin">
            <Seinakerrokset />
            <strong>U-arvolaskin</strong>
            <span>Betoni- ja puurunkoseinien, alapohjien ja yläpohjien U‑arvot eri eristeillä sekä vertailu määräysten arvoihin.</span>
          </Link>
          {/* Omat projektinsa, ohjaus tiedostossa next.config.ts. Siksi <a> eikä <Link>. */}
          <a className={s.kortti} href="/stabiliteetti">
            <Runko />
            <strong>Jäykistyslaskin</strong>
            <span>Teräsbetonisen kerrostalon stabiliteetti, jäykistävien seinien voimasuureet, välipohjien rengasraudoitus ja perustuskuormat.</span>
          </a>
          <a className={`${s.kortti} ${s.lataus}`} href="/latauslaskin">
            <Tuntihinnat />
            <strong>Latauslaskin</strong>
            <span>Sähköauton halvimmat lataustunnit pörssisähköllä ja vuosikulujen vertailu polttomoottoriautoon.</span>
          </a>
        </nav>
      </main>
      <footer className={s.alatunniste}>© eraste.fi</footer>
    </div>
  );
}

// Sama E kuin kuvakkeessa app/icon.svg, ilman taustaa: otsikon ensimmäinen kirjain.
function Elogo() {
  return (
    <svg viewBox="256 230 512 564">
      <path d="M281 230H743a25 25 0 0 1 25 25V307a25 25 0 0 1-25 25H358V691H743a25 25 0 0 1 25 25V768a25 25 0 0 1-25 25H281a25 25 0 0 1-25-25V255a25 25 0 0 1 25-25Z" fill="#fff" />
      <rect x="410" y="461" width="307" height="102" rx="25" fill="#00ecfd" />
    </svg>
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

// Kuvituskuva: tuuli, lumikinos korkeamman osan vieressä ja maanpaine kellarin seinää vasten.
function Kuormat() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#2b3550" />
      <path d="M0 176H480V260H0Z" fill="#5a4a3c" />
      <path d="M150 50H270V232H150Z" fill="#a9b5b9" /><path d="M270 122H390V232H270Z" fill="#6f7f86" />
      <path d="M150 50V38H270V50Z" fill="#eef3f4" /><path d="M270 122V76Q300 106 350 110H390V122Z" fill="#eef3f4" />
      <g stroke="#e0793c" strokeWidth="5" fill="none"><path d="M46 70H122M46 104H122M46 138H122" /><path d="M118 196H138M94 218H138" /></g>
      <path d="M138 70 120 60V80ZM138 104 120 94V114ZM138 138 120 128V148ZM148 196 134 188V204ZM148 218 134 210V226Z" fill="#e0793c" />
    </svg>
  );
}

// Kuvituskuva: sandwich-seinän kerrokset ja lämpötilan lasku eristeen läpi.
function Seinakerrokset() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#3a2f45" />
      <path d="M110 0H190V260H110Z" fill="#a9b5b9" /><path d="M190 0H320V260H190Z" fill="#e9c46a" /><path d="M320 0H365V260H320Z" fill="#6f7f86" />
      <path d="M190 40 320 80M190 120 320 80M190 120 320 160M190 200 320 160M190 200 320 240" stroke="#8a6f2c" strokeWidth="3" />
      <path d="M0 62H96L110 68 190 74 320 204 365 208 379 214H480" fill="none" stroke="#e0793c" strokeWidth="6" strokeLinejoin="round" />
    </svg>
  );
}

// Kuvituskuva: kerrostalon pohja, jäykistävät seinät ja tuuli.
function Runko() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#23393d" />
      <path d="M150 44H410V216H150Z" fill="#2d484d" />
      <g fill="none" strokeWidth="10">
        <path d="M150 39V221M410 39V221" stroke="#4fc0a6" /><path d="M155 44H405M155 216H405" stroke="#c6d65c" />
        <path d="M236 49V130M236 130H300" stroke="#f6c23e" /><path d="M324 211V130" stroke="#f5843a" />
      </g>
      <path d="M40 90H112M40 130H112M40 170H112" stroke="#eef3f4" strokeWidth="5" />
      <path d="M132 90 112 79V101ZM132 130 112 119V141ZM132 170 112 159V181Z" fill="#eef3f4" />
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
