import type { Metadata } from "next";
import ColumnCalculator from "./ColumnCalculator";

export const metadata: Metadata = { title: "Teräsbetonipilari" };

export default function Page() {
  return <ColumnCalculator />;
}
