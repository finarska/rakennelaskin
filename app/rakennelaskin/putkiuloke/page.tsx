import type { Metadata } from "next";
import CantileverCalculator from "./CantileverCalculator";

export const metadata: Metadata = { title: "Teräsputkiuloke" };

export default function Page() {
  return <CantileverCalculator />;
}
