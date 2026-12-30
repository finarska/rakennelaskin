# Rakennelaskuri

Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan. Next.js-sovellus, julkaisu Vercelissä ilman erillisiä asetuksia.

- `/` laskurien luettelo
- `/seina` teräsbetoniseinä (`lib/seina` laskenta, `app/seina` käyttöliittymä)

```
npm install
npm run dev        # http://localhost:3000
npm test           # laskennan testit
npm run build
```

## Teräsbetoniseinän laskentaperusteet

| Asia | Kohta |
|---|---|
| Kuormitusyhdistelmät | SFS-EN 1990, 6.10a ja 6.10b, Suomen kansallinen liite |
| Materiaalit | EN 1992-1-1 luku 3, αcc = 0,85, viruma liite B |
| Epätarkkuudet | 5.2, ei = θi·l0/2; vähimmäisepäkeskisyys 6.1(4) |
| 2. kertaluvun vaikutukset | 5.8.8 nimellinen kaarevuus, rajahoikkuus 5.8.3.1 |
| N–M-kestävyys | 6.1, suorakaiteen muotoinen jännitysjakauma 3.1.7(3) |
| Leikkaus tasoa vastaan | 6.2.2, VRd,c |
| Raudoitus | 9.6, As,vmax = 0,06·Ac (FI) |
| Betonipeite | 4.4.1, cmin,dur Suomen taulukosta |
| Palo | EN 1992-1-2 taulukko 5.4, ηfi = 0,7 |

Rajaus: jäykistetty seinä, 1 m kaista, nivelpäinen momenttikuvio. Ei tarkista seinän tason suuntaista leikkausta, pistekuormia, aukon pieliä, halkeamaleveyttä, ankkurointia eikä jatkoksia.
