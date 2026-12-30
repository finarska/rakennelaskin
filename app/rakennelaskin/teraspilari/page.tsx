import type { Metadata } from "next";
import SteelColumnCalculator from "./SteelColumnCalculator";

export const metadata: Metadata = { title: "Teräspilari" };

export default function Page() {
  return <SteelColumnCalculator />;
}
