import type { Metadata } from "next";
import Kehys from "../Kehys";

export const metadata: Metadata = {
  title: { default: "U-arvolaskin", template: "%s – U-arvolaskin" },
  description: "Seinien, alapohjien ja yläpohjien U-arvot standardien SFS-EN ISO 6946 ja 13370 mukaan.",
};

export default function UArvolaskinLayout({ children }: { children: React.ReactNode }) {
  return <Kehys nimi="U-arvolaskin" polku="/u-arvolaskin">{children}</Kehys>;
}
