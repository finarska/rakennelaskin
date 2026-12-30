import type { Metadata } from "next";
import UCalculator from "../UCalculator";

export const metadata: Metadata = { title: "Seinät" };

export default function Page() {
  return <UCalculator part="seina" />;
}
