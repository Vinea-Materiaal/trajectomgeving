# Overdracht – stand per 17 december 2026

Voor wie (mens of Claude) verder bouwt. Lees eerst `CLAUDE.md`, `README.md`, `docs/afspraken.md` en `docs/datamodel.md`.

## Waar we staan
- Fase 1 (kadertraject) en fase 2 (trainerstraject, TiO, CWO V) zijn gebouwd volgens demo v0.9. De versie van vóór de feedbackronde staat onder de Git-tak `voor-feedbackronde`.
- **Feedbackronde opleiders (16 december 2026) verwerkt in datamodel v2** (migratie `20261217090000_v2_ombouw.sql`): geen coachplanning, rooster, bevoegdheden of vaste weekcyclus meer; rechten per functie opgeteld; registraties met datum en automatisch activiteitenlabel; clusterstand met bevestiging; één bron voor de modulestatus; begeleidingsoverzicht voor opleiders; CWO V heet CWO C. Demo v0.9 is daarmee niet meer leidend voor de werking, wel nog voor het uiterlijk.
- Tests: `supabase/tests/rechten_v2.test.sql` en `cwo_c.test.sql` (110 pgTAP-tests).

## Nog te doen
1. **Accounts (stap 6):** scherm "uitnodigen" voor opleiders (naam, e-mail, functies, waarschuwing bij een bestaand account) via een Edge Function; functies toekennen in de site; inloggen met een e-mailcode van 6 cijfers zodra de maildienst (Resend of Brevo) en het domein geregeld zijn. Domein raakt vinea-materiaal.nl: alleen met akkoord van Tobias.
2. **HI-traject (fase 3):** pas na de feedbackronde. Eerst een voorstel voor datamodel en rechten.
3. DEF-trajectdocumenten aanpassen (geen coach per week, geen vaste weekcyclus): werk van de opleiders, niet van de site.

## Testprofielen (alleen testproject)
Alle wachtwoorden staan in Tobias' wachtwoordmanager, nooit in de chat of de repo. Na het aanmaken of na een nieuwe migratie: `supabase/testdata/testproject.sql` in de SQL Editor draaien. Dat script mag vaker draaien en zet de testsituatie terug rond de datum van vandaag.

| Account | Naam (verzonnen) | Functie | In de testdata |
|---|---|---|---|
| tobias.verspeek+kaderlid@gmail.com | Sanne de Vries | kaderlid | A1 zelf op "beheerst" (niet bevestigd), startgesprek met Joris |
| tobias.verspeek+kaderlid2@gmail.com | Daan Smit | kaderlid | A afgerond door Joris, B1 bevestigd door Emma, go-gesprek C gevraagd, module E vrijgegeven met stap 1 |
| tobias.verspeek+hi@gmail.com | Joris Bakker | HI | |
| tobias.verspeek+hi2@gmail.com | Emma Visser | HI | |
| tobias.verspeek+opleider@gmail.com | Laurens Mol | opleider | |
| tobias.verspeek+beheerder@gmail.com | Merel Kok | beheerder | |
| tobias.verspeek+tio@gmail.com | Bram Koster | TiO | voortgang bevestigd door Sem, CWO C-logboek met dagdelen |
| tobias.verspeek+trainer@gmail.com | Sem Verbeek | trainer (I4) | |
| tobias.verspeek+cwo@gmail.com | Fenna Vos | geen functie (alleen CWO C) | logboek zonder verantwoordelijk opleider |

Claude maakt nooit zelf accounts aan en ziet nooit wachtwoorden.

## Werkwijze en valkuilen
- **Database bijwerken:** migratie toevoegen en pushen. Daarna de workflow "Database bijwerken (testproject)" starten (Actions → Run workflow, of `gh workflow run database-test.yml`). Die zet alleen het testproject bij. Daarna het testscript opnieuw draaien.
- **Nieuwe tabellen:** het online project geeft niet automatisch rechten. Geef altijd expliciet `grant` aan `authenticated`, en niets aan `anon`.
- **Lokaal testen in de Claude-omgeving:** Postgres 16 met `postgresql-16-pgtap` (via apt) en een nagebootst `auth`-schema (tabel `auth.users`, functie `auth.uid()`, rollen `anon`/`authenticated`). Migraties op volgorde draaien, dan de testbestanden met psql. De lint (`supabase db lint`) draait alleen in GitHub.
- **E-mail:** de ingebouwde mail van Supabase is niet bruikbaar voor de +adressen. Daarom kan in de testomgeving worden ingelogd met wachtwoord.
- **Publieke sleutel:** in GitHub staat de variabele `SUPABASE_ANON_KEY_TEST` (begint met `sb_publishable_`). De geheimen zijn `SUPABASE_ACCESS_TOKEN` (alleen voor het testproject) en `SUPABASE_DB_PASSWORD_TEST`.
- **Namen:** in demo's, tests en testdata alleen verzonnen namen.
