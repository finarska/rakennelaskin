import type { Metadata } from "next";
import Kehys from "../Kehys";

export const metadata: Metadata = {
  title: { default: "Rakennelaskin", template: "%s – Rakennelaskin" },
  description: "Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan.",
};

export default function RakennelaskinLayout({ children }: { children: React.ReactNode }) {
  return <Kehys nimi="Rakennelaskin" polku="/rakennelaskin">{children}</Kehys>;
}
