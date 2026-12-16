// Gedeelde typen en hulpjes. Wat iemand mag zien of doen bepaalt de database (RLS en functies);
// de app gebruikt deze hulpjes alleen om knoppen te tonen of te verbergen.

export type Stand = 'nog_niet' | 'mee_bezig' | 'beheerst'
export type Afsluiting = 'coach' | 'go' | 'stappen'

export type Cluster = { id: string; naam: string; volgorde: number }
export type Module = { id: string; code: string; naam: string; afsluiting: Afsluiting; clusters: Cluster[] }

export type Ik = { id: string; naam: string; rollen: string[]; opleider: boolean }

// Wat iemand ziet hangt af van de rol(len) in het account. Heeft iemand er meer,
// dan kan hij of zij bovenin wisselen. Er is geen "Bekijk als" zoals in de demo.
export type Weergave = 'staf' | 'hi' | 'kaderlid' | 'beheer'

export function weergavenVan(rollen: string[]): Weergave[] {
  const w: Weergave[] = []
  if (rollen.includes('opleider') || rollen.includes('oio')) w.push('staf')
  if (rollen.includes('hi')) w.push('hi')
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
  beheer: {
    naam: 'Beheerder',
    uitleg:
      '<b>Beheerder:</b> beheert gebruikers, rollen en de inhoud van de trajecten en ziet de audit-log. Als enige mag je iets verwijderen. Trajecten van kaderleden zie je alleen als je ook opleider bent.',
  },
}

// Initialen voor het rondje met de naam (zoals in de demo: alleen woorden met een hoofdletter)
export const initialen = (n: string) =>
  n.split(' ').filter((w) => w[0] && w[0] === w[0].toUpperCase()).map((w) => w[0]).slice(0, 2).join('')

export type Activiteit = { id: string; naam: string; start: string; eind: string; open_tot: string; seizoen: number }
export type Inzet = {
  id: string
  persoon_id: string
  coach_id: string | null
  functie: string
  activiteiten: Activiteit
  locaties: { naam: string }
  coach: { naam: string } | null
}

export const STAND: Record<Stand, string> = { nog_niet: 'nog niet', mee_bezig: 'mee bezig', beheerst: 'beheerst' }

export const ROLNAAM: Record<string, string> = {
  kaderlid: 'kaderlid', hi: 'HI', opleider: 'opleider', oio: 'OiO', trainer: 'trainer', tio: 'TiO', beheerder: 'beheerder',
}

// Vandaag als JJJJ-MM-DD in de tijdzone van de gebruiker
export function vandaag(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isOpen = (a: Activiteit) => vandaag() >= a.start && vandaag() <= a.open_tot

export function datum(d: string, metDag = false): string {
  return new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('nl-NL', {
    weekday: metDag ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
  })
}

export const INZET_VELDEN =
  'id, persoon_id, coach_id, functie, activiteiten(id, naam, start, eind, open_tot, seizoen), locaties(naam), coach:profielen!inzet_coach_id_fkey(naam)'

export function clusterVan(modules: Module[], id: string | null | undefined) {
  for (const m of modules) {
    const c = m.clusters.find((x) => x.id === id)
    if (c) return { module: m, cluster: c }
  }
  return null
}
