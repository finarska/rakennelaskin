import Link from "next/link";

export default function Home() {
  return (
    <main className="home">
      <h1>Mitoituslaskurit</h1>
      <Link className="tile" href="/seina">
        <strong>Teräsbetoniseinä</strong>
        <span>Kantavan seinän puristus, taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/pilari">
        <strong>Teräsbetonipilari</strong>
        <span>Suorakaide- tai pyöreän pilarin puristus, vino taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. Myös mastopilari. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/palkki">
        <strong>Teräsbetonipalkki</strong>
        <span>Suorakaide- ja T-palkin taivutus, leikkaus, halkeamaleveys, taipuma, ankkurointi, raudoitus ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
    </main>
  );
}
