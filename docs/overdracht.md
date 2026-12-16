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
| Database | Migraties in `supabase/migrations/`, op het testproject gezet. Datamodel en rechten voor het **kadertraject** (zie `docs/datamodel.md`) |
| Tests | `supabase/tests/`, 56 pgTAP-tests, draaien in GitHub bij elke push (workflow "Controle") |
| App | Stap 1 klaar: opmaak van de demo, kop met naam en rolwissel, uitleg per rol, adressen met `#/`, lijst met kaderleden. Trajectscherm en weekscherm werken, maar krijgen in stap 2 en 3 de indeling van de demo. |

## Nog te bouwen (uit demo v0.9)
**Kadertraject:**
- Indeling van de demo voor traject- en weekscherm, met de week in stappen (begin, tijdens, eind).
- Tijdlijn en opmerkingen.
- Tellers (KPI's) voor de opleider.
- Go-aanvragen.
- B4-stappenplan.

**Opleider:**
- Coachplanning voor het hele jaar: zomer, overig en bevoegdheden.
- Rooster inladen via CSV. De databasefunctie `importeer_rooster` bestaat al.

**Trainerstraject, TiO en CWO V:**
- Nog niet in het datamodel. Eerst een voorstel voor de tabellen en rechten.
- Testaccounts voor TiO en trainer.

**HI-traject:**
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

## Werkwijze en valkuilen
- **Database bijwerken:** migratie toevoegen en pushen. Daarna de workflow "Database bijwerken (testproject)" starten (`gh workflow run database-test.yml`). Die zet alleen het testproject bij.
- **Nieuwe tabellen:** het online project geeft niet automatisch rechten. Geef altijd expliciet `grant` aan `authenticated`, en niets aan `anon`. Lokaal en in GitHub gaat dit wél vanzelf, dus tests merken het niet.
- **Lokaal testen in de Claude-omgeving:** Docker-images en pgTAP-bronnen zijn daar niet bereikbaar. Werkwijze: lokale Postgres 16 met een nagebootst `auth`-schema (zonder default privileges) en een kleine pgTAP-imitatie. De echte pgTAP-run is die in GitHub.
- **E-mail:** de ingebouwde mail van Supabase is niet bruikbaar voor de +adressen. Daarom kan in de testomgeving worden ingelogd met wachtwoord. Een maildienst (Resend of Brevo) en een domein regelen we vóór de meivakantie. Dat raakt het domein vinea-materiaal.nl, dus alleen met akkoord.
- **Publieke sleutel:** in GitHub staat de variabele `SUPABASE_ANON_KEY_TEST` (begint met `sb_publishable_`). De geheimen zijn `SUPABASE_ACCESS_TOKEN` (alleen voor het testproject) en `SUPABASE_DB_PASSWORD_TEST`.
- **Supabase-CLI:** gebruik `db push --remote --yes`. De workflow regelt dat al.
- **Namen:** in demo's, tests en testdata alleen verzonnen namen.
