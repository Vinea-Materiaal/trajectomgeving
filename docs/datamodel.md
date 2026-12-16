# Datamodel en rechten (versie 1, 16 december 2026)

Akkoord van Tobias op 16 december 2026. Dit model geldt voor het kadertraject en is zo opgezet dat het trainerstraject, CWO V en het HI-traject er later op kunnen voortbouwen.

## Tabellen

| Groep | Tabel | Inhoud |
|---|---|---|
| Mensen | `profielen`, `rollen` | Naam en actief. Het e-mailadres staat alleen in het inlogsysteem. Rollen: kaderlid, hi, opleider, oio, trainer, tio, beheerder. |
| Inhoud | `trajecten`, `modules`, `clusters`, `indicatoren` | Traject van een kaderlid (DEF). Per module de afsluiting: `coach` (A/B), `go` (C/D) of `stappen` (E). |
| Seizoen | `activiteiten`, `locaties` | Zomerweken, voor- en naseizoen, trainingsweekenden en de meiopleiding, met `open_tot` (maandag na het wisselweekend). |
| Planning | `inzet` | Persoon, activiteit, locatie, functie en coach. Samen de coachplanning. |
| | `hi_bevoegdheden` | Per seizoen de extra modules (C/D) die een HI mag begeleiden. |
| Voortgang | `deelnames`, `clusterstand`, `focus`, `logboek`, `opmerkingen` | Wie welk traject volgt, stand per cluster, weekfocus met zelfbeoordeling en bevestiging, dagelijks gesprek, tijdlijn. |
| Afsluiten | `mijlpalen`, `go_aanvragen`, `b4_traject`, `b4_stappen` | Afgerond of go (intrekbaar door opleider), go-gesprek aanvragen, B4 met start-go en vier stappen. |
| Controle | `audit_log` | Automatisch: wie wijzigde wat, wanneer, oude en nieuwe waarde. |

## Rechten

| Rol | Ziet | Mag |
|---|---|---|
| Kaderlid | Alleen het eigen traject, de namen van collega's in dezelfde week en de eigen coach | Focus kiezen, zelfbeoordeling, logboek, opmerkingen, go-gesprek aanvragen, aanmelden B4 |
| Coach | Het traject van zijn kaderlid, alleen zolang de week open is | Focus kiezen binnen de bevoegdheid, bevestigen, logboek, A/B afronden |
| HI op dezelfde locatie (geen coach) | Kaderleden op de eigen locatie, alleen in die week | Meelezen en opmerkingen plaatsen |
| Opleider / OiO | Alles | Planning, bevoegdheden, rooster inladen, go op C/D, start-go en stappen B4, stand corrigeren, mijlpalen intrekken |
| Beheerder | Ook de audit-log | Gebruikers, rollen en trajectinhoud; als enige verwijderen |

Gevoelige schrijfacties lopen via functies die zelf controleren: `voeg_focus_toe`, `verwijder_focus`, `zelfbeoordeling`, `bevestig_focus`, `corrigeer_clusterstand`, `sluit_module_af`, `trek_mijlpaal_in`, `meld_aan_b4`, `geef_b4_startgo`, `teken_b4_stap`, `importeer_rooster`.

## Rooster inladen

Keuze A: de opleiders laden het bestaande rooster in als CSV met de kolommen e-mail, activiteit, locatie en functie. Onbekende regels komen terug met een reden. Een al gekozen coach blijft staan. Daarna kiezen de opleiders per vakje de coach.

## Testen

`supabase test db` draait de tests in `supabase/tests/`. Dat gebeurt ook automatisch in GitHub bij elke wijziging (workflow "Controle").

## Aanvullingen fase 1 (16 december 2026)
Migratie `20261216160000_fase1_aanvullingen.sql`, tests in `supabase/tests/fase1_aanvullingen.test.sql`.

| Wat | Hoe |
|---|---|
| Zeilcoach of schipper | Kolom `inzet.kaderfunctie` (`zeilcoach`/`schipper`), per week, alleen bij functie kader. Komt uit het rooster. |
| Rooster inladen | Kolom functie mag nu ook `zeilcoach`/`zc` of `schipper`/`sc` zijn (wordt kader + functie), naast `kader` en `HI`. Opnieuw inladen met alleen `kader` laat een ingevulde functie staan. |
| Tijdlijn | Functie `tijdlijn(deelname)`: opmerkingen, mijlpalen en intrekkingen, go-aanvragen, B4-stappen en afgesloten weken, met naam en rol van de schrijver. Geen eigen tabel. Alleen voor wie het traject mag inzien. |
| Go-gesprek | Eén open aanvraag per module, alleen voor modules met een go (C/D) en niet als de go er al is. De go zelf handelt de aanvraag af. |
| B4 afronden | Functie `rond_b4_af(deelname)`: alleen opleider/OiO, na vier stappen. |
| Coach begeleidt | Functie `modules_van_coach(inzet)`: welke modules de coach van die week begeleidt. Een opleider of OiO als coach: A tot en met D. Een HI: A en B, plus de bevoegdheden van dat seizoen. |

## Fase 2: traject van een trainer en CWO V (16 december 2026)
Migraties `20261216170000_afsluiting_akkoord.sql`, `20261216170100_inhoud_traject_trainer.sql` en `20261216170200_fase2_trainer_cwo5.sql`, tests in `supabase/tests/fase2_trainer_cwo5.test.sql`.

| Wat | Hoe |
|---|---|
| Traject van een trainer | Traject `trainer`, modules A–D (DEF), afsluiting `akkoord`: alleen opleider/OiO. A sluit af via het CWO V-diploma. Kwalificatie trainer = A + B + D (berekend). |
| Opleidingsmomenten | Activiteiten met soort `trainingsweekend` of `meiopleiding`, plus veld `vast`. Een TiO staat erop via `inzet` met functie `tio`; de coach is de begeleider. |
| Wie begeleidt wat | `coach_bevoegd` per traject: kader zoals fase 1; trainer: opleider/OiO alles, trainer (I4, ook examinator) A en D, HI B en C. In de meiopleiding geen A (`module_past`). |
| Rechten per traject | `mag_inzien(persoon, traject)`: zelf, opleider/OiO, of coach/begeleider in een open week of moment van díe functie; de HI op de locatie alleen bij het kadertraject. Een coach in het kadertraject ziet dus niet het trainerstraject van dezelfde persoon, en andersom. |
| CWO V-logboek | `cwo5_logboeken` (één per persoon, verantwoordelijk opleider, akkoord intern, verstuurd, diploma), `cwo5_aftekenaars` (lijst "mag aftekenen"), `cwo5_dagdelen` (max. 12), `cwo5_extern` (data, namen externe trainers, uitkomst, terugkoppeling). Geen pasnummer, geboortedatum of geboorteplaats. |
| Rechten CWO V | Zien: eigenaar, opleider/OiO, en wie op de lijst "mag aftekenen" staat (het hele logboek). Schrijven alleen via functies: `open_cwo5_logboek` (de deelnemer zelf, kiest de opleider), `zet_cwo5_opleider` en `zet_aftekenaar` (opleider), `bewaar_dagdeel` en `verwijder_dagdeel` (deelnemer of opleider, zolang niet afgetekend), `teken_dagdeel_af` (de trainer van dat dagdeel op de lijst, of een opleider), `cwo5_stap` (intern, verstuurd, diploma) en `registreer_extern` (opleider). |
| Diploma | `cwo5_stap(..., 'diploma')` registreert het diploma; is de deelnemer TiO, dan komt er een mijlpaal op module A. |
| Tijdlijn | `tijdlijn()` werkt nu ook voor het trainerstraject; `cwo5_tijdlijn(logboek)` voor het logboek. |
| Rooster | Functie `tio` in de CSV maakt automatisch een traject van een trainer aan. |
