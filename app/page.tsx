import Link from "next/link";

// Uusi alisivu: lisää kansio app/<nimi>/ ja sille linkki tähän.
export default function Home() {
  return (
    <main className="home">
      <h1>eraste.fi</h1>
      <Link className="tile" href="/rakennelaskuri">
        <strong>Rakennelaskuri</strong>
        <span>Teräsbetoniseinän, -pilarin ja -palkin mitoitus eurokoodien ja Suomen kansallisten liitteiden mukaan.</span>
      </Link>
      {/* Oma projektinsa, ohjaus tiedostossa next.config.ts. Siksi <a> eikä <Link>. */}
      <a className="tile" href="/latauslaskin">
        <strong>Latauslaskin</strong>
        <span>Sähköauton halvimmat lataustunnit pörssisähköllä ja vuosikulujen vertailu polttomoottoriautoon.</span>
      </a>
    </main>
  );
}
