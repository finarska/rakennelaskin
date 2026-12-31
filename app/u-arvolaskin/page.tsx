import Valintasivu from "../Valintasivu";
import { Seinakerrokset, AlapohjaKuva, YlapohjaKuva } from "../kuvat";

export default function Page() {
  return (
    <Valintasivu
      otsikko="U-arvolaskurit"
      rivit={[
        {
          href: "/u-arvolaskin/seina", nimi: "Seinät", kuva: <Seinakerrokset />,
          kuvaus: "Betonisandwich ja muut betoniseinät eri eristeillä, puurunkoseinät, CLT ja massiivihirsi. SFS-EN ISO 6946.",
        },
        {
          href: "/u-arvolaskin/alapohja", nimi: "Alapohjat", kuva: <AlapohjaKuva />,
          kuvaus: "Maanvarainen laatta, tuulettuva ryömintätila ja ulkoilmaan rajoittuva alapohja. SFS-EN ISO 6946 ja 13370.",
        },
        {
          href: "/u-arvolaskin/ylapohja", nimi: "Yläpohjat", kuva: <YlapohjaKuva />,
          kuvaus: "Ristikko- ja palkkikatot, ontelo- ja betonilaatat sekä kantava poimulevy. SFS-EN ISO 6946.",
        },
      ]}
    />
  );
}
