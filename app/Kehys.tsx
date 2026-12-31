import Link from "next/link";
import logo from "./logo-pieni.webp";

// Laskurisivujen yhteinen yläpalkki ja alatunniste. Logo vie aloitussivulle.
export default function Kehys({ nimi, polku, children }: { nimi: string; polku: string; children: React.ReactNode }) {
  return (
    <div className="kehys">
      <header className="top">
        <Link className="logo" href="/"><img src={logo.src} width={logo.width} height={logo.height} alt="eraste.fi, aloitussivu" /></Link>
        <span aria-hidden="true">/</span>
        <Link href={polku}>{nimi}</Link>
      </header>
      <div className="kehys-sisalto">{children}</div>
      <footer className="copyright">© eraste.fi</footer>
    </div>
  );
}
