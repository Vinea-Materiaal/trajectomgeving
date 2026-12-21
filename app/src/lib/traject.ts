import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ACT_VELDEN, type Activiteit, type Stand } from './data'

// Alles wat het trajectscherm van één persoon nodig heeft. De database geeft alleen terug wat jij mag zien.

export type ClusterStand = {
  cluster_id: string
  stand: Stand
  bevestigd_op: string | null
  bevestigd_door: string | null
  bevestigd_toelichting: string | null
  bev: { naam: string } | null
}

// Eén bron voor de status per module (databasefunctie module_status)
export type ModuleStatus = {
  deelname_id: string
  module_id: string
  code: string
  status: 'afgerond' | 'pvb_open' | 'klaar' | 'bezig' | 'niet_gestart' | 'niet_vrijgegeven'
  beheerst: number
  bezig: number
  totaal: number
  procent: number
  mijlpaal_id: string | null
  mijlpaal_soort: 'afgerond' | 'go' | null
  afgerond_op: string | null
  afgerond_door: string | null
  niet_bevestigd: number
  acties: string[]
  gezakt_id: string | null
  gezakt_op: string | null
}

// Balk uit de modulestatus: een afgeronde module (of een go met de PvB open) is altijd vol
export const balkVan = (s: ModuleStatus | undefined) =>
  !s ? { d: 0, b: 0, n: 0 } : s.status === 'afgerond' || s.status === 'pvb_open' ? { d: s.totaal || 1, b: 0, n: s.totaal || 1 } : { d: s.beheerst, b: s.bezig, n: s.totaal }

// Vaste rij statussen per module (feedbackronde 4): nog niet gestart · mee bezig · klaar · go: PvB open · afgerond
export function statusVan(m: { afsluiting: string; pvb: string | null }, s: ModuleStatus | undefined): [string, string] {
  const pvb = m.pvb ?? 'PvB'
  switch (s?.status) {
    case 'afgerond': return [s.mijlpaal_soort === 'go' ? pvb + ' geslaagd' : 'afgerond', 'p-done']
    case 'pvb_open': return ['Go ' + pvb + ' open', 'p-pvb']
    case 'klaar': return [m.afsluiting === 'coach' ? 'klaar om af te ronden' : m.afsluiting === 'akkoord' ? 'klaar voor akkoord' : 'klaar voor de go', 'p-go']
    case 'bezig': return ['mee bezig', 'p-busy']
    case 'niet_vrijgegeven': return ['nog niet vrijgegeven', 'p-off']
    default: return ['nog niet gestart', 'p-off']
  }
}

// "2 beheerst · 1 mee bezig · van 4" (geen percentage per module, besluit Tobias 21 december 2026)
export function telling(m: { afsluiting: string }, s: ModuleStatus | undefined): string {
  if (!s) return ''
  if (m.afsluiting === 'stappen') return s.beheerst + ' van 4 stappen'
  if (s.status === 'afgerond' || s.status === 'pvb_open') return 'alle ' + s.totaal + ' beheerst'
  return [s.beheerst + ' beheerst', ...(s.bezig ? [s.bezig + ' mee bezig'] : []), 'van ' + s.totaal].join(' · ')
}

// Na afronding of go ligt de stand van de clusters vast
export const ligtVast = (s: ModuleStatus | undefined) => s?.status === 'afgerond' || s?.status === 'pvb_open'

// Voortgang van een heel traject in procenten (gemiddelde van de modules)
export const trajectProcent = (s: ModuleStatus[]) => (s.length ? Math.round(s.reduce((n, x) => n + x.procent, 0) / s.length) : 0)

export type Regel = {
  op: string
  datum: string
  soort: string
  label: string | null
  wie: string
  tekst: string
  mijlpaal: boolean
  bewerkt: boolean
  later: boolean
  niet_bevestigd: boolean
  registratie_id: string | null
  eigen: boolean
  activiteit_id: string | null
  activiteit: string | null
}

export type Info = {
  deelname_id: string
  laatst_door: string | null
  laatst_functie: string | null
  laatst_op: string | null
  laatste_activiteit: string | null
  niet_bevestigd: number
  go_gevraagd: number
}

export type B4 = { vrijgegeven_op: string; vrij: { naam: string } | null; stappen: { stap: number; afgetekend_op: string; door: { naam: string } | null }[] }

export type TrajectData = {
  deelname: { id: string; profiel_id: string; naam: string; traject: 'kader' | 'trainer' }
  stand: Map<string, ClusterStand>
  status: Map<string, ModuleStatus>
  b4: B4 | null
  info: Info | null
  activiteiten: Activiteit[]
}

export function useTraject(deelnameId: string) {
  const [data, setData] = useState<TrajectData | null | undefined>(undefined)
  const [fout, setFout] = useState('')

  const laden = useCallback(async () => {
    const db = supabase
    if (!db) return
    const d = await db.from('deelnames').select('id, profiel_id, traject_id, profielen(naam)').eq('id', deelnameId).maybeSingle()
    if (d.error) return setFout(d.error.message)
    if (!d.data) return setData(null)
    const dn = d.data as unknown as { id: string; profiel_id: string; traject_id: 'kader' | 'trainer'; profielen: { naam: string } | null }

    const [s, ms, b, i, a] = await Promise.all([
      db.from('clusterstand').select('cluster_id, stand, bevestigd_op, bevestigd_door, bevestigd_toelichting, bev:profielen!clusterstand_bevestigd_door_fkey(naam)').eq('deelname_id', dn.id),
      db.rpc('module_status', { p_deelname: dn.id }),
      db.from('b4_traject')
        .select('vrijgegeven_op, vrij:profielen!b4_traject_vrijgegeven_door_fkey(naam), stappen:b4_stappen(stap, afgetekend_op, door:profielen!b4_stappen_afgetekend_door_fkey(naam))')
        .eq('deelname_id', dn.id)
        .maybeSingle(),
      db.rpc('deelname_info', { p_deelname: dn.id }),
      db.from('activiteiten').select(ACT_VELDEN).order('start'),
    ])
    const err = s.error || ms.error || b.error || i.error || a.error
    if (err) return setFout('Ophalen lukte niet: ' + err.message)

    const b4 = b.data as unknown as B4 | null
    if (b4) b4.stappen = [...(b4.stappen ?? [])].sort((x, y) => x.stap - y.stap)

    setFout('')
    setData({
      deelname: { id: dn.id, profiel_id: dn.profiel_id, naam: dn.profielen?.naam ?? 'Onbekend', traject: dn.traject_id },
      stand: new Map(((s.data ?? []) as unknown as ClusterStand[]).map((x) => [x.cluster_id, x])),
      status: new Map(((ms.data ?? []) as ModuleStatus[]).map((x) => [x.module_id, x])),
      b4,
      info: ((i.data ?? []) as Info[])[0] ?? null,
      activiteiten: (a.data ?? []) as Activiteit[],
    })
  }, [deelnameId])

  useEffect(() => {
    laden()
  }, [laden])

  return { data, fout, laden }
}

export type Filter = { soort: string; activiteit: string; van: string; tot: string }
export const GEEN_FILTER: Filter = { soort: '', activiteit: '', van: '', tot: '' }

// De tijdlijn, met filters (die doet de database)
export function useTijdlijn(deelnameId: string, f: Filter, versie: number) {
  const [regels, setRegels] = useState<Regel[] | null>(null)
  useEffect(() => {
    let weg = false
    supabase
      ?.rpc('tijdlijn', {
        p_deelname: deelnameId,
        p_soort: f.soort || null,
        p_activiteit: f.activiteit || null,
        p_van: f.van || null,
        p_tot: f.tot || null,
      })
      .then(({ data }) => {
        if (!weg) setRegels((data ?? []) as Regel[])
      })
    return () => {
      weg = true
    }
  }, [deelnameId, f.soort, f.activiteit, f.van, f.tot, versie])
  return regels
}
