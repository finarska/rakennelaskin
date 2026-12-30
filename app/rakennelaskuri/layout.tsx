import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { default: "Rakennelaskuri", template: "%s – Rakennelaskuri" },
  description: "Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan.",
};

export default function RakennelaskuriLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top"><Link href="/">eraste.fi</Link> / <Link href="/rakennelaskuri">Rakennelaskuri</Link></header>
      {children}
    </>
  );
}
