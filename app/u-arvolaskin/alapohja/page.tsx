import type { Metadata } from "next";
import UCalculator from "../UCalculator";

export const metadata: Metadata = { title: "Alapohjat" };

export default function Page() {
  return <UCalculator part="alapohja" />;
}
