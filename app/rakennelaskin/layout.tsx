import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { default: "Rakennelaskin", template: "%s – Rakennelaskin" },
  description: "Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan.",
};

export default function RakennelaskinLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top"><Link href="/">eraste.fi</Link> / <Link href="/rakennelaskin">Rakennelaskin</Link></header>
      {children}
    </>
  );
}
