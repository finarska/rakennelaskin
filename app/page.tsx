import Link from "next/link";

export default function Home() {
  return (
    <main className="home">
      <h1>Mitoituslaskurit</h1>
      <Link className="tile" href="/seina">
        <strong>Teräsbetoniseinä</strong>
        <span>Kantavan seinän puristus, taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
    </main>
  );
}
