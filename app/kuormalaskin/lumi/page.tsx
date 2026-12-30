import type { Metadata } from "next";
import SnowCalculator from "./SnowCalculator";

export const metadata: Metadata = { title: "Lumikuorma" };

export default function Page() {
  return <SnowCalculator />;
}
