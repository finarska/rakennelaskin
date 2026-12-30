import type { NextConfig } from "next";

const config: NextConfig = {
  // Laskurien vanhat osoitteet ennen siirtoa /rakennelaskuri-polun alle.
  redirects: async () =>
    ["seina", "pilari", "palkki"].map((s) => ({ source: `/${s}`, destination: `/rakennelaskuri/${s}`, permanent: false })),
  // Latauslaskin on oma Vercel-projektinsa (finarska/latauslaskin). Sivu hakee hintansa juuripoluista, joten myös ne ohjataan.
  rewrites: async () =>
    ["/latauslaskin", "/hinnat", "/hinnat-vara", "/api/kuukaudet"].map((p) => ({ source: p, destination: `https://latauslaskin.vercel.app${p}` })),
};

export default config;
