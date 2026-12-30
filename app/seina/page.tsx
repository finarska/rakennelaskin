import type { Metadata } from "next";
import WallCalculator from "./WallCalculator";

export const metadata: Metadata = { title: "Teräsbetoniseinä" };

export default function Page() {
  return <WallCalculator />;
}
