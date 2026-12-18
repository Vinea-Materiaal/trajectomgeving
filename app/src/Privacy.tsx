// Privacy: hoe de trajectomgeving met je gegevens omgaat. In lagen: eerst kort, daaronder de volledige tekst.
// Besluiten Tobias 18 december 2026: bewaren zolang je actief bent en tot 2 jaar nadat je op inactief bent gezet;
// vragen via de opleiders (geen apart contactadres). CONCEPT: nog laten nakijken door kantoor van Vinea.
// Ook te openen zonder in te loggen: #/privacy

export const PRIVACY_VERSIE = 'concept, 18 december 2026'

export default function Privacy({ terug }: { terug?: () => void }) {
  return (
    <article className="privacy">
      {terug && <button className="link" onClick={terug}>‹ Terug</button>}
      <h1 style={{ fontSize: 32 }}>Privacy</h1>
      <p className="muted" style={{ marginTop: 0 }}>Hoe de trajectomgeving van Vinea Zeilscholen met je gegevens omgaat · versie: {PRIVACY_VERSIE}</p>

      <div className="card">
        <h2 style={{ fontSize: 20, marginTop: 0 }}>In het kort</h2>
        <dl className="kort">
          <dt>Wat bewaren we?</dt>
          <dd>Je naam, e-mailadres en functies, en wat er in je traject staat: je stand per cluster, gesprekken, opmerkingen, mijlpalen en (als je dat volgt) je CWO C-logboek.</dd>
          <dt>Wie ziet het?</dt>
          <dd>Jij ziet alles wat over jou is vastgelegd. HI's en opleiders zien de kadertrajecten, trainers en opleiders de trainerstrajecten en CWO C-logboeken. Andere kaderleden en TiO's zien niets van jou.</dd>
          <dt>Waar staat het?</dt>
          <dd>In een beveiligde database bij Supabase in Frankfurt (EU). Mails gaan via Brevo (EU).</dd>
          <dt>Hoe lang?</dt>
          <dd>Zolang je actief bent bij Vinea, en tot 2 jaar nadat een opleider je op inactief heeft gezet. Daarna worden je gegevens verwijderd of geanonimiseerd.</dd>
          <dt>Vragen, iets laten aanpassen of verwijderen?</dt>
          <dd>Neem contact op met de opleiders van Vinea Zeilscholen.</dd>
        </dl>
      </div>

      <details className="card" style={{ marginTop: 14 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>De volledige privacytekst</summary>

        <h3>1. Wie is verantwoordelijk?</h3>
        <p>De trajectomgeving is van Vinea Zeilscholen (Vinea Watersport). De opleiders van de Commissie Watersport beheren de omgeving namens Vinea.</p>

        <h3>2. Waarvoor gebruiken we je gegevens?</h3>
        <p>
          Om je opleiding binnen Vinea te begeleiden en te volgen: het traject van een kaderlid, het traject van een trainer, het CWO C-logboek en het
          traject van een hoofdinstructeur. Zo weet je waar je staat, kunnen begeleiders zien wat er al met je besproken is, en kunnen de opleiders
          afronden, een go geven en de uitslag van een PvB vastleggen. We gebruiken je gegevens niet voor iets anders, en we verkopen of delen ze niet
          met anderen voor reclame.
        </p>
        <p>We verwerken je gegevens omdat dat nodig is voor je opleiding en inzet bij Vinea (gerechtvaardigd belang). Je wordt alleen op uitnodiging toegevoegd.</p>

        <h3>3. Welke gegevens?</h3>
        <ul>
          <li><b>Account:</b> naam, e-mailadres, functies (bijv. kaderlid, HI, TiO, trainer, opleider), of je actief bent, wanneer je bent uitgenodigd en wanneer je voor het laatst inlogde.</li>
          <li><b>Je traject:</b> je stand per cluster, gesprekken en opmerkingen (met datum, schrijver en activiteit), mijlpalen zoals afronding, go en PvB-uitslag, en bij het HI-traject je zelfscans en reflecties.</li>
          <li><b>CWO C-logboek:</b> per dagdeel de datum, je leervraag, de trainer en de aftekening. Geen pasnummer, geboortedatum of geboorteplaats: die vul je alleen met de hand in op de afdruk.</li>
          <li><b>Controle:</b> een logboek van wie wat wijzigde en wanneer, zodat fouten terug te draaien zijn.</li>
        </ul>

        <h3>4. Wie ziet wat?</h3>
        <ul>
          <li><b>Jij</b> ziet alles wat over jou wordt geschreven.</li>
          <li><b>HI's</b> zien alle kadertrajecten en de HI-trajecten van andere HI's, niet de trainerstrajecten.</li>
          <li><b>Trainers</b> zien alle trainerstrajecten en CWO C-logboeken, niet de kadertrajecten.</li>
          <li><b>Opleiders en OiO's</b> zien alles, en wie wat heeft vastgelegd. <b>Beheerders</b> beheren de accounts.</li>
          <li>Andere kaderleden, TiO's en zeilers zien niets van jouw traject. Namen van stafleden (HI's, trainers, opleiders) zijn voor iedereen zichtbaar.</li>
        </ul>

        <h3>5. Waar staan je gegevens en wie helpt ons daarbij?</h3>
        <ul>
          <li><b>Supabase</b> (database en inloggen): servers in Frankfurt, Duitsland (EU).</li>
          <li><b>Brevo</b> (versturen van de uitnodiging en de inlogcode): EU.</li>
          <li><b>GitHub</b>: hier staat de site zelf (zonder je gegevens) en worden versleutelde back-ups van de database bewaard (90 dagen).</li>
        </ul>
        <p>De verbinding is altijd versleuteld. Inloggen gaat met een code per mail, zonder wachtwoord.</p>

        <h3>6. Hoe lang bewaren we je gegevens?</h3>
        <p>
          Zolang je actief bent bij Vinea. Ben je niet meer actief, dan zet een opleider je op inactief; je kunt dan nog inloggen en je traject
          bekijken. Twee jaar daarna worden je gegevens verwijderd of geanonimiseerd. Dat gebeurt bij de jaarlijkse controle in het najaar. Kom je
          binnen die twee jaar terug, dan staat je traject er nog.
        </p>

        <h3>7. Jouw rechten</h3>
        <p>
          Je mag je gegevens inzien (de meeste zie je zelf al in je traject), laten verbeteren, laten verwijderen of bezwaar maken. Wat je zelf hebt
          ingevuld, kun je ook zelf aanpassen of weghalen. Neem voor al het andere contact op met de opleiders. Ben je het niet eens met hoe we met je
          gegevens omgaan, dan kun je een klacht indienen bij de Autoriteit Persoonsgegevens.
        </p>

        <h3>8. Wijzigingen</h3>
        <p>Verandert er iets aan deze tekst, dan zie je dat aan de versie bovenaan.</p>
      </details>
    </article>
  )
}
