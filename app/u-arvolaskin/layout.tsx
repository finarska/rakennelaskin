import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: { default: "U-arvolaskin", template: "%s – U-arvolaskin" },
  description: "Seinien, alapohjien ja yläpohjien U-arvot standardien SFS-EN ISO 6946 ja 13370 mukaan.",
};

export default function UArvolaskinLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top"><Link href="/">eraste.fi</Link> / <Link href="/u-arvolaskin">U-arvolaskin</Link></header>
      {children}
    </>
  );
}
