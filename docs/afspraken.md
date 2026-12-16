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
