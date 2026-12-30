import type { Metadata } from "next";
import BeamCalculator from "./BeamCalculator";

export const metadata: Metadata = { title: "Teräsbetonipalkki" };

export default function Page() {
  return <BeamCalculator />;
}
