import Link from "next/link";

export default function Page() {
  return (
    <main className="home">
      <h1>Mitoituslaskurit</h1>
      <h2>Kuormat</h2>
      <Link className="tile" href="/rakennelaskin/kuormat">
        <strong>Kuormalaskin</strong>
        <span>Tuulikuorma ja julkisivun paineet, lumikuorma ja kinostumat sekä maanpaine. SFS-EN 1991-1-3, 1991-1-4, 1997-1 ja Suomen kansalliset liitteet.</span>
      </Link>
      <h2>Rakenteet</h2>
      <Link className="tile" href="/rakennelaskin/seina">
        <strong>Teräsbetoniseinä</strong>
        <span>Kantavan seinän puristus, taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/rakennelaskin/pilari">
        <strong>Teräsbetonipilari</strong>
        <span>Suorakaide- tai pyöreän pilarin puristus, vino taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. Myös mastopilari. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/rakennelaskin/palkki">
        <strong>Teräsbetonipalkki</strong>
        <span>Suorakaide- ja T-palkin taivutus, leikkaus, halkeamaleveys, taipuma, ankkurointi, raudoitus ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/rakennelaskin/teraspalkki">
        <strong>Teräspalkki</strong>
        <span>IPE-, HEA-, HEB-, HEM- ja putkipalkin taivutus, leikkaus, kiepahdus, uuman kestävyys, taipuma ja palonkesto. SFS-EN 1993-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/rakennelaskin/teraspilari">
        <strong>Teräspilari</strong>
        <span>I- ja H-profiilin tai putken nurjahdus, kiepahdus, puristus ja taivutus yhdessä, siirtymä ja kriittinen lämpötila. Myös mastopilari. SFS-EN 1993-1-1 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/rakennelaskin/putkiuloke">
        <strong>Teräsputkiuloke</strong>
        <span>Betoniseinään ankkuroitu putkikannake, jonka päässä on kuorma, esimerkiksi betonisokkeli: putki, hitsi, pohjalevy, ankkurit ja taipuma. SFS-EN 1993-1-1, 1993-1-8 ja 1992-4.</span>
      </Link>
    </main>
  );
}
