import Link from "next/link";

export default function Page() {
  return (
    <main className="home">
      <h1>Kuormalaskurit</h1>
      <Link className="tile" href="/kuormalaskin/omapaino">
        <strong>Omapaino</strong>
        <span>Rakenteen omapaino kerroksittain, palkin ja pilarin paino sekä rakennusmateriaalien painot taulukkona lähteineen. SFS-EN 1991-1-1.</span>
      </Link>
      <Link className="tile" href="/kuormalaskin/tuuli">
        <strong>Tuulikuorma</strong>
        <span>Puuskanopeuspaine, tuulenpaine korkeusvyöhykkeittäin, julkisivun sekä tasa-, harja- ja pulpettikaton vyöhykkeiden paineet ja rakennuksen kokonaisvoima. SFS-EN 1991-1-4 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/kuormalaskin/lumi">
        <strong>Lumikuorma</strong>
        <span>Tasa-, pulpetti- ja harjakatot sekä kinostumat sisätaitteeseen, korkeamman rakennuksen viereen ja kaiteen tai muun esteen taakse. SFS-EN 1991-1-3 ja Suomen kansallinen liite.</span>
      </Link>
      <Link className="tile" href="/kuormalaskin/maanpaine">
        <strong>Maanpaine</strong>
        <span>Lepo- ja aktiivipaine, maakerrokset, pintakuorma, pohjavesi, tiivistyspaine ja seinän toisen puolen tasaava paine. SFS-EN 1997-1 ja Suomen kansallinen liite.</span>
      </Link>
    </main>
  );
}
