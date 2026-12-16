# Overdracht – stand per 16 december 2026

Voor wie (mens of Claude) verder bouwt. Lees eerst `CLAUDE.md`, `README.md`, `docs/afspraken.md` en `docs/datamodel.md`.

## Doel van de volgende fase
De hele demo v0.9 nabouwen als echte site, op het testproject met de testprofielen.
- **Referentie:** `docs/referentie/demo-v0.9.html`, een kopie van demo v0.9. Die is leidend voor werking, teksten én uiterlijk. Open hem in een browser en kijk per rol (de knop "Bekijk als").
- **Volgorde:** dezelfde als in de kennisbank.
  1. Kadertraject (test in de meivakantie 2027): dat heeft voorrang.
  2. Trainerstraject en CWO V (meiopleiding).
  3. HI-traject (HI-dag).
- **Werkwijze:** bij een grotere wijziging eerst een voorstel, pas bouwen na akkoord van Tobias. Tobias controleert na elke stap zelf op de testsite. Volgorde en besluiten: zie `docs/afspraken.md`, "Bouw van de site".

## Wat er al is
| Onderdeel | Stand |
|---|---|
| Accounts en omgevingen | GitHub-org Vinea-Materiaal, Supabase-org "Vinea Zeilscholen" (Frankfurt). Test `fvdivewsldvgftgrtwhi`, live `pemuuiqievloitnifmfl` (nog leeg, niet aanraken zonder akkoord) |
| Site | https://vinea-materiaal.github.io/trajectomgeving/ (GitHub Pages, gekoppeld aan het testproject) |
| Database | Migraties in `supabase/migrations/`, op het testproject gezet. Datamodel en rechten voor het **kadertraject** (zie `docs/datamodel.md`), met de aanvullingen van fase 1 |
| Tests | `supabase/tests/`, 118 pgTAP-tests, draaien in GitHub bij elke push (workflow "Controle") |
| App | **Fase 1 (kadertraject) en fase 2 (trainer, TiO, CWO V) zijn gebouwd**, zie hieronder |

### Fase 1: kadertraject (16 december 2026)
- **Uiterlijk:** de CSS van demo v0.9, kop met naam en rolwissel (alleen bij meer rollen), uitleg per rol, adressen met `#/`.
- **Overzicht opleider:** vijf tellers (ik begeleid nu, nu actief, zonder coach, wachten op bevestiging, go-gesprek gevraagd), filters (ook zeilcoaches en schippers) en rijen met balkjes per module. **HI:** kaderleden op de eigen locatie.
- **Trajectscherm:** tabbladen Traject, Weken en Tijdlijn. Modules klappen uit tot clusters met indicatoren; de opleider wijzigt de stand met een klik; kaderlid en coach kiezen "+ focus". Zijkolom met Deze week, Mijlpalen (afronden, go geven, go-gesprek aanvragen, intrekken) en Opmerking plaatsen.
- **Weekscherm:** coachblok met wat de coach mag begeleiden, en drie stappen: begin (focus kiezen), dagelijks gesprek, eindgesprek (zelfbeoordeling, coach bevestigt). Labels "bewerkt" en "later toegevoegd".
- **B4:** aanmelden, start-go, vier stappen in vaste volgorde, afronden.
- **Coachplanning:** zomerraster per week met coachkeuze per vakje en belasting per coach, voor- en naseizoen, bevoegdheden van HI's per seizoen, en **rooster inladen** (CSV, kolom functie: zeilcoach/zc, schipper/sc, kader of HI). Test-CSV: `supabase/testdata/rooster-test.csv`.
- **Database (migratie `20261216160000_fase1_aanvullingen.sql`):** zeilcoach/schipper per week, tijdlijn als functie, één open go-aanvraag per module, `rond_b4_af`, `modules_van_coach`. En een herstel: een opleider of OiO als coach begeleidt nu A tot en met D (eerder kon een kaderlid dan geen focus in C of D kiezen).

### Nog niet in fase 1 (bewust)
- Tellers voor TiO, HI en CWO V, het tabblad HI's en Trainers & CWO V: komen na fase 1.
- Een beheerscherm voor gebruikers en rollen (nu in Supabase).
- Een kaderlid kan na de maandag na het wisselweekend niets meer toevoegen; alleen een opleider kan dat (label "later toegevoegd"). Dat volgt het datamodel van 16 december. Op de beslislijst als het anders moet.

### Fase 2: trainerstraject, TiO en CWO V (16 december 2026)
- **TiO:** Traject (modules A–D met begeleider en afsluiting), Opleidingsmomenten (kalender, moment in drie stappen: bij de start, tijdens het werken, na afloop), CWO V-logboek en Tijdlijn. Zijkolom Nu, Kwalificatie trainer (opleider geeft akkoord op B, C en D) en Opmerking.
- **CWO V-logboek:** openen door de deelnemer zelf, dagdelen invullen, wijzigen en weghalen, aftekenen door de trainer, lijst "mag aftekenen", akkoord intern, externe training, verstuurd, diploma, en "Logboek afdrukken" (CWO-formulier vooraf ingevuld). Ook voor iemand zonder rol (alleen CWO V).
- **Trainer (I4):** "Af te tekenen" en de TiO's die je nu begeleidt. **HI:** ook de TiO's die je nu begeleidt.
- **Opleider:** tabblad Trainers &amp; CWO V; coachplanning met trainingsweekenden en meiopleiding (begeleider per TiO, TiO toevoegen) en het scherm Activiteiten; tellers met het TiO-deel.

## Nog te bouwen
**HI-traject (fase 3):**
- Nog niet in het datamodel. Eerst een voorstel.

## Testprofielen (alleen testproject)
Alle wachtwoorden staan in Tobias' wachtwoordmanager, nooit in de chat of de repo. Na het aanmaken: `supabase/testdata/testproject.sql` in de SQL Editor draaien. Dat script mag vaker draaien en zet de testsituatie terug rond de datum van vandaag.

| Account | Naam | Rol |
|---|---|---|
| tobias.verspeek+kaderlid@gmail.com | Sanne de Vries | kaderlid (De Viking, coach Joris) |
| tobias.verspeek+kaderlid2@gmail.com | Daan Smit | kaderlid (Us Hiem, coach Emma; eerder bij Joris, week gesloten) |
| tobias.verspeek+hi@gmail.com | Joris Bakker | HI De Viking, mag dit seizoen ook C |
| tobias.verspeek+hi2@gmail.com | Emma Visser | HI Us Hiem |
| tobias.verspeek+opleider@gmail.com | Laurens Mol | opleider |
| tobias.verspeek+beheerder@gmail.com | Merel Kok | beheerder |

### Volgorde van de testprofielen (afspraak 16 december 2026)
1. **Eerst** wordt het kadertraject helemaal afgebouwd met deze zes profielen, inclusief het uiterlijk van de demo. Er komen in deze fase geen nieuwe profielen bij.
2. **Is die set klaar,** dan meldt Claude dat en geeft aan welke extra testprofielen nodig zijn voor de volgende fase. Denk aan een TiO, een trainer (I4), een OiO en eventueel een CWO V-deelnemer die geen TiO is. Bij elk profiel staat het voorgestelde e-mailadres (`tobias.verspeek+…@gmail.com`) en de rol.
3. **Tobias maakt die accounts aan** in Supabase: Create new user, met Auto Confirm User aan. Claude breidt `supabase/testdata/testproject.sql` uit en bouwt dan het trainerstraject, CWO V en het HI-traject.

Claude maakt nooit zelf accounts aan en ziet nooit wachtwoorden.

### Testprofielen fase 2 (16 december 2026)
| Account | Naam (verzonnen) | Rol |
|---|---|---|
| tobias.verspeek+tio@gmail.com | Bram Koster | TiO (trainer in opleiding) |
| tobias.verspeek+trainer@gmail.com | Sem Verbeek | trainer (I4), mag aftekenen in het CWO V-logboek |
| tobias.verspeek+cwo@gmail.com | Fenna Vos | CWO V-deelnemer, geen TiO |

Een OiO-account is niet nodig: een OiO heeft dezelfde rechten als een opleider (besluit Tobias 16 december 2026). Het testscript geeft deze accounts naam en rol zodra ze bestaan, en zet ook klaar: een testweekend dat nu open is (Bram met begeleider Sem), de opleidingsmomenten van 2027, en de CWO V-logboeken van Bram en Fenna.

## Werkwijze en valkuilen
- **Database bijwerken:** migratie toevoegen en pushen. Daarna de workflow "Database bijwerken (testproject)" starten (`gh workflow run database-test.yml`). Die zet alleen het testproject bij.
- **Nieuwe tabellen:** het online project geeft niet automatisch rechten. Geef altijd expliciet `grant` aan `authenticated`, en niets aan `anon`. Lokaal en in GitHub gaat dit wél vanzelf, dus tests merken het niet.
- **Lokaal testen in de Claude-omgeving:** Docker-images en pgTAP-bronnen zijn daar niet bereikbaar. Werkwijze: lokale Postgres 16 met een nagebootst `auth`-schema (zonder default privileges) en een kleine pgTAP-imitatie. De echte pgTAP-run is die in GitHub.
- **E-mail:** de ingebouwde mail van Supabase is niet bruikbaar voor de +adressen. Daarom kan in de testomgeving worden ingelogd met wachtwoord. Een maildienst (Resend of Brevo) en een domein regelen we vóór de meivakantie. Dat raakt het domein vinea-materiaal.nl, dus alleen met akkoord.
- **Publieke sleutel:** in GitHub staat de variabele `SUPABASE_ANON_KEY_TEST` (begint met `sb_publishable_`). De geheimen zijn `SUPABASE_ACCESS_TOKEN` (alleen voor het testproject) en `SUPABASE_DB_PASSWORD_TEST`.
- **Supabase-CLI:** gebruik `db push --remote --yes`. De workflow regelt dat al.
- **Namen:** in demo's, tests en testdata alleen verzonnen namen.
