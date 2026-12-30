# Rakennelaskuri

Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan. Next.js-sovellus, julkaisu Vercelissä ilman erillisiä asetuksia.

- `/` laskurien luettelo
- `/seina` teräsbetoniseinä (`lib/seina` laskenta, `app/seina` käyttöliittymä)
- `/pilari` teräsbetonipilari (`lib/pilari` laskenta, `app/pilari` käyttöliittymä; yhteiset osat `lib/seina` ja `app/seina`)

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
| Palo | EN 1992-1-2 taulukko 5.4, kuormat palotilanteen yhdistelmistä (ψ1/ψ2, FI) |

Rajaus: jäykistetty seinä, 1 m kaista, nivelpäinen momenttikuvio. Ei tarkista seinän tason suuntaista leikkausta, pistekuormia, aukon pieliä, halkeamaleveyttä, ankkurointia eikä jatkoksia.

## Teräsbetonipilarin laskentaperusteet

Kuormitusyhdistelmät, materiaalit, epätarkkuudet, N–M-kestävyys ja betonipeite kuten seinällä. Lisäksi:

| Asia | Kohta |
|---|---|
| Hoikkuus | 5.8.8 nimellinen kaarevuus, d kaavasta (5.35) |
| Vino taivutus | 5.8.9, yhtälö (5.39); mittaepätarkkuus yhdessä suunnassa kerrallaan, e2 molemmissa |
| Pyöreä pilari | Puristusjännityslohko, lujuus 0,9·fcd (3.1.7(3)) |
| Leikkaus | 6.2.2 VRd,c tai 6.2.3 VRd,s, cotθ 1–2,5 |
| Raudoitus | 9.5, As,max = 0,06·Ac ja scl,tmax = min(15ø; b; 400) (FI) |
| Palo | EN 1992-1-2 menetelmä A, yhtälö (5.7), emax = 0,4h (FI), kuormat ψ1 (lumi, tuuli) ja ψ2 |

Rajaus: jäykistetty pilari, jonka päät on tuettu, tai mastopilari. Kahta kohtisuoraa tuulta ei yhdistetä. Ei tarkista vinoa leikkausta, halkeamaleveyttä, ankkurointia, jatkoksia, konsoleita eikä perustusliitosta. Mastopilarin palonkestoa ei voi arvioida menetelmällä A.
