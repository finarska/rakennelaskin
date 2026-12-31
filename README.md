# Rakennelaskin

Rakenteiden mitoituslaskurit eurokoodien ja Suomen kansallisten liitteiden mukaan. Next.js-sovellus, julkaisu Vercelissä ilman erillisiä asetuksia. Vanhat osoitteet `/rakennelaskuri/...`, `/seina`, `/pilari` ja `/palkki` ohjautuvat uusiin (`next.config.ts`).

Sivusto on osoitteessa eraste.fi. Uusi alisivu: lisää kansio `app/<nimi>/` ja sille linkki tiedostoon `app/page.tsx`.

- `/` etusivu
- `/rakennelaskin` laskurien luettelo
- `/rakennelaskin/seina` teräsbetoniseinä (`lib/seina` laskenta, `app/rakennelaskin/seina` käyttöliittymä)
- `/rakennelaskin/pilari` teräsbetonipilari (`lib/pilari` laskenta, `app/rakennelaskin/pilari` käyttöliittymä; yhteiset osat `lib/seina` ja `app/rakennelaskin/seina`)
- `/rakennelaskin/palkki` teräsbetonipalkki (`lib/palkki`, `app/rakennelaskin/palkki`)
- `/rakennelaskin/teraspalkki` teräspalkki (`lib/teraspalkki`, `app/rakennelaskin/teraspalkki`; yhteiset osat `lib/teras`)
- `/rakennelaskin/teraspilari` teräspilari (`lib/teraspilari` ja yhteiset teräsosat `lib/teras`, `app/rakennelaskin/teraspilari`)
- `/rakennelaskin/putkiuloke` teräsputkiuloke (`lib/putkiuloke`, `app/rakennelaskin/putkiuloke`; teräksen yhteiset osat `lib/teras`)
- `/kuormalaskin` kuormalaskurien luettelo: `/omapaino`, `/tuuli`, `/lumi` ja `/maanpaine` (`lib/kuormat`, `app/kuormalaskin`); vanha `/rakennelaskin/kuormat` ohjautuu tänne
- `/u-arvolaskin` U-arvolaskurien luettelo: `/seina`, `/alapohja` ja `/ylapohja` (`lib/uarvo`, `app/u-arvolaskin`); valmiit rakenteet `types.ts`, aineet `materials.ts`
- `/stabiliteetti` kerrostalon jäykistyslaskin, oma projektinsa `finarska/stabiliteetti`; `next.config.ts` ohjaa sivun sinne
- `/latauslaskin` sähköauton latauslaskin, oma projektinsa `finarska/latauslaskin`; `next.config.ts` ohjaa sivun ja sen hintahaut sinne

```
npm install
npm run dev        # http://localhost:3000
npm test           # laskennan testit
npm run build
```

## Pienimmän riittävän ratkaisun haku

`lib/haku.ts` ja `app/rakennelaskin/Haku.tsx`. Haku kokeilee koot pienimmästä alkaen ja hyväksyy vain ratkaisun, jonka kaikki tarkistukset täyttyvät.

- Seinä, pilari ja palkki: ensin pienin poikkileikkaus, sitten sille kevein raudoitus. Isompi koko on mukana, jos teräs vähenee vähintään 5 %. Betonipeite kasvaa vain rasitusluokan tai palon vaatiessa, betonin lujuus ei muutu.
- Rajat: seinän pystyraudoitus enintään 0,02·Ac, pilarin pääraudoitus alle 0,04·Ac, palkin vetoteräs myötää murtorajatilassa.
- Pilari, johon palon menetelmä A ei sovellu (masto tai l0 yli 6 m): haku tehdään ilman paloa, ja palonkesto jää avoimeksi.
- Teräspalkki ja -pilari: kunkin profiilisarjan kevein riittävä profiili.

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

## Teräsbetonipalkin laskentaperusteet

| Asia | Kohta |
|---|---|
| Kuormitusyhdistelmät | SFS-EN 1990, 6.10a ja 6.10b (FI), käyttörajatilassa pitkäaikainen ja ominaisyhdistelmä |
| Taivutus | 6.1, suorakaiteen muotoinen jännitysjakauma, suorakaide- ja T-poikkileikkaus |
| Leikkaus | 6.2.2 ja 6.2.3, cot θ = 1–2,5 |
| Halkeamaleveys | 7.3.4, wmax Suomen taulukosta 3 |
| Teräsjännitys | 7.2(5), k3 = 0,6 (FI) |
| Taipuma | 7.4.3, viruma, halkeilu (β = 0,5) ja kutistuma mukana |
| Ankkurointi vapaalla tuella | 9.2.1.4 ja 8.4 |
| Raudoitus | 9.2.1.1, 9.2.2 ja 8.2 (FI: k2 = 3 mm), As,max ei rajoitettu (FI) |
| Palo | EN 1992-1-2 taulukko 5.5; terästen jännitys palotilanteen kuormilla, ψ1 (lumi, tuuli) ja ψ2 |

Rajaus: yksi jänneväli tai uloke, vakiopoikkileikkaus ja sama raudoitus koko matkalla. Ei tarkista jatkuvan palkin kuormitustapauksia, vääntöä, tukipainetta, laatan ja uuman välistä leikkausta (6.2.4), kiepahdusta, reikiä eikä jatkoksia.

## Teräksen yhteiset osat

`lib/teras` on teräspalkin, -pilarin ja -ulokkeen yhteinen laskenta (N, mm, MPa):

- `materials.ts` teräslajit, fy paksuuden mukaan, γM (FI: γM0 = γM1 = 1,0, γM2 = 1,25)
- `profiles.ts` IPE, HEA, HEB, HEM ja rakenneputket; poikkileikkaussuureet lasketaan mitoista pyöristyksineen
- `section.ts` poikkileikkausluokat (taulukko 5.2), tehollinen ala, taivutus, leikkaus ja uuman kestävyys pistekuormalle
- `fire.ts` lujuus ja lämpötila palossa (EN 1993-1-2)
- `stability.ts` χ- ja χLT-käyrät (FI: λLT,0 = 0,4 ja β = 0,75 valssatuille, f = 1,0) ja kriittinen kiepahdusmomentti mielivaltaiselle momenttikuviolle

## Teräspalkin laskentaperusteet

| Asia | Kohta |
|---|---|
| Kuormitusyhdistelmät | SFS-EN 1990, 6.10a ja 6.10b (FI) |
| Poikkileikkausluokka, taivutus, leikkaus | EN 1993-1-1 5.5, 6.2.5, 6.2.6 ja 6.2.8 |
| Kiepahdus | 6.3.2, käyrät Suomen liitteestä, f = 1,0; Mcr energiamenetelmällä kunkin yhdistelmän omalla momenttikuviolla ja kuorman korkeudella |
| Uuma tuella ja pistekuorman kohdalla | EN 1993-1-5 luku 6 ja 7.2 |
| Taipuma | 7.2.1, ominaisyhdistelmä, rajat Suomen liitteestä |
| Palo | EN 1993-1-2, kriittinen lämpötila ja suojaamattoman teräksen lämpötila, kuormat ψ1 (lumi, tuuli) ja ψ2 |

Rajaus: yksi jänneväli tai uloke ja vakioprofiili. Ei käsittele luokkaa 4, normaalivoimaa, vääntöä, vinoa taivutusta, putken seinämän paikallista kestävyyttä, reikiä, liitoksia eikä palosuojauksen paksuutta.

## Teräspilarin laskentaperusteet

| Asia | Kohta |
|---|---|
| Kuormitusyhdistelmät | SFS-EN 1990, 6.10a ja 6.10b (FI), siirtymä ominaisyhdistelmällä |
| Poikkileikkaus | EN 1993-1-1 6.2.4, 6.2.6, 6.2.8 ja 6.2.9; luokassa 4 tehollinen ala puristukselle |
| Nurjahdus | 6.3.1, avoimilla profiileilla myös vääntönurjahdus 6.3.1.4 |
| Kiepahdus | 6.3.2.3, λLT,0 = 0,4 ja β = 0,75 (FI), f = 1,0 (FI) |
| Puristus ja taivutus | 6.3.3, liite B (FI: menetelmä 2) |
| Mastopilari | Nurjahduspituus sivusiirtyvänä, Cm = 0,9; pohjan poikkileikkauksessa alkuvinous 5.3.2 ja lisäkerroin 1/(1 − NEd/Ncr) |
| Palo | EN 1993-1-2 4.2.3.2 ja 4.2.3.5: kriittinen lämpötila; suojaamattoman teräksen lämpeneminen 4.2.5.1; luokka 4 enintään 450 °C (FI) |

Rajaus: vakiopoikkileikkaus, molemmista päistä tuettu tai mastopilari. Ei tarkista liitoksia, pohjalevyä, pultteja, vääntöä, reikiä, palosuojauksen paksuutta eikä luokan 4 taivutusta tai luokan 4 pyöreää putkea. Osavälille tuetulla pilarilla (Lcr/l < 1) momenttikuvion kertoimet ovat varovaisia.

## Teräsputkiulokkeen laskentaperusteet

Betoniseinään kiinnitetty putki tai I-profiili, jonka päässä on pysty- ja vaakakuorma, esimerkiksi betonisokkelin kannatus.

| Asia | Kohta |
|---|---|
| Kuormitusyhdistelmät | SFS-EN 1990, 6.10a ja 6.10b (FI), taipuma ominaisyhdistelmällä |
| Putki | EN 1993-1-1, 6.2.5, 6.2.6, 6.2.8, 6.2.9; puristava vaakavoima 6.3.1, Lcr = 2·L |
| Putken kyljet kuorman kohdalla | EN 1993-1-8, taulukko 7.11 (β = 1); kuorma jakautuu 2,5·t suuntaansa, putken pään puolella enintään päähän asti |
| I-profiilin uuma kuorman kohdalla | EN 1993-1-5, luku 6 |
| Kiepahdus | EN 1993-1-1, 6.3.2, kuorma yläpinnalla; I-profiilit ja korkeat suorakaideputket |
| Hitsi | EN 1993-1-8, 4.5.3.3 (yksinkertaistettu menetelmä), ympärihitsaus viivamallina |
| Ankkurivoimat | EN 1992-4, 6.2.1, jäykkä levy, betoni kimmoinen ja vain puristettuna |
| Ankkurien kestävyys | EN 1992-4, 7.2.1–7.2.3, jälkiasennettu mekaaninen tai kemiallinen, tai betoniin valettu kiinnityslevy, k1 = 8,9/12,7, k2 = 7,5/10,5; reunan murtumisessa koko leikkaus reunaa lähimmälle riville, sivureunan suunnassa puolet leikkauksesta ja ψα,V = 2; ψM,N = 1 |

Kiinnityslevyt (`lib/putkiuloke/plates.ts`): Kiinnityslevy = Peikko WELDA ja Kiinnityslevy Strong = Peikko WELDA Strong, 2 × 2 tapin koot. Mitat, teräkset ja taulukkokestävyydet teknisestä ohjeesta (ES 01/2020 taulukot 3, 5, 6 ja 8, samat CH 06/2018). Tapit SD1 (fuk 450, fyk 350, EN ISO 13918) ja B500B-harjatangot (fuk 550, fyk 500; ohje antaa vain teräksen nimen). Kestävyydet lasketaan EN 1992-4:n mukaan. Kartion ja leikkauksen kestävyys pienennetään kertoimella, jos laskettu arvo ylittää taulukon arvon taulukon oloissa (C25/30 halkeillut, reunat kaukana). ccr,sp = 1,5·hef, cmin 50 tai 70 mm ja vähintään 0,5·hef, hmin = hef + th + 20 mm. ETA-16/0430:n liitteitä ei ole käytetty.

Haku (`lib/putkiuloke/search.ts`) valitsee pienimmän teräsmassan (profiili, levy ja tapit) luettelon profiileista ja kiinnityslevyistä tai pohjalevyistä 10–60 mm ja ankkurivälien ruudukosta. Hitsi on pienin riittävä, 3 mm … seinämän tai uuman paksuus. Jokainen ehdotus varmistetaan koko laskelmalla. Profiilin akselin paikka seinässä ei muutu.

Rajaus: ei käsittele vääntöä eikä seinän suuntaista vaakavoimaa. Ei tarkista kuormaa tuovaa rakennetta, seinän omaa kestävyyttä, väsymistä, paloa, korroosiota eikä ankkurien siirtymää. Ankkurin tuotearvot annetaan ETA:sta; oletukset ovat esimerkkejä.

## Kuormalaskimen laskentaperusteet

Kansalliset valinnat: ympäristöministeriön ohje Rakenteiden lujuus ja vakaus, Kuormat (12.12.2019), jossa ovat asetukset 6/16 (lumi) ja 7/16 (tuuli).

| Asia | Kohta |
|---|---|
| Omapaino | EN 1991-1-1 liite A ja tuotetiedot (`lib/kuormat/materials.ts`, jokaisella arvolla lähde); vaihteluvälistä yläraja, kalteva katto g/cos α, rungon osuus b/k |
| Puuskanopeuspaine | EN 1991-1-4 4.3–4.5; vb,0 = 21 m/s, ρ = 1,25 kg/m³, maastoluokassa 0 kr = 0,18 (FI) |
| Seinien paineet | 7.2.2, taulukko 7.1, vyöhykkeet A–E kuvasta 7.5, cpe alan mukaan kuvasta 7.2; h/d > 5 kuten 5 ja ze kaikilla seinillä kuten tuulen puolella (FI) |
| Korkeusvyöhykkeet | 7.2.2(1), kuva 7.4: jako leveyden b mukaan, paine vyöhykkeen yläreunasta; välivyöhykkeen korkeus valittavissa, oletus 5 m |
| Sisäpuolinen paine | 7.2.9, oletus +0,2 ja −0,3, paine korkeudella h |
| Katot | taulukot 7.2 (tasakatto, kaide), 7.3 (pulpetti) ja 7.4 (harja), `lib/kuormat/roof.ts`; cpe vyöhykkeen omalle alalle, jos se on kuormitusalaa pienempi |
| Kokonaisvoima | 5.3(3) pinnoista D ja E, korrelaatiokerroin 7.2.2(3), sekä voimakertoimella cf (RIL 201-1, 5.3.1S, taulukot 5.1S ja 5.2S) |
| Vertailu | RIL 201-1 (2011) taulukko 4.2S ja esimerkit 9.2S–9.4S testeinä |
| Lumi katolla | EN 1991-1-3 5.2 ja 5.3, Ce 0,8 / 1,0 / 1,2 ja yli 50 m leveän katon korotus (FI) |
| Korkeampi rakennus vieressä | 5.3.6, μ2 = μs + μw, γ = 2 kN/m³; ls 2–6 m ja μw:n yläraja 0,8–2,5 alemman katon alasta (FI) |
| Kaide ja muu este | 6.2, μ2 = γh/sk rajoilla 0,8–2,0; ls 2–6 m (FI) |
| Lepopaine | EN 1997-1 9.5.2, K0 = (1 − sinφ′)(1 + sinβ) |
| Aktiivipaine | Coulombin kerroin pystysuoralle seinälle, vaakakomponentti; koheesio −2c′√K |
| Toisen puolen tasaava paine | lepo- tai aktiivipaine, vaakasuora maanpinta; vähennetään, mitoitusarvoissa edullisena kertoimella 0,9 |
| Mitoitusarvot | 6.10a ja 6.10b (FI) |

Rajaus: ei aumakattojen tuulta, erillistä kitkavoimaa, kaarikattoja, passiivipainetta eikä piste- tai viivakuormia maanpinnalla. sk luetaan kartasta käsin.

## U-arvolaskimen laskentaperusteet

| Asia | Kohta |
|---|---|
| Lämmönvastus | EN ISO 6946, ylä- ja alalikiarvon keskiarvo; eri kerrosten puurungot ristikkäin |
| Pintavastukset | Rsi 0,13 / 0,10 / 0,17 (seinä, yläpohja, alapohja), Rse 0,04; hyvin tuuletetun välin takana Rse = Rsi |
| λ-suhde | Runkokerroksen λpuu / λeriste enintään 5 (RakMk C4 2003, 2.2.5), muuten varoitus |
| Raot eristeessä | ΔU″ 0 / 0,01 / 0,04, lasketaan runkokerroksille tai ilman runkoa kaikille eristeille |
| Kiinnikkeet ja ansaat | Likikaava α = 0,8; ansas k600 on 5,6 vinotankoa/m² (vrt. VTT-R-07901-11) |
| Maanvarainen laatta | EN ISO 13370, B, dt ja reunaeriste ΔΨ |
| Ryömintätila | EN ISO 13370, Ug ja Ux, pohja enintään 0,5 m maanpinnan alapuolella |
| Vertailuarvot | Asetus 1010/2017, 24 §; asetus 868/2026 säilyttää samat arvot (toissijainen lähde rakentaja.fi) |
| Lämmönjohtavuudet | Rakennusaineet EN ISO 10456, eristeet tyypillisiä tuotearvoja, muokattavissa |

Rajaus: ei liitosten kylmäsiltoja, kosteusteknistä tarkastelua, metallirunkoja, käännettyjä kattoja, maanpaineseiniä eikä pohjaveden vaikutusta.
