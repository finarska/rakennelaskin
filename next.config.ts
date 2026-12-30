import type { NextConfig } from "next";

const config: NextConfig = {
  // Laskurien vanhat osoitteet ennen siirtoa /rakennelaskuri-polun alle.
  redirects: async () =>
    ["seina", "pilari", "palkki"].map((s) => ({ source: `/${s}`, destination: `/rakennelaskuri/${s}`, permanent: false })),
};

export default config;
