// Gedeelde typen en hulpjes. Wat iemand mag zien of doen bepaalt de database (RLS en functies);
// de app gebruikt deze hulpjes alleen om knoppen te tonen of te verbergen.

export type Stand = 'nog_niet' | 'mee_bezig' | 'beheerst'
export type Afsluiting = 'coach' | 'go' | 'stappen' | 'akkoord'
export type Kaderfunctie = 'zeilcoach' | 'schipper'

export type Cluster = { id: string; naam: string; volgorde: number; indicatoren: { tekst: string; volgorde: number }[] }
export type Module = { id: string; traject_id: string; code: string; naam: string; doel: string | null; pvb: string | null; afsluiting: Afsluiting; clusters: Cluster[] }

export const MODULE_VELDEN = 'id, traject_id, code, naam, doel, pvb, afsluiting, clusters(id, naam, volgorde, indicatoren(tekst, volgorde))'

export function sorteerModules(m: Module[]): Module[] {
  return m.map((x) => ({
    ...x,
    clusters: [...x.clusters]
      .sort((a, b) => a.volgorde - b.volgorde)
      .map((c) => ({ ...c, indicatoren: [...(c.indicatoren ?? [])].sort((a, b) => a.volgorde - b.volgorde) })),
  }))
}

export type Ik = { id: string; naam: string; rollen: string[]; opleider: boolean }

// Wat iemand ziet hangt af van de rol(len) in het account. Heeft iemand er meer,
// dan kan hij of zij bovenin wisselen. Er is geen "Bekijk als" zoals in de demo.
export type Weergave = 'staf' | 'hi' | 'kaderlid' | 'tio' | 'trainer' | 'beheer'

export function weergavenVan(rollen: string[]): Weergave[] {
  const w: Weergave[] = []
  if (rollen.includes('opleider') || rollen.includes('oio')) w.push('staf')
  if (rollen.includes('hi')) w.push('hi')
  if (rollen.includes('tio')) w.push('tio')
  if (rollen.includes('trainer')) w.push('trainer')
  if (rollen.includes('kaderlid')) w.push('kaderlid')
  if (rollen.includes('beheerder')) w.push('beheer')
  return w
}

export const WEERGAVE: Record<Weergave, { naam: string; uitleg: string }> = {
  staf: {
    naam: 'Opleider',
    uitleg:
      '<b>Opleider:</b> ziet alle kaderleden, maakt vooraf de <b>coachplanning</b> (één coach per kaderlid per week), rondt module A/B af en geeft als enige de <b>go op C, D en E</b>. De <b>coachplanning</b> geldt het hele jaar: zomer, voor- en naseizoen en trainingsweekenden.',
  },
  hi: {
    naam: 'HI',
    uitleg:
      '<b>HI:</b> ziet de kaderleden op jouw locatie deze week (tot en met de maandag na het wisselweekend). Ben jij hun coach, dan begeleid je de organisatiefase (A/B), plus wat de opleiders jou dit seizoen extra toevertrouwen.',
  },
  kaderlid: {
    naam: 'Kaderlid',
    uitleg:
      '<b>Kaderlid:</b> jij bent eigenaar van je traject. De opleiders wijzen per week één coach toe. Met je coach kies je de focus, je houdt het dagelijkse gesprek bij en vult aan het eind zelf in hoe het ging. Je coach bevestigt.',
  },
  tio: {
    naam: 'TiO',
    uitleg:
      '<b>Trainer in opleiding (profiel trainer):</b> je ziet alleen je eigen <i>Traject van een trainer</i>, los van het kadertraject. Per opleidingsmoment (trainingsweekend of meiopleiding) heb je één begeleider. Je kiest samen je focus, legt observaties en feedback vast en beoordeelt jezelf na afloop. Je begeleider bevestigt; akkoord op PvB 4.1 en 4.8 geeft een opleider. Je <b>CWO V-logboek</b> vul je zelf in; trainers tekenen je dagdelen af.',
  },
  trainer: {
    naam: 'Trainer',
    uitleg:
      '<b>Trainer (I4):</b> je ziet het <b>CWO V-logboek</b> van iedereen waarvoor een opleider je op de lijst "mag aftekenen" heeft gezet, en tekent daar de dagdelen af die je hebt getraind. Ben je begeleider van een TiO bij een opleidingsmoment, dan begeleid je eigen vaardigheid (A) en examineren (D).',
  },
  beheer: {
    naam: 'Beheerder',
    uitleg:
      '<b>Beheerder:</b> beheert gebruikers, rollen en de inhoud van de trajecten en ziet de audit-log. Als enige mag je iets verwijderen. Trajecten van kaderleden zie je alleen als je ook opleider bent.',
  },
}

// Initialen voor het rondje met de naam (zoals in de demo: alleen woorden met een hoofdletter)
export const initialen = (n: string) =>
  n.split(' ').filter((w) => w[0] && w[0] === w[0].toUpperCase()).map((w) => w[0]).slice(0, 2).join('')

export const kortNaam = (n: string) => {
  const d = n.split(' ')
  return d.length > 1 ? d[0] + ' ' + d[d.length - 1][0] + '.' : n
}

export type Activiteit = { id: string; naam: string; soort: string; start: string; eind: string; open_tot: string; seizoen: number; vast?: boolean }

export const SOORT: Record<string, string> = {
  zomerweek: 'Zomerweek', voorseizoen: 'Voorseizoen', naseizoen: 'Naseizoen', trainingsweekend: 'Trainingsweekend', meiopleiding: 'Meiopleiding',
}
export const isMoment = (a: { soort: string }) => a.soort === 'trainingsweekend' || a.soort === 'meiopleiding'
export type Inzet = {
  id: string
  persoon_id: string
  activiteit_id: string
  locatie_id: string
  coach_id: string | null
  functie: string
  kaderfunctie: Kaderfunctie | null
  activiteiten: Activiteit
  locaties: { naam: string }
  coach: { naam: string } | null
}

export const STAND: Record<Stand, string> = { nog_niet: 'nog niet', mee_bezig: 'mee bezig', beheerst: 'beheerst' }
// Klassen uit de demo voor de standen
export const STKLAS: Record<Stand, string> = { nog_niet: 'none', mee_bezig: 'busy', beheerst: 'done' }

export const KADERFUNCTIE: Record<Kaderfunctie, string> = { zeilcoach: 'Zeilcoach', schipper: 'Schipper' }

export const ROLNAAM: Record<string, string> = {
  kaderlid: 'kaderlid', hi: 'HI', opleider: 'opleider', oio: 'OiO', trainer: 'trainer', tio: 'TiO', beheerder: 'beheerder',
}

// De rol die we achter een naam zetten (HI, opleider, OiO, trainer)
export function coachRol(rollen: string[] | undefined, traject: string = 'kader'): string {
  if (!rollen) return ''
  if (rollen.includes('opleider')) return 'opleider'
  if (rollen.includes('oio')) return 'OiO'
  if (traject === 'trainer' && rollen.includes('trainer')) return 'trainer'
  if (rollen.includes('hi')) return 'HI'
  if (rollen.includes('trainer')) return 'trainer'
  return ''
}

// Traject van een trainer: begeleider en afsluiting per module (uit het DEF-document)
export const TRAINER_MODULE: Record<string, { beg: string; afs: string; mijl: string; kort: string }> = {
  A: { beg: 'I4- of I5-trainer', afs: 'Afgesloten met het CWO V-diploma (logboek: 36 uur intern + 12 uur extern)', mijl: 'CWO V-diploma behaald', kort: 'eigen vaardigheid' },
  B: { beg: 'Hoofdinstructeur of opleider', afs: 'PvB 4.1 · akkoord van een opleider (in opleiding)', mijl: 'Akkoord PvB 4.1', kort: 'trainingen geven' },
  C: { beg: 'Hoofdinstructeur of opleider', afs: 'Geen onderdeel van de kwalificatie, wel van de inzet binnen Vinea', mijl: 'Afgerond (inzet binnen Vinea)', kort: 'opleidingen geven' },
  D: { beg: 'Trainer (examinator) of opleider', afs: 'PvB 4.8 · akkoord van een opleider (in opleiding)', mijl: 'Akkoord PvB 4.8', kort: 'examineren' },
}

// Vandaag als JJJJ-MM-DD in de tijdzone van de gebruiker
export function vandaag(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isOpen = (a: Activiteit) => vandaag() >= a.start && vandaag() <= a.open_tot
export const isVoorbij = (a: Activiteit) => vandaag() > a.open_tot
export const isLater = (a: Activiteit) => vandaag() < a.start

const dt = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00' : d)

export function datum(d: string, metDag = false): string {
  return dt(d).toLocaleDateString('nl-NL', { weekday: metDag ? 'short' : undefined, day: 'numeric', month: 'short' })
}

// "10–17 jul" of "28 jul – 4 aug"
export function bereik(a: { start: string; eind: string }): string {
  const s = dt(a.start), e = dt(a.eind)
  if (s.getMonth() === e.getMonth()) return `${s.getDate()}–${datum(a.eind)}`
  return `${datum(a.start)} – ${datum(a.eind)}`
}

// Datum in de vorm van de demo: "di 13 jul"
export const dag = (d: string) => datum(d, true)

export const INZET_VELDEN =
  'id, persoon_id, activiteit_id, locatie_id, coach_id, functie, kaderfunctie, activiteiten(id, naam, soort, start, eind, open_tot, seizoen, vast), locaties(naam), coach:profielen!inzet_coach_id_fkey(naam)'

export function clusterVan(modules: Module[], id: string | null | undefined) {
  for (const m of modules) {
    const c = m.clusters.find((x) => x.id === id)
    if (c) return { module: m, cluster: c }
  }
  return null
}

// "A, B en C"
export const opsomming = (a: string[]) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' en ' + a[a.length - 1] : a.join(''))

export const B4_STAPPEN = [
  'Meekijken',
  'Samen beoordelen en onderdelen uitvoeren',
  'Onder auspiciën afnemen',
  'Portfolio en PvB 4.7 afronden',
]
export const B4_UITLEG = [
  'Kennismaken met het beoordelingsproces: waar let een beoordelaar op en hoe is een PvB-afname opgebouwd?',
  'Zelf observeren, het toetsplan toepassen en een voorlopig oordeel formuleren; in overleg onderdelen van het voor- en nagesprek uitvoeren.',
  'Een volledige PvB-afname uitvoeren. Een bevoegde beoordelaar, aangewezen door de opleiders, blijft eindverantwoordelijk en rapporteert achteraf.',
  'Ervaringen, feedback, onderbouwingen en reflecties verzamelen in een portfolio.',
]

// Foutmelding van de database leesbaar maken
export function melding(e: { message: string; code?: string } | null): string {
  if (!e) return ''
  if (e.code === '23505') return 'Dat staat er al.'
  if (e.code === '42501') return 'Dat mag je niet (meer). ' + e.message
  return e.message
}
