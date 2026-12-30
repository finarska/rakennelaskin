import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Rakennelaskuri", template: "%s – Rakennelaskuri" },
  description: "Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fi">
      <body>
        <header className="top"><Link href="/">Rakennelaskuri</Link></header>
        {children}
      </body>
    </html>
  );
}
