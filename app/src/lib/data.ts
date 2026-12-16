// Gedeelde typen en hulpjes. Wat iemand mag zien of doen bepaalt de database (RLS en functies);
// de app gebruikt deze hulpjes alleen om knoppen te tonen of te verbergen.

export type Stand = 'nog_niet' | 'mee_bezig' | 'beheerst'
export type Afsluiting = 'coach' | 'go' | 'stappen' | 'akkoord'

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

export type Ik = { id: string; naam: string; rollen: string[]; opleider: boolean; hi: boolean; trainer: boolean; beheerder: boolean }

export function maakIk(id: string, naam: string, rollen: string[]): Ik {
  const opleider = rollen.includes('opleider') || rollen.includes('oio')
  return { id, naam, rollen, opleider, hi: rollen.includes('hi'), trainer: rollen.includes('trainer'), beheerder: rollen.includes('beheerder') }
}

// Iemand met een functie als begeleider ziet een overzicht van anderen. De rechten van alle functies tellen op:
// er is geen wisselknop. De database bepaalt wat je echt ziet en mag.
export const isStaf = (ik: Ik) => ik.opleider || ik.hi || ik.trainer

// Mag ik als begeleider iets doen in dit traject? (Alleen om knoppen te tonen; de database controleert.)
export const begeleidt = (ik: Ik, traject: string, eigenaar: string) =>
  eigenaar !== ik.id && (ik.opleider || (traject === 'kader' && ik.hi) || (traject === 'trainer' && ik.trainer))

// Korte uitleg per functie, bovenaan de site
export const UITLEG: [string, string][] = [
  ['opleider', '<b>Opleider:</b> ziet alle trajecten en het begeleidingsoverzicht, geeft de go op C en D, geeft module E vrij en zet de activiteiten klaar.'],
  ['hi', '<b>HI:</b> ziet alle kaderleden, legt gesprekken en voortgang vast, bevestigt en rondt A en B af. Wie wie begeleidt, spreken de opleiders vooraf met je af.'],
  ['trainer', '<b>Trainer:</b> ziet alle TiO\'s en alle CWO C-logboeken, legt voortgang vast en tekent de dagdelen af die je zelf gaf.'],
  ['kaderlid', '<b>Kaderlid:</b> jij bent eigenaar van je traject. Je zet zelf je stand per cluster en legt gesprekken vast; een HI of opleider bevestigt.'],
  ['tio', '<b>TiO:</b> je ziet je eigen traject van een trainer en je CWO C-logboek. Een trainer of opleider bevestigt je voortgang.'],
  ['beheerder', '<b>Beheerder:</b> beheert functies en de inhoud van de trajecten en ziet de audit-log.'],
]

// Initialen voor het rondje met de naam (zoals in de demo: alleen woorden met een hoofdletter)
export const initialen = (n: string) =>
  n.split(' ').filter((w) => w[0] && w[0] === w[0].toUpperCase()).map((w) => w[0]).slice(0, 2).join('')

export const kortNaam = (n: string) => {
  const d = n.split(' ')
  return d.length > 1 ? d[0] + ' ' + d[d.length - 1][0] + '.' : n
}

export type Activiteit = { id: string; naam: string; soort: string; start: string; eind: string; seizoen: number; vast?: boolean }
export const ACT_VELDEN = 'id, naam, soort, start, eind, seizoen, vast'

export const SOORT: Record<string, string> = {
  zomerweek: 'Zomerweek', voorseizoen: 'Voorseizoen', naseizoen: 'Naseizoen', trainingsweekend: 'Trainingsweekend', meiopleiding: 'Meiopleiding',
}
export const isMoment = (a: { soort: string }) => a.soort === 'trainingsweekend' || a.soort === 'meiopleiding'

// Activiteiten op een datum (bij overlap meer dan één)
export const activiteitenOp = (acts: Activiteit[], d: string) => acts.filter((a) => d >= a.start && d <= a.eind)

export const STAND: Record<Stand, string> = { nog_niet: 'nog niet', mee_bezig: 'mee bezig', beheerst: 'beheerst' }
// Klassen uit de demo voor de standen
export const STKLAS: Record<Stand, string> = { nog_niet: 'none', mee_bezig: 'busy', beheerst: 'done' }

export const ROLNAAM: Record<string, string> = {
  kaderlid: 'kaderlid', hi: 'HI', opleider: 'opleider', oio: 'OiO', trainer: 'trainer', tio: 'TiO', beheerder: 'beheerder',
}

// Traject van een trainer: begeleider en afsluiting per module (uit het DEF-document)
export const TRAINER_MODULE: Record<string, { beg: string; afs: string; mijl: string; kort: string }> = {
  A: { beg: 'I4- of I5-trainer', afs: 'Afgesloten met het CWO C-diploma (logboek: 36 uur intern + 12 uur extern)', mijl: 'CWO C-diploma behaald', kort: 'eigen vaardigheid' },
  B: { beg: 'Hoofdinstructeur of opleider', afs: 'PvB 4.1 · akkoord van een opleider (in opleiding)', mijl: 'Akkoord PvB 4.1', kort: 'trainingen geven' },
  C: { beg: 'Hoofdinstructeur of opleider', afs: 'Geen onderdeel van de kwalificatie, wel van de inzet binnen Vinea', mijl: 'Afgerond (inzet binnen Vinea)', kort: 'opleidingen geven' },
  D: { beg: 'Trainer (examinator) of opleider', afs: 'PvB 4.8 · akkoord van een opleider (in opleiding)', mijl: 'Akkoord PvB 4.8', kort: 'examineren' },
}

// Vandaag als JJJJ-MM-DD in de tijdzone van de gebruiker
export function vandaag(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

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
