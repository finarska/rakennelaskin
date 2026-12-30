import type { Metadata } from "next";
import EarthCalculator from "./EarthCalculator";

export const metadata: Metadata = { title: "Maanpaine" };

export default function Page() {
  return <EarthCalculator />;
}
