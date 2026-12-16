import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { INZET_VELDEN, isOpen, vandaag, type Inzet, type Stand } from './data'

// Alles wat het trajectscherm en het weekscherm van één kaderlid nodig hebben.
// De database geeft alleen terug wat jij mag zien.

export type Focus = {
  id: string
  inzet_id: string
  cluster_id: string
  zelf_stand: Stand | null
  zelf_toelichting: string | null
  bevestigd_stand: Stand | null
  bevestigd_toelichting: string | null
  bevestigd_op: string | null
  door: { naam: string } | null
}
export type Week = Inzet & { focus: Focus[]; hi: { id: string; naam: string } | null; afgesloten: boolean; open: boolean }
export type Mijlpaal = { id: string; module_id: string; soort: 'afgerond' | 'go'; op: string; toelichting: string | null; door_p: { naam: string } | null }
export type B4 = {
  aangemeld_op: string
  start_go_op: string | null
  start: { naam: string } | null
  stappen: { stap: number; afgetekend_op: string; door: { naam: string } | null }[]
}
export type Regel = { op: string; soort: string; wie: string; tekst: string; mijlpaal: boolean; bewerkt: boolean; opmerking_id: string | null; eigen: boolean }

export type TrajectData = {
  deelname: { id: string; profiel_id: string; naam: string; traject: 'kader' | 'trainer' }
  stand: Map<string, Stand>
  mijlpalen: Mijlpaal[]
  weken: Week[] // nieuwste eerst
  goOpen: Set<string>
  b4: B4 | null
  tijdlijn: Regel[]
  rollen: Map<string, string[]>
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
    const functie = dn.traject_id === 'trainer' ? 'tio' : 'kader'

    const [s, m, w, g, b, t] = await Promise.all([
      db.from('clusterstand').select('cluster_id, stand').eq('deelname_id', dn.id),
      db.from('mijlpalen').select('id, module_id, soort, op, toelichting, door_p:profielen!mijlpalen_door_fkey(naam)').eq('deelname_id', dn.id).is('ingetrokken_op', null),
      db.from('inzet').select(INZET_VELDEN).eq('persoon_id', dn.profiel_id).eq('functie', functie),
      db.from('go_aanvragen').select('module_id').eq('deelname_id', dn.id).eq('status', 'open'),
      db.from('b4_traject')
        .select('aangemeld_op, start_go_op, start:profielen!b4_traject_start_go_door_fkey(naam), stappen:b4_stappen(stap, afgetekend_op, door:profielen!b4_stappen_afgetekend_door_fkey(naam))')
        .eq('deelname_id', dn.id)
        .maybeSingle(),
      db.rpc('tijdlijn', { p_deelname: dn.id }),
    ])
    const err = s.error || m.error || w.error || g.error || b.error || t.error
    if (err) return setFout('Ophalen lukte niet: ' + err.message)

    const inzet = (w.data ?? []) as unknown as Inzet[]
    const ids = inzet.map((x) => x.id)
    const acts = [...new Set(inzet.map((x) => x.activiteit_id))]
    const [f, h] = await Promise.all([
      ids.length
        ? db.from('focus').select('id, inzet_id, cluster_id, zelf_stand, zelf_toelichting, bevestigd_stand, bevestigd_toelichting, bevestigd_op, door:profielen!focus_bevestigd_door_fkey(naam)').in('inzet_id', ids).order('aangemaakt_op')
        : Promise.resolve({ data: [], error: null }),
      acts.length
        ? db.from('inzet').select('activiteit_id, locatie_id, persoon_id, persoon:profielen!inzet_persoon_id_fkey(naam)').in('activiteit_id', acts).eq('functie', 'hi')
        : Promise.resolve({ data: [], error: null }),
    ])
    if (f.error || h.error) return setFout('Ophalen lukte niet: ' + (f.error || h.error)!.message)
    const focus = (f.data ?? []) as unknown as Focus[]
    const his = (h.data ?? []) as unknown as { activiteit_id: string; locatie_id: string; persoon_id: string; persoon: { naam: string } | null }[]

    const weken: Week[] = inzet
      .map((z) => {
        const fz = focus.filter((x) => x.inzet_id === z.id)
        const hi = his.find((x) => x.activiteit_id === z.activiteit_id && x.locatie_id === z.locatie_id)
        return {
          ...z,
          focus: fz,
          hi: hi ? { id: hi.persoon_id, naam: hi.persoon?.naam ?? 'Onbekend' } : null,
          afgesloten: fz.length > 0 && fz.every((x) => x.bevestigd_op),
          open: isOpen(z.activiteiten),
        }
      })
      .sort((a, b) => b.activiteiten.start.localeCompare(a.activiteiten.start))

    // Rollen van coaches en HI's, voor het label achter de naam
    const mensen = [...new Set(weken.flatMap((x) => [x.coach_id, x.hi?.id]).filter(Boolean) as string[])]
    const r = mensen.length ? await db.from('rollen').select('profiel_id, rol').in('profiel_id', mensen) : { data: [] }
    const rollen = new Map<string, string[]>()
    for (const x of (r.data ?? []) as { profiel_id: string; rol: string }[]) rollen.set(x.profiel_id, [...(rollen.get(x.profiel_id) ?? []), x.rol])

    const b4 = b.data as unknown as B4 | null
    if (b4) b4.stappen = [...(b4.stappen ?? [])].sort((x, y) => x.stap - y.stap)

    setFout('')
    setData({
      deelname: { id: dn.id, profiel_id: dn.profiel_id, naam: dn.profielen?.naam ?? 'Onbekend', traject: dn.traject_id },
      stand: new Map((s.data ?? []).map((x) => [x.cluster_id as string, x.stand as Stand])),
      mijlpalen: (m.data ?? []) as unknown as Mijlpaal[],
      weken,
      goOpen: new Set((g.data ?? []).map((x) => x.module_id as string)),
      b4,
      tijdlijn: (t.data ?? []) as Regel[],
      rollen,
    })
  }, [deelnameId])

  useEffect(() => {
    laden()
  }, [laden])

  return { data, fout, laden }
}

// De week die nu loopt (open), anders null
export const huidigeWeek = (t: TrajectData) => t.weken.find((w) => w.open) ?? null
// De eerstvolgende week in het rooster
export const volgendeWeek = (t: TrajectData) =>
  [...t.weken].reverse().find((w) => !w.open && w.activiteiten.start > vandaag()) ?? null

// Welke modules begeleidt de coach van deze week (codes A–D)?
export function useCoachModules(inzetId: string | null | undefined) {
  const [ids, setIds] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!inzetId || !supabase) return
    let weg = false
    supabase.rpc('modules_van_coach', { p_inzet: inzetId }).then(({ data }) => {
      if (!weg) setIds(new Set((data ?? []) as string[]))
    })
    return () => {
      weg = true
    }
  }, [inzetId])
  return inzetId ? ids : null
}
