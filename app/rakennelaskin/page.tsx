import Valintasivu from "../Valintasivu";
import { SeinaKuva, PilariKuva, PalkkiKuva, TeraspalkkiKuva, TeraspilariKuva, UlokeKuva } from "../kuvat";

export default function Page() {
  return (
    <Valintasivu
      otsikko="Mitoituslaskurit"
      rivit={[
        {
          href: "/rakennelaskin/seina", nimi: "Teräsbetoniseinä", kuva: <SeinaKuva />,
          kuvaus: "Kantavan seinän puristus, taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.",
        },
        {
          href: "/rakennelaskin/pilari", nimi: "Teräsbetonipilari", kuva: <PilariKuva />,
          kuvaus: "Suorakaide- tai pyöreän pilarin puristus, vino taivutus, hoikkuus, leikkaus, raudoitus, betonipeite ja palonkesto. Myös mastopilari. SFS-EN 1992-1-1 ja Suomen kansallinen liite.",
        },
        {
          href: "/rakennelaskin/palkki", nimi: "Teräsbetonipalkki", kuva: <PalkkiKuva />,
          kuvaus: "Suorakaide- ja T-palkin taivutus, leikkaus, halkeamaleveys, taipuma, ankkurointi, raudoitus ja palonkesto. SFS-EN 1992-1-1 ja Suomen kansallinen liite.",
        },
        {
          href: "/rakennelaskin/teraspalkki", nimi: "Teräspalkki", kuva: <TeraspalkkiKuva />,
          kuvaus: "IPE-, HEA-, HEB-, HEM- ja putkipalkin taivutus, leikkaus, kiepahdus, uuman kestävyys, taipuma ja palonkesto. SFS-EN 1993-1-1 ja Suomen kansallinen liite.",
        },
        {
          href: "/rakennelaskin/teraspilari", nimi: "Teräspilari", kuva: <TeraspilariKuva />,
          kuvaus: "I- ja H-profiilin tai putken nurjahdus, kiepahdus, puristus ja taivutus yhdessä, siirtymä ja kriittinen lämpötila. Myös mastopilari. SFS-EN 1993-1-1 ja Suomen kansallinen liite.",
        },
        {
          href: "/rakennelaskin/putkiuloke", nimi: "Teräsputkiuloke", kuva: <UlokeKuva />,
          kuvaus: "Betoniseinään kiinnitetty putki- tai I-profiilikannake, jonka päässä on kuorma, esimerkiksi betonisokkeli. Etsii pienimmän riittävän profiilin, hitsin ja kiinnityksen. SFS-EN 1993-1-1, 1993-1-8 ja 1992-4.",
        },
      ]}
    />
  );
}
