import type { Module } from './lib/data'
import { ga, type MijnTraject } from './lib/route'
import Trajectkaart from './Kaart'
import { Tag } from './onderdelen'

// Uitlegpagina per traject ("Over dit traject"): wat het traject is, de kaart zonder stand, de modules
// en hoe je er op de site mee werkt. De beleidstekst staat in de DEF-documenten (het naslagwerk);
// hier alleen wat je nodig hebt om ermee te werken. Teksten vastgesteld door Tobias op 19 december 2026.

type Traject = Exclude<MijnTraject, 'cwo'>

const TITEL: Record<Traject, string> = { kader: 'Traject van een kaderlid', trainer: 'Traject van een trainer', hi: 'Traject van een hoofdinstructeur' }

// Begeleider en kwalificatie per module, uit de overzichtstabellen van de DEF-documenten
const KADER: Record<string, [string, string]> = {
  A: ['Hoofdinstructeur', 'Leercoach 4'],
  B: ['Hoofdinstructeur', 'KS Leercoach 4'],
  C: ['Leercoach of hoofdinstructeur', 'Leercoach 4 en KS Leercoach 4 · go van een opleider, dan PvB 4.4'],
  D: ['Leercoach of hoofdinstructeur', 'Kampmanagement 4 · go van een opleider, dan de PvB'],
  E: ['Opleider (in opleiding)', 'Beoordelaar 4 (na L4) of KS Beoordelaar 4 (na KS L4) · PvB 4.7'],
}
const TRAINER: Record<string, [string, string]> = {
  A: ['I4- of I5-trainer', 'Onderdeel van trainer · CWO C-diploma'],
  B: ['Hoofdinstructeur of opleider', 'Onderdeel van trainer · PvB 4.1'],
  C: ['Hoofdinstructeur of opleider', 'Geen onderdeel van de kwalificatie'],
  D: ['Examinator of opleider', 'Onderdeel van trainer · PvB 4.8'],
}

export function UitlegPagina({ traject, kModules, tModules, hModules }: { traject: Traject; kModules: Module[]; tModules: Module[]; hModules: Module[] }) {
  const modules = traject === 'kader' ? kModules : traject === 'trainer' ? tModules : hModules
  const tabel = traject === 'kader' ? KADER : traject === 'trainer' ? TRAINER : null
  return (
    <div className="uitleg">
      <button className="link small" onClick={() => (window.history.length > 1 ? window.history.back() : ga('/mijn/' + traject))}>← Terug</button>
      <div className="muted small">Over dit traject</div>
      <h1>{TITEL[traject]}</h1>

      {traject === 'kader' && <KaderIntro />}
      {traject === 'trainer' && <TrainerIntro />}
      {traject === 'hi' && <HiIntro />}

      {traject !== 'hi' && (
        <>
          <h2>{traject === 'kader' ? 'Van modules naar kwalificaties' : 'Van modules naar de kwalificatie trainer'}</h2>
          <Trajectkaart traject={traject} modules={modules} />
        </>
      )}

      <h2>De modules</h2>
      <table className="utabel">
        <thead>
          <tr><th>Module</th>{tabel ? <><th>Begeleider</th><th>Onderdeel van</th></> : <th>Eindbeeld</th>}</tr>
        </thead>
        <tbody>
          {modules.map((m) => (
            <tr key={m.id}>
              <td style={{ minWidth: 200 }}>
                <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><Tag code={m.code} klein /><span><b>{m.naam}</b>{tabel && m.doel ? <><br /><span className="muted small">{m.doel}</span></> : null}</span></span>
              </td>
              {tabel ? <><td>{tabel[m.code]?.[0]}</td><td>{tabel[m.code]?.[1]}</td></> : <td>{m.doel}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {traject !== 'hi' && (
        <>
          <h2>Wat betekenen de kleuren?</h2>
          <p className="muted small" style={{ margin: 0 }}>Per cluster: <span className="st none">nog niet</span> <span className="st busy">mee bezig</span> <span className="st done">beheerst</span>. Per module één status:</p>
          <div className="statuslegenda">
            <span className="pill p-off">nog niet gestart</span>
            <span className="pill p-busy">mee bezig</span>
            <span className="pill p-go">klaar voor de go / om af te ronden</span>
            <span className="pill p-pvb">Go PvB open</span>
            <span className="pill p-done">afgerond</span>
          </div>
        </>
      )}

      <h2>Zo werk je ermee</h2>
      {traject === 'kader' && <KaderWerken />}
      {traject === 'trainer' && <TrainerWerken />}
      {traject === 'hi' && <HiWerken />}

      <p className="muted small" style={{ marginTop: 22 }}>
        De volledige beschrijving van de modules, clusters en indicatoren staat in het document <i>{TITEL[traject]}</i> (versie 2026–2027).
      </p>
    </div>
  )
}

function KaderIntro() {
  return (
    <>
      <p>
        Het traject beschrijft in vijf modules wat je als kaderlid uiteindelijk kunt: als zeilcoach (ZC), die het watersportprogramma
        organiseert, en als schipper (SC), die het kampgedeelte organiseert.
      </p>
      <p>
        <b>Geen afvinklijst.</b> Het is geen vaste route die iedereen in dezelfde volgorde doorloopt. Wat je oppakt en in welk tempo,
        hangt af van je ervaring, je leerbehoefte en wat er in de week kan. Je bent zelf eigenaar van je traject.
      </p>
    </>
  )
}

function KaderWerken() {
  return (
    <>
      <div className="stappen">
        <div><b>1 · Begin van de week</b>Met je HI bepaal je waar je staat en kies je één of enkele onderdelen.</div>
        <div><b>2 · Tijdens de week</b>Je oefent bewust in de praktijk en bespreekt je ontwikkeling.</div>
        <div><b>3 · Einde van de week</b>Je kijkt terug en bepaalt samen wat de volgende stap is.</div>
      </div>
      <ul>
        <li><b>Waar sta je?</b> Per cluster zet je zelf je stand: nog niet, mee bezig of beheerst. Een HI of opleider bevestigt dat, en schrijft bij "beheerst" kort waarom. De indicatoren zijn houvast voor het gesprek.</li>
        <li><b>Vastleggen.</b> Een gesprek of opmerking leg je vast met een datum. De activiteit (bijvoorbeeld een zomerweek) komt er vanzelf bij. Het kan ook achteraf, en je eigen invoer kun je altijd corrigeren.</li>
        <li><b>Tijdlijn.</b> Alles wat over jouw traject is vastgelegd, door jou en door je begeleiders, staat op één tijdlijn. Je ziet alles wat over je geschreven wordt.</li>
        <li><b>Wie is je begeleider?</b> Wie je begeleidt, spreken de opleiders vooraf met je af. Op de site staat wie je het laatst begeleidde, zodat je weet bij wie je terechtkunt.</li>
        <li><b>Afronden.</b> A en B rondt een HI of opleider af. Staan alle clusters van C of D op beheerst en bevestigd, dan staat de module op "klaar voor de go"; dat bespreek je met je begeleider en een opleider geeft de go. Na de go volgt de PvB en zet een opleider de uitslag. Module E begint pas als een opleider hem vrijgeeft; daarna volgen vier stappen en een go.</li>
        <li><b>Wie ziet wat?</b> Jij ziet je eigen traject. HI's en opleiders zien de trajecten van alle kaderleden.</li>
      </ul>
    </>
  )
}

function TrainerIntro() {
  return (
    <>
      <p>
        Na de selectie (minimaal I3) werk je als trainer in opleiding (TiO) aan vier modules. Eigen vaardigheid (A), het geven van
        trainingen (B) en examineren (D) vormen samen de kwalificatie trainer. Aan het geven van opleidingen (C) werk je ook als TiO,
        maar die module is geen onderdeel van de kwalificatie.
      </p>
      <p>
        <b>Geen afvinklijst.</b> Je doorloopt de modules niet in een vaste volgorde. Afhankelijk van je ervaring en leerbehoefte werk je
        aan meer onderdelen tegelijk.
      </p>
    </>
  )
}

function TrainerWerken() {
  return (
    <>
      <div className="stappen">
        <div><b>1 · Bij de start</b>Met je begeleider bepaal je waar je staat en kies je één of meer onderdelen.</div>
        <div><b>2 · Tijdens het werken</b>Je werkt gericht aan die onderdelen en verzamelt observaties en feedback.</div>
        <div><b>3 · Na afloop</b>Je kijkt samen naar je ontwikkeling en bepaalt de volgende stap.</div>
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>Dat doe je bij elk trainingsmoment of elke opleidingsperiode opnieuw.</p>
      <ul>
        <li><b>Waar sta je?</b> Per cluster zet je zelf je stand. Een trainer of opleider bevestigt dat, en schrijft bij "beheerst" kort waarom.</li>
        <li><b>Vastleggen en tijdlijn.</b> Gesprekken, observaties en opmerkingen leg je vast met een datum. Alles staat op één tijdlijn die jij en je begeleiders zien.</li>
        <li><b>CWO C-logboek.</b> Eigen vaardigheid (A) toon je aan met het CWO C-diploma (voorheen CWO V). Je logboek staat als eigen traject in de knoppenrij. Per dagdeel kies je de trainer die het gaf; die tekent het af.</li>
        <li><b>Afronden.</b> Staan alle clusters van B (PvB 4.1) of D (PvB 4.8) op beheerst en bevestigd, dan staat de module op "klaar voor de go"; een opleider geeft de go. Na de go volgt de PvB en zet een opleider de uitslag. Op A geeft een opleider akkoord zodra je het CWO C-diploma hebt.</li>
        <li><b>Kwalificatie behaald?</b> Zijn A, B en D afgerond, dan zet de beheerder je functie om naar trainer.</li>
      </ul>
    </>
  )
}

function HiIntro() {
  return (
    <>
      <p>
        Dit traject is voor iedere hoofdinstructeur, ook als je al lang meedraait. Als HI ben je eindverantwoordelijk voor de hele
        kampweek en geef je leiding aan zeilcoach en schipper. Dat vraagt andere vaardigheden dan je als zeilcoach of schipper gebruikte.
      </p>
      <p>
        <b>Geen opleiding, maar een ontwikkelinstrument.</b> Er wordt niets getoetst en er is niets af te ronden. Per module staat een
        eindbeeld waaraan je jezelf kunt spiegelen. Samenwerken in de kaderdriehoek (A) is het fundament onder de andere drie.
      </p>
    </>
  )
}

function HiWerken() {
  return (
    <>
      <div className="stappen">
        <div><b>Vóór het seizoen</b>Vul samen met de andere HI's de zelfscan in, bespreek ieders leerpunten en kijk hoe je elkaar kunt helpen.</div>
        <div><b>Vóór je kampweek</b>Bedenk waar je bewust op wilt letten, in dit kader en op deze locatie.</div>
        <div><b>Tijdens en na de week</b>Spar met een collega-HI of opleider, vraag zeilcoach en schipper hoe ze jou ervaren en neem dat mee.</div>
      </div>
      <ul>
        <li><b>Zelfscan.</b> Per module kies je: nieuw voor mij, in ontwikkeling, gaat goed of kan anderen helpen. Daarnaast kies je één of twee focusmodules en een eerste stap. Elke scan wordt met datum bewaard, zodat je je groei ziet.</li>
        <li><b>Vastleggen.</b> "Waar let ik op?" (vóór de week) en "Reflectie" (tijdens of na de week).</li>
        <li><b>Samen leren.</b> Alles in je HI-traject zien de andere HI's en de opleiders. Collega-HI's kunnen reageren. Bij Deelnemers → HI's zie je wie bij welke module anderen kan helpen.</li>
        <li><b>Feedback van je kader</b> houd je tussen jou en je kader; die komt niet op de site. Kaderleden, trainers en TiO's zien niets van het HI-traject.</li>
      </ul>
    </>
  )
}
