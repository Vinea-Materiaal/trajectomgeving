// Welke modules samen tot welke kwalificatie leiden, zoals in de figuren van de trajectdocumenten
// (Traject van een kaderlid, figuur 2; Traject van een trainer, figuur 1). Dit verandert hooguit
// eens per jaar en staat daarom hier, niet in de database. De status per module komt wel uit module_status.

export type Verbreding = { naam: string; module: string; vereist: string }
export type Rij = {
  modules: string[]
  // Zonder kwalificatie: een losse module (trainer C)
  kwalificatie?: string
  // Nodig voor de kwalificatie, maar niet in de site bijgehouden. Dan zet de kaart hem nooit op "behaald".
  ookNodig?: string
  verbreding?: Verbreding
}
export type Kaart = { rijen: Rij[]; verbreding: boolean; groep?: { rijen: number[]; naam: string; tekst: string } }

export const KAART: Record<'kader' | 'trainer', Kaart> = {
  kader: {
    verbreding: true,
    rijen: [
      { modules: ['A', 'C'], kwalificatie: 'Leercoach 4', ookNodig: 'PvB 4.5', verbreding: { naam: 'Beoordelaar 4', module: 'E', vereist: 'L4 vereist' } },
      { modules: ['D'], kwalificatie: 'Kampmanagement 4' },
      { modules: ['B', 'C'], kwalificatie: 'KS Leercoach 4', ookNodig: 'PvB 4.5', verbreding: { naam: 'KS Beoordelaar 4', module: 'E', vereist: 'KS L4 vereist' } },
    ],
    groep: { rijen: [0, 1], naam: 'Hoofdinstructeur', tekst: 'Leercoach 4 en Kampmanagement 4 samen vormen de basis voor het functioneren als HI.' },
  },
  trainer: {
    verbreding: false,
    rijen: [
      { modules: ['A', 'B', 'D'], kwalificatie: 'Kwalificatie trainer' },
      { modules: ['C'] },
    ],
  },
}
