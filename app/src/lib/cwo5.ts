import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

// CWO V-logboek (doortrainen niveau V): deel 1 intern (12 dagdelen van 3 uur), deel 2 extern (12 uur),
// daarna versturen naar het CWO en het diploma registreren. Geen pasnummer, geboortedatum of geboorteplaats.

export type Dagdeel = {
  id: string
  datum: string
  moment: string | null
  leervraag: string
  trainer_id: string
  afgetekend_op: string | null
  bewerkt_op: string | null
  trainer: { naam: string } | null
  af: { naam: string } | null
}
export type Extern = {
  id: string
  data: string
  trainers: string
  uitkomst: 'boven_niveau' | 'niet_afgetekend'
  terugkoppeling: string | null
  geregistreerd_op: string
  door: { naam: string } | null
}
export type Logboek = {
  id: string
  profiel_id: string
  opleider_id: string
  geopend_op: string
  intern_akkoord_op: string | null
  verstuurd_op: string | null
  diploma_op: string | null
  eigenaar: { naam: string } | null
  opleider: { naam: string } | null
  akk: { naam: string } | null
  aftekenaars: { profiel_id: string; profielen: { naam: string } | null }[]
  dagdelen: Dagdeel[]
  extern: Extern[]
}

export const LOGBOEK_VELDEN =
  'id, profiel_id, opleider_id, geopend_op, intern_akkoord_op, verstuurd_op, diploma_op, ' +
  'eigenaar:profielen!cwo5_logboeken_profiel_id_fkey(naam), opleider:profielen!cwo5_logboeken_opleider_id_fkey(naam), ' +
  'akk:profielen!cwo5_logboeken_intern_akkoord_door_fkey(naam), ' +
  'aftekenaars:cwo5_aftekenaars(profiel_id, profielen(naam)), ' +
  'dagdelen:cwo5_dagdelen(id, datum, moment, leervraag, trainer_id, afgetekend_op, bewerkt_op, trainer:profielen!cwo5_dagdelen_trainer_id_fkey(naam), af:profielen!cwo5_dagdelen_afgetekend_door_fkey(naam)), ' +
  'extern:cwo5_extern(id, data, trainers, uitkomst, terugkoppeling, geregistreerd_op, door:profielen!cwo5_extern_geregistreerd_door_fkey(naam))'

export function sorteer(l: Logboek): Logboek {
  return {
    ...l,
    dagdelen: [...(l.dagdelen ?? [])].sort((a, b) => a.datum.localeCompare(b.datum) || (a.afgetekend_op ?? '~').localeCompare(b.afgetekend_op ?? '~')),
    extern: [...(l.extern ?? [])].sort((a, b) => a.geregistreerd_op.localeCompare(b.geregistreerd_op)),
  }
}

export const afgetekend = (l: Logboek) => l.dagdelen.filter((d) => d.afgetekend_op).length
export const externOk = (l: Logboek) => l.extern.some((x) => x.uitkomst === 'boven_niveau')

// Stand in woorden, zoals in de demo
export function status(l: Logboek): string {
  if (l.diploma_op) return 'CWO V-diploma geregistreerd'
  if (l.verstuurd_op) return 'logboek verstuurd naar CWO'
  if (externOk(l)) return 'externe training afgetekend · nog versturen'
  if (l.intern_akkoord_op) return l.extern.length ? 'extern niet afgetekend · opnieuw plannen' : '36 uur intern klaar · externe training plannen'
  return afgetekend(l) * 3 + '/36 uur intern'
}

// Eén logboek ophalen: op id, of het logboek van een persoon
export function useLogboek(sleutel: { id?: string | null; profiel?: string | null }) {
  const [logboek, setLogboek] = useState<Logboek | null | undefined>(undefined)
  const [fout, setFout] = useState('')
  const laden = useCallback(async () => {
    if (!supabase || (!sleutel.id && !sleutel.profiel)) return
    let q = supabase.from('cwo5_logboeken').select(LOGBOEK_VELDEN)
    q = sleutel.id ? q.eq('id', sleutel.id) : q.eq('profiel_id', sleutel.profiel!)
    const { data, error } = await q.maybeSingle()
    if (error) return setFout(error.message)
    setFout('')
    setLogboek(data ? sorteer(data as unknown as Logboek) : null)
  }, [sleutel.id, sleutel.profiel])
  useEffect(() => {
    laden()
  }, [laden])
  return { logboek, fout, laden }
}
