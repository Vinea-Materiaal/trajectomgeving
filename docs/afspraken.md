# Afspraken en ontwerpkeuzes

Stand: 16 december 2026. Gebaseerd op de klikbare demo v0.9 en de besluiten in de kennisbank van Tobias (`04 Selectiebeleid en trajecten.md`).

## Techniek
- Supabase (Postgres) in de EU-regio Frankfurt, met Row Level Security als beveiligingslaag. Gevoelige schrijfacties (afvinken, go, afronden) lopen via databasefuncties die rol en periode controleren.
- Frontend: React + Vite + TypeScript, statisch op GitHub Pages.
- Inloggen met een link per e-mail, alleen op uitnodiging. Voor productie komt er een externe maildienst (Resend of Brevo) als SMTP; geen eigen mailserver.
- Twee Supabase-projecten: test en live.
- Gebruikers kunnen alles corrigeren wat ze zelf hebben ingevuld. De geschiedenis blijft bewaard in een audit-log; de app toont het label "bewerkt". Alleen beheerders kunnen verwijderen.

## Volgorde van bouwen
1. Kadertraject (test in de meivakantie 2027).
2. Trainerstraject en CWO V-logboek (test in de meiopleiding).
3. HI-traject (voor de HI-dag).

## Principes uit de trajecten
- Geen afvinklijst: voortgang per cluster, indicatoren zijn houvast.
- Het kaderlid is eigenaar van het eigen traject (zelfbeoordeling, coach bevestigt).
- Eén coach per activiteit, vooraf vastgesteld door de opleiders (coachplanning voor het hele jaar).
- Bevoegdheden van HI's per seizoen: standaard A en B, per HI uit te breiden. Afronding en go blijven bij de opleiders.
- CWO V is een los traject. Beoordelaar 4 werkt met een start-go en daarna vier stappen.
- Het kaderlid ziet alles wat over hem of haar wordt geschreven.

## Rechten op nieuwe tabellen
Online Supabase-projecten geven nieuwe tabellen niet automatisch rechten aan ingelogde gebruikers (lokaal en in GitHub wel). Geef bij elke nieuwe tabel in de migratie dus expliciet `grant` aan `authenticated` (en niets aan `anon`). RLS bepaalt daarna welke rijen iemand ziet. Zie `20261216140000_tabelrechten_api.sql`.

## Bouw van de site (besluiten 16 december 2026)
- Volgorde fase 1 (kadertraject): 1 basis en uiterlijk, 2 trajectscherm, 3 weekscherm in stappen, 4 B4-stappenplan, 5 overzichten met tellers, 6 coachplanning en rooster inladen, 7 testdata en eindcontrole. Daarna fase 2 (trainer, TiO, CWO V) en fase 3 (HI-traject), elk eerst met een voorstel voor datamodel en rechten.
- Opmaak: de CSS van demo v0.9 is één op één overgenomen in `app/src/index.css`.
- Geen "Bekijk als": je ziet wat bij de rollen in je account hoort. Met meer rollen wissel je bovenin.
- Adressen met `#/` (bijv. `#/traject/<id>`), zodat de terugknop werkt op GitHub Pages.
- Een week begint via het rooster (de inzet). Er is geen knop "Week starten"; het startgesprek is het kiezen van de focus.
- De tijdlijn is afgeleid (opmerkingen, mijlpalen, go-aanvragen, B4, afgesloten weken), geen eigen tabel. Gebouwd als databasefunctie `tijdlijn()`, zodat de rechten op één plek worden gecontroleerd.
- Zeilcoach of schipper staat per week in het rooster (`inzet.kaderfunctie`), besluit Tobias 16 december 2026.
- Een opleider of OiO als coach begeleidt A tot en met D, een HI A en B plus de bevoegdheden van dat seizoen.
- Er is geen rol leercoach. Als coach kies je een HI, opleider of OiO.
- De tellers voor de opleider tellen in fase 1 alleen kaderleden; het deel voor TiO, HI en CWO V komt na fase 1.
- Geen schermafbeeldingen naast de demo: Tobias controleert na elke stap zelf op de testsite.

## Fase 2 (besluiten 16 december 2026)
- Een OiO heeft dezelfde rechten als een opleider. Er komt geen apart OiO-testaccount.
- De examinatorrol (begeleider bij module D van het trainerstraject) vervult een trainer (I4) of een opleider. Een I4 of I5 is altijd ook examinator, dus er komt geen aparte rol examinator.
- De CWO V-trainee opent het logboek zelf en kiest de verantwoordelijk opleider. De opleider houdt de lijst "mag aftekenen" bij. Een trainer op die lijst ziet het hele logboek en tekent de dagdelen af waar hij of zij bij staat. De opleider ziet alles.
- Een dagdeel dat nog niet is afgetekend, mag de deelnemer of opleider wijzigen en weghalen (uitzondering op "alleen beheerders verwijderen"; de audit-log bewaart het).
- Van externe trainers slaan we alleen de naam op. Het verslag uploaden we niet.
- Kwalificatie trainer behaald: de site toont het, de beheerder zet de rol om naar trainer.
- Er is een scherm Activiteiten in de coachplanning: opleiders maken weken, weekenden en de meiopleiding aan en wijzigen ze. Weghalen doet alleen een beheerder.
