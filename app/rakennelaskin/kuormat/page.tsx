import type { Metadata } from "next";
import LoadCalculator from "./LoadCalculator";

export const metadata: Metadata = { title: "Kuormalaskin" };

export default function Page() {
  return <LoadCalculator />;
}
