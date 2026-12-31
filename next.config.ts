import type { NextConfig } from "next";

const config: NextConfig = {
  // Vanhat osoitteet: laskurit olivat ensin juuressa ja sitten polussa /rakennelaskuri. Kuormalaskin oli aluksi Rakennelaskimen alla.
  redirects: async () => [
    ...["seina", "pilari", "palkki"].map((s) => ({ source: `/${s}`, destination: `/rakennelaskin/${s}`, permanent: false })),
    { source: "/rakennelaskin/kuormat", destination: "/kuormalaskin", permanent: false },
    { source: "/rakennelaskuri/:polku*", destination: "/rakennelaskin/:polku*", permanent: false },
  ],
  // Latauslaskin on oma Vercel-projektinsa (finarska/latauslaskin). Sivu hakee hintansa juuripoluista, joten myös ne ohjataan.
  // Jäykistyslaskin on samoin oma projektinsa (finarska/stabiliteetti), yksi HTML-tiedosto.
  rewrites: async () => [
    ...["/latauslaskin", "/hinnat", "/hinnat-vara", "/api/kuukaudet", "/api/laturi"].map((p) => ({ source: p, destination: `https://latauslaskin.vercel.app${p}` })),
    { source: "/stabiliteetti", destination: "https://stabiliteetti.vercel.app/" },
  ],
};

export default config;
