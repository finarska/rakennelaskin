import type { Metadata } from "next";
import Kehys from "../Kehys";

export const metadata: Metadata = {
  title: { default: "Kuormalaskin", template: "%s – Kuormalaskin" },
  description: "Omapaino sekä tuuli-, lumi- ja maanpainekuormat eurokoodien ja Suomen kansallisten liitteiden mukaan.",
};

export default function KuormalaskinLayout({ children }: { children: React.ReactNode }) {
  return <Kehys nimi="Kuormalaskin" polku="/kuormalaskin">{children}</Kehys>;
}
