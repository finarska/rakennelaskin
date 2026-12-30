import type { Metadata } from "next";
import SteelBeamCalculator from "./SteelBeamCalculator";

export const metadata: Metadata = { title: "Teräspalkki" };

export default function Page() {
  return <SteelBeamCalculator />;
}
