import type { Metadata } from "next";
import UCalculator from "../UCalculator";

export const metadata: Metadata = { title: "Yläpohjat" };

export default function Page() {
  return <UCalculator part="ylapohja" />;
}
