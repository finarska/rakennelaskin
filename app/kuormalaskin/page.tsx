import Valintasivu from "../Valintasivu";
import { OmapainoKuva, TuuliKuva, LumiKuva, MaanpaineKuva } from "../kuvat";

export default function Page() {
  return (
    <Valintasivu
      otsikko="Kuormalaskurit"
      rivit={[
        {
          href: "/kuormalaskin/omapaino", nimi: "Omapaino", kuva: <OmapainoKuva />,
          kuvaus: "Rakenteen omapaino kerroksittain, palkin ja pilarin paino sekä rakennusmateriaalien painot taulukkona lähteineen. SFS-EN 1991-1-1.",
        },
        {
          href: "/kuormalaskin/tuuli", nimi: "Tuulikuorma", kuva: <TuuliKuva />,
          kuvaus: "Puuskanopeuspaine, tuulenpaine korkeusvyöhykkeittäin, julkisivun sekä tasa-, harja- ja pulpettikaton vyöhykkeiden paineet ja rakennuksen kokonaisvoima. SFS-EN 1991-1-4 ja Suomen kansallinen liite.",
        },
        {
          href: "/kuormalaskin/lumi", nimi: "Lumikuorma", kuva: <LumiKuva />,
          kuvaus: "Tasa-, pulpetti- ja harjakatot sekä kinostumat sisätaitteeseen, korkeamman rakennuksen viereen ja kaiteen tai muun esteen taakse. SFS-EN 1991-1-3 ja Suomen kansallinen liite.",
        },
        {
          href: "/kuormalaskin/maanpaine", nimi: "Maanpaine", kuva: <MaanpaineKuva />,
          kuvaus: "Lepo- ja aktiivipaine, maakerrokset, pintakuorma, pohjavesi, tiivistyspaine ja seinän toisen puolen tasaava paine. SFS-EN 1997-1 ja Suomen kansallinen liite.",
        },
      ]}
    />
  );
}
