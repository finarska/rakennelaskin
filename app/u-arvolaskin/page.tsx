import Link from "next/link";

export default function Page() {
  return (
    <main className="home">
      <h1>U-arvolaskurit</h1>
      <Link className="tile" href="/u-arvolaskin/seina">
        <strong>Seinät</strong>
        <span>Betonisandwich ja muut betoniseinät eri eristeillä, puurunkoseinät, CLT ja massiivihirsi. SFS-EN ISO 6946.</span>
      </Link>
      <Link className="tile" href="/u-arvolaskin/alapohja">
        <strong>Alapohjat</strong>
        <span>Maanvarainen laatta, tuulettuva ryömintätila ja ulkoilmaan rajoittuva alapohja. SFS-EN ISO 6946 ja 13370.</span>
      </Link>
      <Link className="tile" href="/u-arvolaskin/ylapohja">
        <strong>Yläpohjat</strong>
        <span>Ristikko- ja palkkikatot, ontelo- ja betonilaatat sekä kantava poimulevy. SFS-EN ISO 6946.</span>
      </Link>
    </main>
  );
}
