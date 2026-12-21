# Datamodel en rechten (versie 2, 17 december 2026)

Akkoord van Tobias op 16 december 2026, na de feedbackronde van de opleiders. Migratie: `supabase/migrations/20261217090000_v2_ombouw.sql`. Versie 1 (met coachplanning en weken) staat in de Git-geschiedenis, tak `voor-feedbackronde`.

## Kern
- Alles hangt aan het **traject (deelname) plus een datum**, niet meer aan een week met een coach.
- **Rechten volgen uit iemands functies, opgeteld.** Er is geen rolwissel en geen koppeling tussen begeleider en kaderlid. Wie wie begeleidt, spreken de opleiders vooraf af; dat staat niet in de site.
- Je kunt **alles achteraf** vastleggen en **alles terugdraaien**. De geschiedenis blijft in `audit_log`.

## Tabellen

| Groep | Tabel | Inhoud |
|---|---|---|
| Mensen | `profielen`, `rollen` | Naam en actief; functies (kaderlid, hi, tio, trainer, opleider, oio, beheerder). Het e-mailadres staat alleen in het inlogsysteem. Krijgt iemand de functie kaderlid of TiO, dan staat het traject meteen klaar (trigger). |
| Inhoud | `trajecten`, `modules`, `clusters`, `indicatoren` | Traject van een kaderlid en van een trainer (DEF). Afsluiting per module: `coach` (A/B: HI of opleider), `go` (C/D: opleider), `akkoord` (trainerstraject: opleider), `stappen` (E). |
| Jaar | `activiteiten` | Zomerweken, voor- en naseizoen, trainingsweekenden, meiopleiding: naam, soort, start, eind, vast. Opleiders zetten ze vooraf klaar. |
| Voortgang | `deelnames`, `clusterstand`, `voortgang` | Wie welk traject volgt; stand per cluster met bevestiging (door, op, toelichting); elke wijziging of bevestiging als regel in `voortgang`. |
| Registraties | `registraties` | Gesprek of opmerking, optioneel label (begin, tussen, eind, overig), datum (aan te passen), activiteit (automatisch uit de datum), tekst, schrijver. |
| Afsluiten | `mijlpalen`, `go_aanvragen`, `b4_traject`, `b4_stappen` | Afgerond of go (intrekbaar), go-gesprek aanvragen, module E vrijgegeven door een opleider plus vier stappen. |
| CWO C | `cwo5_logboeken`, `cwo5_dagdelen`, `cwo5_extern` | CWO C-logboek (voorheen CWO V; de tabelnamen blijven `cwo5_`). Verantwoordelijk opleider optioneel; opmerking bij aftekenen. Geen pasnummer, geboortedatum of geboorteplaats. |
| Controle | `audit_log` | Automatisch: wie wijzigde wat, wanneer, oud en nieuw. |

Vervallen in v2: `inzet` (coachplanning en rooster), `hi_bevoegdheden`, `focus`, `logboek` en `opmerkingen` (opgegaan in `registraties`), `locaties`, `activiteiten.open_tot`, `cwo5_aftekenaars` (lijst "mag aftekenen"), aanmelden voor B4.

## Rechten per functie (opgeteld)

| Functie | Ziet | Mag |
|---|---|---|
| Kaderlid | Het eigen kadertraject en alles wat erover geschreven is. Niet de andere kaderleden. | Registreren, eigen clusterstand zetten (niet bevestigd), go-gesprek aanvragen |
| TiO | Het eigen trainerstraject en het eigen CWO C-logboek | Hetzelfde, plus dagdelen invoeren |
| HI | Alle kaderleden met de hele tijdlijn | Registreren, clusterstand zetten en bevestigen, A/B afronden en de eigen afronding intrekken. Geen go. Geen TiO's. |
| Trainer (I4) | Alle TiO's en alle CWO C-logboeken | Registreren en clusterstand zetten/bevestigen in het trainerstraject; logboek openen voor een zeiler; dagdelen die hij gaf invoeren (meteen afgetekend) en aftekenen; eigen aftekening terugdraaien |
| Opleider / OiO | Alles, plus het begeleidingsoverzicht | Alles hierboven, plus go en akkoord, module E vrijgeven, alles intrekken en terugdraaien, activiteiten beheren, functies kaderlid/hi/tio/trainer toekennen |
| Beheerder | Ook de audit-log | Functies opleider/oio/beheerder toekennen, trajectinhoud. Trajecten zie je alleen als je ook opleider bent. |

Namen: stafleden (HI, trainer, opleider, OiO) kent iedereen; deelnemers alleen wie hun traject of logboek mag zien.

## Clusterstand en bevestiging
- `zet_stand(deelname, clusters[], stand, toelichting, datum)`: de deelnemer zet de stand zelf (niet bevestigd). Een begeleider (HI bij het kadertraject, trainer bij het trainerstraject, opleider bij beide) zet hem; dan is hij meteen bevestigd, ook als de deelnemer nog niets invulde.
- `bevestig_stand(deelname, clusters[], toelichting)`: een begeleider bevestigt wat de deelnemer zette. Meerdere clusters tegelijk, met één opmerking.
- **Opmerking verplicht** als een begeleider "beheerst" zet of bevestigt, en bij terugzetten vanaf "beheerst". Bij "mee bezig" en "nog niet" is ze vrij.
- Wijzigt de deelnemer een bevestigde stand, dan is die weer niet bevestigd. De tijdlijn toont "niet bevestigd".

## Eén bron voor de modulestatus
`module_status(deelname?)` geeft per module: status (afgerond, bezig, niet gestart, niet vrijgegeven), beheerst/bezig/totaal, percentage (afgerond = altijd 100), mijlpaal, aantal niet bevestigd en de **acties** die de ingelogde gebruiker nu heeft (afronden, go_geven, akkoord, intrekken, go_aanvragen, go_gevraagd, vrijgeven, vrijgave_intrekken, stap_aftekenen, stap_terug, b4_afronden, bevestigen). Mijlpalen, trajectoverzicht, voortgangsbalk en knoppen lezen alleen deze functie. Een test controleert dat status, percentage en knoppen overal overeenkomen. Zonder deelname: alle trajecten die je mag zien (voor het overzicht).

## Activiteitenlabel
`activiteit_bij(datum)`: de activiteit op die datum als er precies één is. Een trigger vult het label bij registraties en voortgang; bij overlap kiest de schrijver (de app vraagt welke). Een gekozen activiteit moet de datum bevatten. "Later toegevoegd" = ingevoerd na de einddatum van de activiteit.

## Overige functies
| Functie | Wat |
|---|---|
| `tijdlijn(deelname, soort?, activiteit?, van?, tot?)` | Registraties, voortgang, mijlpalen en intrekkingen, go-aanvragen en module E, chronologisch op datum, met naam en functie van de schrijver, activiteitenlabel, "later toegevoegd" en "niet bevestigd". Filter `soort`: gesprek, opmerking, registratie (beide), voortgang, mijlpaal. |
| `deelname_info(deelname?)` | "Laatst begeleid door" (naam, functie, datum), laatste activiteit, aantal niet bevestigd, open go-aanvragen. |
| `begeleidingsoverzicht(van?, tot?, auteur?, persoon?, traject?, activiteit?)` | Alleen opleiders: alles wat begeleiders vastlegden, van iedereen (registraties, voortgang, afrondingen, afgetekende dagdelen). Maximaal 500 regels. |
| `sluit_module_af`, `trek_mijlpaal_in` | Afronden, go, akkoord; intrekken door een opleider of door wie de afronding gaf. |
| `geef_b4_vrij`, `trek_b4_vrijgave_in`, `teken_b4_stap`, `trek_b4_stap_in`, `rond_b4_af` | Module E. |
| `open_cwo5_logboek(profiel?, opleider?)`, `zet_cwo5_opleider`, `bewaar_dagdeel`, `verwijder_dagdeel`, `teken_dagdeel_af(dagdeel, opmerking?)`, `trek_aftekening_in`, `cwo5_stap`, `registreer_extern`, `cwo5_tijdlijn` | CWO C-logboek. |

## Testen
`supabase test db` draait de tests in `supabase/tests/` (`rechten_v2`, `cwo_c`, `hi_traject`, `feedback_ronde_3`: 185 tests). Dat gebeurt ook automatisch in GitHub bij elke wijziging (workflow "Controle").

## Feedbackronde 2 (17 december 2026)
Migratie `20261217100000_feedback_ronde_2.sql`.
- De go op C en D hoort bij het **afronden** (PvB). Een kaderlid vraagt een go-gesprek pas aan als **alle clusters van de module op "beheerst" staan en bevestigd zijn** (trigger `check_go_aanvraag`, actie `go_aanvragen` in `module_status`). Een opleider kan de go ook direct geven. Tijdlijn: "Module C afgerond met go voor PvB 4.4."
- CWO C: de verantwoordelijk opleider hoeft pas bij het akkoord op de 36 uur intern (de stap vóór de go op de externe uren): `cwo5_stap(logboek, 'intern', opleider)`. Bij het openen kies je geen opleider meer.
- Eén CWO C-traject tegelijk per persoon (geen wijziging). Voor een trainer heet het "CWO C-traject openen voor een nieuwe sectie".
- In het overzicht: teller en filter "dagdelen af te tekenen" en per persoon "n dagdeel wacht op jou".
- Weghalen (registratie, dagdeel) vraagt om bevestiging: "Weet je zeker dat je dit wilt verwijderen? Let op: deze actie kan niet ongedaan worden gemaakt."

## HI-traject (17 december 2026)
Migraties `20261217110000_hi_keuzelijsten.sql`, `20261217110100_inhoud_traject_hi.sql`, `20261217110200_hi_traject.sql`, tests in `supabase/tests/hi_traject.test.sql`. Besluiten Tobias 16 december 2026; bron: *Traject van een hoofdinstructeur* (oktober 2026).
- Ontwikkelinstrument: niets getoetst. Modules A–D met clusters en indicatoren als houvast, afsluiting `geen`: geen stand per cluster, geen mijlpalen, `module_status` slaat het traject over.
- Iedereen met de functie HI krijgt het traject (trigger, ook bestaande HI's).
- **Zelfscan** (`hi_scans`, `hi_scan_modules`): per module *nieuw voor mij / in ontwikkeling / gaat goed / kan anderen helpen*, hooguit twee focusmodules en een eerste stap. Elke scan op datum; de nieuwste is de huidige stand, de oudere laten de groei zien. Alleen de HI zelf (`bewaar_zelfscan`, `verwijder_zelfscan`).
- **Vastleggen**: `registraties` met soort `let_op` ("Waar let ik op?") en `reflectie`, alleen door de HI zelf; anderen plaatsen een opmerking, eventueel als reactie (`reactie_op`).
- **Zien**: de HI zelf, alle andere HI's en opleiders zien alles. Kaderleden, trainers en TiO's zien niets. Feedback van het kader op de HI komt niet in de site.
- App: pagina **HI's** (wie kan anderen helpen per module, zelfscan per HI) en het HI-traject (`#/hi/<deelname>`) met groeilijn per module.

## Feedbackronde 3 (18 december 2026)
Migratie `20261218090000_feedback_ronde_3.sql`, tests in `supabase/tests/feedback_ronde_3.test.sql`. Besluiten Tobias na de testsessie met de opleiders.
- **Go → PvB → uitslag.** De go rondt een module niet meer af. Na de go is de status `pvb_open` ("Go PvB 4.4 open", balk 100%). Een opleider of OiO zet de uitslag met `geef_pvb_uitslag(mijlpaal, 'geslaagd' | 'gezakt', toelichting)`:
  - geslaagd: status `afgerond`;
  - gezakt: reden verplicht; de go-mijlpaal wordt gesloten (`ingetrokken_op` gevuld, `uitslag = 'gezakt'`), de module is weer "bezig" en er kan opnieuw een go-gesprek worden aangevraagd. Op de tijdlijn staat "PvB 4.4 niet gehaald: <reden>", niet "ingetrokken".
  - `trek_uitslag_in` draait "geslaagd" terug (vergissing); de PvB staat dan weer open.
  - Acties in `module_status`: `uitslag`, `uitslag_terug`; `intrekken` alleen zolang er geen uitslag is.
- Geldt voor kader C (PvB 4.4), kader D (Kampmanagement 4; tot 19 december 2026 "PvB KS4", daarvoor "Kampstaf 4"), trainer B (PvB 4.1), trainer D (PvB 4.8) en module E (PvB 4.7). Trainer B en D sluiten nu af met `go` (met go-aanvraag door de TiO); trainer A en C houden `akkoord`. Module E: `rond_b4_af` geeft na de vier stappen de go.
- **Afronden in één keer.** `sluit_module_af` (afronden, go, akkoord) terwijl niet alle clusters beheerst en bevestigd zijn: toelichting verplicht, alle clusters gaan op "beheerst" (bevestigd), met een regel in `voortgang`. Bij intrekken blijven ze staan.
- **Begeleidingsoverzicht** (in de app: Terugblik): nieuwe parameter `p_soort` (registratie, voortgang, mijlpaal, dagdeel) en kolommen `categorie` en `logboek_id`. Erbij: go-aanvragen (door de deelnemer zelf) en PvB-uitslagen.

## Accounts (18 december 2026)
Migratie `20261219090000_accounts.sql`, tests in `supabase/tests/accounts.test.sql`, Edge Function `supabase/functions/uitnodigen`. Instellen: `docs/accounts-instellen.md`.
- Alleen op uitnodiging (zelf aanmelden staat uit). De Edge Function `uitnodigen` maakt het account aan en stuurt de uitnodiging (knop naar de site), of wijzigt een e-mailadres. Ze controleert met `mag_accounts_beheren()` (opleider, OiO of beheerder) en zoekt met `account_bij_email()` of het adres al bestaat. Functies zet de app daarna via de tabel `rollen` (opleider: kaderlid, HI, TiO, trainer; beheerder: alles).
- Inloggen met een e-mailcode van 6 cijfers (`signInWithOtp` zonder nieuwe accounts, `verifyOtp`). Code kwijt: opnieuw aanvragen.
- `profielen.actief` is een **label**, geen blokkade: inactieven kunnen inloggen en hun traject zien, maar staan niet in Deelnemers en de keuzelijsten. Alleen `zet_actief()` door een opleider of beheerder, nooit automatisch.
- `mensen()`: lijst voor Beheer → Mensen (naam, e-mail, functies, actief, laatst ingelogd, uitgenodigd door). `zet_naam()`.

## Feedbackronde 4 (21 december 2026)
Migratie `20261221090000_feedback_ronde_4.sql`, tests in `supabase/tests/feedback_ronde_4.test.sql` (en aangepaste tests in `rechten_v2` en `feedback_ronde_3`). Plan: `claude/feedbackronde-4-plan.md` in het Claude-project Kadersite. Besluiten Tobias na een kritische review van de site.
- **Go aanvragen vervalt.** Geen insert-recht meer op `go_aanvragen` (oude aanvragen blijven zichtbaar als historie). In de plaats: status **`klaar`** in `module_status` zodra alle clusters beheerst én bevestigd zijn (module E: na de vier stappen). Trainer A krijgt geen "klaar" (die sluit af via het CWO C-logboek). De acties `go_aanvragen` en `go_gevraagd` bestaan niet meer.
- **Stand vast na afronding of go.** `zet_stand` en `bevestig_stand` weigeren clusters van een module met een geldige mijlpaal (`stand_ligt_vast`). Eerst intrekken; bij "gezakt" gaat de stand weer open.
- **Correctie en ongedaan maken.** `voortgang.vorige` bewaart de clusterstand (incl. bevestiging) van vóór de wijziging. Wijzigt dezelfde persoon binnen 10 minuten hetzelfde cluster opnieuw, dan wordt de vorige regel aangepast in plaats van een nieuwe toegevoegd; komt de stand terug op de oude, dan verdwijnt de regel en staat ook de bevestiging er weer. `zet_stand_terug(deelname, clusters[])` maakt je eigen laatste wijziging binnen 10 minuten ongedaan. `voortgang` heeft nu een audit-trigger voor wijzigen en weghalen.
- **Datum bij mijlpalen.** `sluit_module_af`, `geef_pvb_uitslag`, `rond_b4_af`, `geef_b4_vrij`, `teken_b4_stap`, `cwo5_stap` en `registreer_extern` hebben een parameter `p_datum` (standaard vandaag; niet in de toekomst). Hulpfunctie `tijdstip(datum)`: vandaag = nu, eerder = 12:00 die dag. Het activiteitenlabel volgt die datum. Een uitslag kan niet vóór de go liggen.
- **Terugdraaien.** `trek_uitslag_in` draait nu ook "gezakt" terug (alleen de laatste, en alleen zolang er geen nieuwe go is); `module_status` geeft `gezakt_id`, `gezakt_op` en de actie `gezakt_terug`. `cwo5_stap_terug(logboek)` draait de laatste stap van het CWO C-logboek terug: diploma (ook de afronding van trainer A vervalt) → verstuurd → externe training → akkoord intern. `trek_mijlpaal_in(mijlpaal, toelichting)` met een optionele reden (`mijlpalen.ingetrokken_toelichting`, ook op de tijdlijn).
- **Beheer.** `bewaar_persoon(profiel, naam, functies[], actief)` slaat alles in één keer op (alles of niets) en controleert welke functies iemand mag geven of weghalen. Trigger `bewaak_rollen`: je eigen functie opleider, OiO of beheerder haal je niet weg, en er blijft minimaal één beheerder (alleen bij acties van een gebruiker).
- **Activiteiten.** Opleiders én beheerders voegen toe en wijzigen; alleen een beheerder haalt weg. Registraties en voortgang verwijzen met `on delete set null`. Verschuiven de data van een activiteit, dan krijgen registraties en voortgang het label dat bij hun datum hoort (trigger `volg_activiteit`). `activiteit_gebruik(activiteit, start, eind)` telt vooraf hoeveel er een ander label krijgen.
- **HI-traject.** Een registratie met reacties van anderen kan niet worden weggehaald (trigger `bewaak_reacties`, beheerder uitgezonderd); bewerken kan wel. `bewaar_zelfscan(..., p_scan)` past de laatste zelfscan aan; eerdere scans blijven zoals ze zijn.
