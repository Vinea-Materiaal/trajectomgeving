# Overdracht – stand per 21 december 2026

Voor wie (mens of Claude) verder bouwt. Lees eerst `CLAUDE.md`, `README.md`, `docs/afspraken.md` en `docs/datamodel.md`.

## Waar we staan
- Fase 1 (kadertraject) en fase 2 (trainerstraject, TiO, CWO V) zijn gebouwd volgens demo v0.9. De versie van vóór de feedbackronde staat onder de Git-tak `voor-feedbackronde`.
- **Feedbackronde opleiders (16 december 2026) verwerkt in datamodel v2** (migratie `20261217090000_v2_ombouw.sql`): geen coachplanning, rooster, bevoegdheden of vaste weekcyclus meer; rechten per functie opgeteld; registraties met datum en automatisch activiteitenlabel; clusterstand met bevestiging; één bron voor de modulestatus; begeleidingsoverzicht voor opleiders; CWO V heet CWO C. Demo v0.9 is daarmee niet meer leidend voor de werking, wel nog voor het uiterlijk.
- HI-traject gebouwd (17 december 2026).
- **Feedbackronde 3 (18 december 2026, na de testsessie):** tak `feedback-ronde-3`, migratie `20261218090000_feedback_ronde_3.sql`. Go → PvB → uitslag (geslaagd/gezakt), afronden in één keer naar 100%, nieuwe indeling van de app (Mijn traject met knoppenrij, Deelnemers, Terugblik, Beheer, "Wat kan ik?"). Zie `docs/afspraken.md` en `docs/datamodel.md`.
- **Feedbackronde 4 (21 december 2026, na een kritische review):** tak `feedback-ronde-4`, migratie `20261221090000_feedback_ronde_4.sql`. Go aanvragen vervalt (status "klaar"), stand vast na afronding/go, correctie binnen 10 minuten en ongedaan maken, datum bij mijlpalen, gezakt en CWO C terugdraaien, beheer veiliger, HI-berichten bewerken. Zie `docs/afspraken.md` en `docs/datamodel.md`. Stap 4 van het plan (uiterlijk en telefoon) staat in de tak `feedback-ronde-4-uiterlijk`. Daarmee is feedbackronde 4 klaar. To-do: "meer laden" in de Terugblik (database, later).
- Tests: `rechten_v2`, `cwo_c`, `hi_traject`, `feedback_ronde_3`, `feedback_ronde_4`, `accounts` (257 pgTAP-tests).

## Nog te doen
1. **Accounts (stap 6):** scherm "uitnodigen" voor opleiders (naam, e-mail, functies, waarschuwing bij een bestaand account) via een Edge Function; functies toekennen in de site; inloggen met een e-mailcode van 6 cijfers zodra de maildienst (Resend of Brevo) en het domein geregeld zijn. Domein raakt vinea-materiaal.nl: alleen met akkoord van Tobias.
3. DEF-trajectdocumenten aanpassen (geen coach per week, geen vaste weekcyclus): werk van de opleiders, niet van de site.

## Testprofielen (alleen testproject)
Alle wachtwoorden staan in Tobias' wachtwoordmanager, nooit in de chat of de repo. Na het aanmaken of na een nieuwe migratie: `supabase/testdata/testproject.sql` in de SQL Editor draaien. Dat script mag vaker draaien en zet de testsituatie terug rond de datum van vandaag.

| Account | Naam (verzonnen) | Functie | In de testdata |
|---|---|---|---|
| tobias.verspeek+kaderlid@gmail.com | Sanne de Vries | kaderlid | A1 zelf op "beheerst" (niet bevestigd), startgesprek met Joris |
| tobias.verspeek+kaderlid2@gmail.com | Daan Smit | kaderlid | A afgerond door Joris (alle clusters beheerst), B1 bevestigd door Emma, eerder een go op C met PvB 4.4 niet gehaald (terug te draaien), C nu "klaar voor de go", module E vrijgegeven met stap 1 |
| tobias.verspeek+hi@gmail.com | Joris Bakker | HI | |
| tobias.verspeek+hi2@gmail.com | Emma Visser | HI | |
| tobias.verspeek+opleider@gmail.com | Laurens Mol | opleider | |
| tobias.verspeek+beheerder@gmail.com | Merel Kok | beheerder | |
| tobias.verspeek+tio@gmail.com | Bram Koster | TiO én kaderlid | trainerstraject bevestigd door Sem, CWO C-logboek met dagdelen; kadertraject met A afgerond en D met de go gegeven (Go PvB KS4 open) |
| tobias.verspeek+trainer@gmail.com | Sem Verbeek | trainer (I4) | |
| tobias.verspeek+cwo@gmail.com | Fenna Vos | geen functie (alleen CWO C) | CWO C-logboek helemaal doorlopen (intern, extern, verstuurd, diploma): om de stappen terug te draaien |

Claude maakt nooit zelf accounts aan en ziet nooit wachtwoorden.

## Werkwijze en valkuilen
- **Database bijwerken:** migratie toevoegen en pushen. Daarna de workflow "Database bijwerken (testproject)" starten (Actions → Run workflow, of `gh workflow run database-test.yml`). Die zet alleen het testproject bij. Daarna het testscript opnieuw draaien.
- **Nieuwe tabellen:** het online project geeft niet automatisch rechten. Geef altijd expliciet `grant` aan `authenticated`, en niets aan `anon`.
- **Lokaal testen in de Claude-omgeving:** Postgres 16 met `postgresql-16-pgtap` (via apt) en een nagebootst `auth`-schema (tabel `auth.users`, functie `auth.uid()`, rollen `anon`/`authenticated`). Migraties op volgorde draaien, dan de testbestanden met psql. De lint (`supabase db lint`) draait alleen in GitHub.
- **E-mail:** de ingebouwde mail van Supabase is niet bruikbaar voor de +adressen. Daarom kan in de testomgeving worden ingelogd met wachtwoord.
- **Publieke sleutel:** in GitHub staat de variabele `SUPABASE_ANON_KEY_TEST` (begint met `sb_publishable_`). De geheimen zijn `SUPABASE_ACCESS_TOKEN` (alleen voor het testproject) en `SUPABASE_DB_PASSWORD_TEST`.
- **Namen:** in demo's, tests en testdata alleen verzonnen namen.
