import type { Metadata } from "next";
import WindCalculator from "./WindCalculator";

export const metadata: Metadata = { title: "Tuulikuorma" };

export default function Page() {
  return <WindCalculator />;
}
