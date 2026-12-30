import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { default: "Kuormalaskin", template: "%s – Kuormalaskin" },
  description: "Omapaino sekä tuuli-, lumi- ja maanpainekuormat eurokoodien ja Suomen kansallisten liitteiden mukaan.",
};

export default function KuormalaskinLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top"><Link href="/">eraste.fi</Link> / <Link href="/kuormalaskin">Kuormalaskin</Link></header>
      {children}
    </>
  );
}
