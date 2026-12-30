import type { Metadata } from "next";
import SelfWeightCalculator from "./SelfWeightCalculator";

export const metadata: Metadata = { title: "Omapaino" };

export default function Page() {
  return <SelfWeightCalculator />;
}
