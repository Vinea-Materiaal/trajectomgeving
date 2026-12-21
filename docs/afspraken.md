# Afspraken en ontwerpkeuzes

Stand: 21 december 2026 (datamodel v2, feedbackronde 3 na de testsessie, feedbackronde 4 na de kritische review). Gebaseerd op de klikbare demo v0.9 en de besluiten in de kennisbank van Tobias (`04 Selectiebeleid en trajecten.md`).

## Techniek
- Supabase (Postgres) in de EU-regio Frankfurt, met Row Level Security als beveiligingslaag. Gevoelige schrijfacties (afvinken, go, afronden) lopen via databasefuncties die rol en periode controleren.
- Frontend: React + Vite + TypeScript, statisch op GitHub Pages.
- Inloggen met een code van 6 cijfers per e-mail (geen wachtwoord), alleen op uitnodiging. Een opleider nodigt uit met naam, e-mailadres en functies. In de testomgeving kan het voorlopig met een wachtwoord. Voor productie komt er een externe maildienst (Resend of Brevo) als SMTP; geen eigen mailserver.
- Twee Supabase-projecten: test en live.
- Gebruikers kunnen alles corrigeren wat ze zelf hebben ingevuld, en hun eigen registraties weghalen. De geschiedenis blijft bewaard in een audit-log; de app toont het label "bewerkt". Accounts worden nooit automatisch verwijderd.

## Volgorde van bouwen
1. Kadertraject (test in de meivakantie 2027).
2. Trainerstraject en CWO V-logboek (test in de meiopleiding).
3. Feedbackronde opleiders verwerken (datamodel v2, 17 december 2026).
4. HI-traject (voor de HI-dag), pas na de feedbackronde.

## Principes uit de trajecten (v2, besluiten Tobias 16 december 2026)
- Eenvoud, flexibiliteit, gecombineerde rechten, overzicht op de tijdlijn, betrouwbaarheid.
- Geen afvinklijst: voortgang per cluster ("onderdeel" = cluster), indicatoren zijn houvast.
- Het kaderlid is eigenaar: zet zelf de stand (niet bevestigd), een HI of opleider bevestigt. Bij "beheerst" schrijft de begeleider kort waarom.
- **Geen coachplanning, geen rooster, geen bevoegdheden, geen vaste weekcyclus.** Wie wie begeleidt, bespreken de opleiders vooraf in de praktijk. Op de site staat "laatst begeleid door", zodat je weet wie je kunt bellen.
- Rechten zijn de optelsom van iemands functies; geen rolwissel. Een HI ziet alle kaderleden, een trainer alle TiO's en CWO C-zeilers.
- Alles kan achteraf (datum aan te passen) en alles is terug te draaien.
- Activiteiten zet de opleider vooraf klaar; het label volgt uit de datum.
- CWO V heet vanaf nu CWO C. De zeiler kiest de trainer die het dagdeel gaf; die tekent af. Een dagdeel dat een trainer zelf invoert, is meteen afgetekend.
- Module E: alleen na vrijgave door een opleider, daarna vier stappen.
- Het kaderlid ziet alles wat over hem of haar wordt geschreven.

## Rechten op nieuwe tabellen
Online Supabase-projecten geven nieuwe tabellen niet automatisch rechten aan ingelogde gebruikers (lokaal en in GitHub wel). Geef bij elke nieuwe tabel in de migratie dus expliciet `grant` aan `authenticated` (en niets aan `anon`). RLS bepaalt daarna welke rijen iemand ziet. Zie `20261216140000_tabelrechten_api.sql`.

## Bouw van de site (besluiten 16 december 2026)
_Geschiedenis van fase 1 en 2. Waar dit botst met "Datamodel v2" onderaan, geldt v2._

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
_Geschiedenis. Waar dit botst met "Datamodel v2" onderaan, geldt v2._

- Een OiO heeft dezelfde rechten als een opleider. Er komt geen apart OiO-testaccount.
- De examinatorrol (begeleider bij module D van het trainerstraject) vervult een trainer (I4) of een opleider. Een I4 of I5 is altijd ook examinator, dus er komt geen aparte rol examinator.
- De CWO V-trainee opent het logboek zelf en kiest de verantwoordelijk opleider. De opleider houdt de lijst "mag aftekenen" bij. Een trainer op die lijst ziet het hele logboek en tekent de dagdelen af waar hij of zij bij staat. De opleider ziet alles.
- Een dagdeel dat nog niet is afgetekend, mag de deelnemer of opleider wijzigen en weghalen (uitzondering op "alleen beheerders verwijderen"; de audit-log bewaart het).
- Van externe trainers slaan we alleen de naam op. Het verslag uploaden we niet.
- Kwalificatie trainer behaald: de site toont het, de beheerder zet de rol om naar trainer.
- Er is een scherm Activiteiten in de coachplanning: opleiders maken weken, weekenden en de meiopleiding aan en wijzigen ze. Weghalen doet alleen een beheerder.

## Datamodel v2 (17 december 2026)
- Zie `docs/datamodel.md`. Eén aanvullende migratie, geen reset, zodat de testaccounts blijven.
- Vervallen schermen: Coachplanning, Rooster, Week, Opleidingsmomenten. Nieuw: één Overzicht voor iedereen met een begeleidersfunctie (filters en zoeken op naam), Begeleiding (alleen opleiders) en Activiteiten als eigen pagina.
- Het trajectscherm is hetzelfde voor het kadertraject en het trainerstraject: tabbladen Traject en Tijdlijn (bij een TiO ook CWO C-logboek), zijkolom Vastleggen en Mijlpalen/Kwalificatie.
- Knoppen bij een module komen uit `module_status`, niet uit de app zelf.
- De tabelnamen van het CWO C-logboek blijven `cwo5_…`; alleen de teksten in de site zijn aangepast.

## Feedbackronde 3 (18 december 2026, na de testsessie met de opleiders)
- Zie `docs/datamodel.md` voor de database (go → PvB → uitslag, afronden in één keer, Terugblik).
- **Menu naar wat je komt doen:** `Mijn traject | Deelnemers | Terugblik | ⚙ Beheer`. Je ziet alleen wat bij je functies hoort.
  - **Mijn traject:** altijd de knoppenrij `Kadertraject | Trainerstraject | CWO C` (+ `HI-traject` voor HI's), met een percentage per traject. Volg je een traject niet, dan alleen de melding "Je volgt nog geen …" (bij CWO C met de knop om een logboek te openen). De laatste keuze wordt onthouden. Adres `#/mijn/<traject>`.
  - **Deelnemers:** vervangt Overzicht, het CWO C-overzicht en de pagina HI's. Knoppenrij per groep (`Kaderleden | TiO's | CWO C | HI's`), alleen de groepen waar je rechten op hebt. De aantallen staan in de filterknoppen per groep (Wacht op bevestiging, Go-gesprek gevraagd, PvB open; bij CWO C Af te tekenen). De tegels bovenaan en het filter "Nu actief" zijn weggehaald (besluit Tobias 18 december 2026).
  - Bij iemand anders staat bovenaan dezelfde knoppenrij met alleen de trajecten die jij mag zien.
  - **Terugblik** = het oude Begeleiding, met filter op soort. De telling en de knoppen per begeleider zijn op verzoek van Tobias weggehaald (18 december 2026).
  - **Beheer:** Activiteiten (later accounts en functies).
- Het CWO C-logboek is geen tabblad meer in het trainerstraject, maar een eigen traject in de knoppenrij.
- **Wat kan ik?** Rechtsboven je naam en functies met een ⓘ; het venster gaat de eerste keer vanzelf open. Het rechtenbalkje onder de kop is vervallen. Kun je iets niet, dan staat bij de knop kort waarom.
- Oude adressen (`#/begeleiding`, `#/activiteiten`, `#/his`, `#/?filter=…`) sturen door.

## Accounts (18 december 2026)
- Uitnodiging per mail met een knop naar de site; daarna inloggen met een code van 6 cijfers. Code kwijt of uitgelogd: op de site opnieuw aanvragen. Je blijft ingelogd tot je uitlogt.
- Beheer → Mensen: iemand uitnodigen of een lijst plakken (naam; e-mail; functies), naam, e-mail en functies wijzigen, inlogcode sturen. Een uitnodiging verloopt niet: het account wordt meteen bevestigd en de knop in de mail is een link naar de site. Alleen de inlogcode zelf is een uur geldig (19 december 2026).
- Inactief = niet meer actief bij Vinea; geen blokkade, nooit automatisch, alles blijft bewaard. Hulpfilters: "nog nooit ingelogd" en "langer dan een jaar niet ingelogd" (jaarlijks nakijken, bijv. in het najaar).
- In de testomgeving blijft inloggen met een wachtwoord mogelijk; live alleen met een code.

## Privacy (18 december 2026, besluiten Tobias)
- Privacytekst in lagen op `#/privacy` (ook zonder in te loggen): eerst kort, daaronder de volledige tekst. Link op het inlogscherm, onderaan elke pagina en in de uitnodigingsmail. Tekst in `app/src/Privacy.tsx` (versie bovenaan).
- Bewaren zolang iemand actief is en tot **2 jaar nadat iemand op inactief is gezet**; daarna verwijderen of anonimiseren bij de jaarlijkse controle in het najaar.
- Geen apart contactadres: vragen via de opleiders.
- **Concept**: nog laten nakijken door kantoor van Vinea (wie is verantwoordelijk, grondslag).
- Nog te bouwen: in Beheer → Mensen een filter "langer dan 2 jaar inactief" en een manier om iemand te verwijderen of te anonimiseren.

## Trajectkaart en uitleg (19 december 2026)
- **Trajectkaart** bovenaan het tabblad Traject (kader- en trainerstraject), naar figuur 2 van het *Traject van een kaderlid* en figuur 1 van het *Traject van een trainer*: modules → kwalificatie → verbreding. Standaard ingeklapt; met de + klap je hem uit (onthouden per browser). Klik op een module opent die module. Op de telefoon verticaal.
- De kaart is alleen de figuur, zonder voortgang bij modules, kwalificaties of verbreding (besluit Tobias, 19 december 2026). De voortgang staat bij de modules zelf.
- Het HI-kader omvat Leercoach 4 en Kampmanagement 4; Beoordelaar 4 staat erbuiten, met een pijl vanuit Leercoach 4. Module E is dezelfde route voor Beoordelaar 4 en KS Beoordelaar 4.
- Trainerstraject: A + B + D → kwalificatie trainer; module C (Geven van opleidingen) staat los, zonder kwalificatie.
- Welke modules bij welke kwalificatie horen, staat in `app/src/lib/kwalificaties.ts`, niet in de database. Het HI-traject heeft geen kaart.
- **Uitlegpagina** `#/uitleg/<kader|trainer|hi>`, via "ⓘ Over dit traject" naast de titel van de kaart (bij het HI-traject in de regel onder de titel): korte uitleg, kaart zonder stand, de modules met begeleider en kwalificatie, en "Zo werk je ermee". Teksten vastgesteld door Tobias (19 december 2026). De DEF-pdf's blijven het naslagwerk en krijgen bij livegang alleen een kort kader met de link naar de site.
- Kader module D heet voortaan **Kampmanagement 4** (was "PvB KS4"), migratie `20261219120000_kampmanagement_4.sql`.

## Domein (19 december 2026)
- Domein: **vineastaf.nl** (TransIP). Testsite: **https://traject-test.vineastaf.nl/** (CNAME `traject-test` → `vinea-materiaal.github.io.`, ingesteld bij GitHub → Settings → Pages → Custom domain). `traject.vineastaf.nl` blijft vrij voor de livesite.
- De site draait vanaf de wortel (`base: '/'` in `vite.config.ts`). Het oude adres staat tijdelijk nog als redirect in Supabase.
- Mail via Brevo met afzender `noreply@vineastaf.nl` ("Vinea Trajectomgeving"); het domein is in Brevo geverifieerd (DKIM, brevo-code, DMARC `p=none`).

## Feedbackronde 4 (21 december 2026, besluiten Tobias)
Plan: `claude/feedbackronde-4-plan.md` (Claude-project Kadersite). Uitgangspunt: de site legt de stand, de historie en de overdracht vast; de communicatie gebeurt op locatie. Daarom geen go-aanvraag, geen meldingen en geen seintjes.
- **Go aanvragen vervalt.** Een module met alle clusters beheerst en bevestigd staat op "klaar voor de go" (of "klaar om af te ronden" / "klaar voor akkoord"). In Deelnemers het filter "Klaar voor go / afronding".
- **Per module geen percentage meer** (K1): "2 beheerst · 1 mee bezig · van 4", met een legenda. Een afgeronde module toont de datum. Het percentage staat alleen nog in de trajectknoppen. In Mijlpalen per module de naam en één status uit een vaste rij: nog niet gestart · mee bezig · klaar · go: PvB open · afgerond.
- **Bevestigingen beschermen** (K4): wijzigt iemand een stand die een ander bevestigde, dan eerst een waarschuwing dat de bevestiging vervalt. Na afronding of go liggen de clusters vast (de knoppen zijn weg).
- **Tijdlijn** (K2): een correctie binnen 10 minuten overschrijft de vorige regel. Kopjes per activiteit; filters met "Van" en "Tot en met".
- **Ongedaan maken** in de melding (10 seconden) na stand zetten, bevestigen, een dagdeel aftekenen en een B4-stap. Foutmeldingen blijven staan tot je ze wegklikt; andere meldingen 4 seconden.
- **Vensters** met getypte tekst sluiten niet bij een klik ernaast; bij Escape of Annuleren eerst de vraag of de tekst weg mag. Eén soort bevestigingsvenster (geen standaardvenster van de browser meer). Vastleggen bewaart een concept in de browser, per traject.
- **Datum bij elke mijlpaal** (go, afronden, akkoord, uitslag, B4, CWO C): standaard vandaag, aan te passen.
- **Terugdraaien:** ook "gezakt" en de stappen van het CWO C-logboek (laatste stap eerst). Intrekken met een optionele reden.
- **Beheer:** e-mailadres wijzigen apart, twee keer typen en een waarschuwing (inlogadres). Functies weghalen met een waarschuwing over het gevolg; je eigen functie opleider/OiO/beheerder niet. Opslaan in één keer. Een lijst uitnodigen markeert dubbele adressen. Activiteiten: ook voor de beheerder, weghalen alleen door de beheerder, waarschuwing als labels veranderen.
- **HI-traject** (K3): eigen berichten bewerken; een bericht met reacties van anderen kun je niet weghalen. De laatste zelfscan aanpassen.
- **Stap 4 (uiterlijk en telefoon):** vaste knop "+ Vastleggen" op de telefoon en tablet; kop op de telefoon op één regel (uitloggen via je naam); standknoppen met een rand (de gekozen is gevuld); blok "Nu" bovenaan je eigen traject (klaar voor de go, PvB open, wacht op bevestiging, laatst begeleid); minder grijze uitleg in de schermen (staat op de uitlegpagina, K5); eigen kleur voor "Go PvB open" en een kleurenlegenda op de uitlegpagina; Deelnemers met kortere tekst en labels die niet meer buiten de kaart lopen; Terugblik exporteren als CSV (Excel), "Voor wie" alleen mensen met een traject.
- **To-do (later):** "meer laden" in de Terugblik. De database geeft nu hooguit 500 regels; daarvoor is een kleine wijziging in `begeleidingsoverzicht` nodig.
