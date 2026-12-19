import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { type Ik, type Module } from './lib/data'
import { ga, onthoud, type MijnTraject } from './lib/route'
import { trajectProcent, type ModuleStatus } from './lib/traject'
import { afgetekend, type Logboek, LOGBOEK_VELDEN, sorteer } from './lib/cwo5'
import Traject from './Traject'
import { Cwo5Pagina } from './Cwo5'
import { HiTraject } from './Hi'

// Iemand kan meer trajecten tegelijk volgen (bijv. kaderlid én TiO, met een CWO C-logboek).
// Op "Mijn traject" staat daarom altijd dezelfde knoppenrij; volg je een traject niet, dan zie je alleen een melding.
// Bij een ander zie je dezelfde knoppenrij, maar alleen met de trajecten die jij mag zien.

const NAAM: Record<MijnTraject, string> = { kader: 'Kadertraject', trainer: 'Trainerstraject', cwo: 'CWO C', hi: 'HI-traject' }
const NIET: Record<MijnTraject, string> = {
  kader: 'Je volgt nog geen kadertraject.',
  trainer: 'Je volgt nog geen trainerstraject.',
  cwo: 'Je volgt nog geen CWO C-traject.',
  hi: 'Je hebt nog geen HI-traject.',
}

type Eigen = { deelnames: Partial<Record<'kader' | 'trainer' | 'hi', string>>; procent: Partial<Record<MijnTraject, number>>; logboek: Logboek | null }

function useEigen(ik: Ik, versie: string) {
  const [eigen, setEigen] = useState<Eigen | null>(null)
  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, l] = await Promise.all([
        db.from('deelnames').select('id, traject_id').eq('profiel_id', ik.id),
        db.from('cwo5_logboeken').select(LOGBOEK_VELDEN).eq('profiel_id', ik.id).maybeSingle(),
      ])
      const deelnames: Eigen['deelnames'] = {}
      for (const x of (d.data ?? []) as { id: string; traject_id: 'kader' | 'trainer' | 'hi' }[]) deelnames[x.traject_id] = x.id
      const procent: Eigen['procent'] = {}
      for (const t of ['kader', 'trainer'] as const) {
        if (!deelnames[t]) continue
        const s = await db.rpc('module_status', { p_deelname: deelnames[t] })
        procent[t] = trajectProcent((s.data ?? []) as ModuleStatus[])
      }
      const logboek = l.data ? sorteer(l.data as unknown as Logboek) : null
      if (logboek) procent.cwo = logboek.diploma_op ? 100 : Math.round((Math.min(afgetekend(logboek), 12) / 12) * 75 + (logboek.verstuurd_op ? 25 : 0))
      setEigen({ deelnames, procent, logboek })
    })()
  }, [ik.id, versie])
  return eigen
}

// Pagina "Mijn traject": knoppenrij en het gekozen traject
export function MijnTrajectPagina({ ik, traject, tab, kModules, tModules, hModules }: {
  ik: Ik; traject: MijnTraject | null; tab: string; kModules: Module[]; tModules: Module[]; hModules: Module[]
}) {
  // Opnieuw ophalen bij een ander traject of tabblad, zodat de percentages bijblijven
  const eigen = useEigen(ik, (traject ?? '') + tab)
  const knoppen: MijnTraject[] = ['kader', 'trainer', 'cwo', ...(ik.hi ? ['hi' as const] : [])]

  // Zonder keuze: de laatste keuze, anders het eerste traject dat je volgt
  useEffect(() => {
    if (traject || !eigen) return
    const heeft = (t: MijnTraject) => (t === 'cwo' ? !!eigen.logboek : !!eigen.deelnames[t])
    const vorige = onthoud('mijn') as MijnTraject | null
    const keuze = vorige && knoppen.includes(vorige) && heeft(vorige) ? vorige : knoppen.find(heeft) ?? (ik.rollen.includes('kaderlid') ? 'kader' : ik.rollen.includes('tio') ? 'trainer' : 'cwo')
    window.location.replace('#/mijn/' + keuze)
  }, [traject, eigen]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (traject) onthoud('mijn', traject)
  }, [traject])

  if (!eigen || !traject) return <p className="muted">Laden…</p>
  const heeft = (t: MijnTraject) => (t === 'cwo' ? !!eigen.logboek : !!eigen.deelnames[t])

  return (
    <>
      <div className="trajkeuze" role="tablist" aria-label="Mijn trajecten">
        {knoppen.map((t) => (
          <button key={t} role="tab" aria-selected={traject === t} className={(traject === t ? 'on' : '') + (heeft(t) ? '' : ' niet')} onClick={() => ga('/mijn/' + t)}>
            <span>{NAAM[t]}</span>
            {heeft(t) && eigen.procent[t] !== undefined && <span className="pct">{eigen.procent[t]}%</span>}
            {!heeft(t) && <span className="pct">{alAchter(ik, t) ? '✓' : '–'}</span>}
          </button>
        ))}
        {traject !== 'cwo' && <a className="small" href={'#/uitleg/' + traject} style={{ alignSelf: 'center', marginLeft: 4 }}>ⓘ Over dit traject</a>}
      </div>
      {traject === 'cwo' ? (
        <>
          {!eigen.logboek && <div className="lock" style={{ marginBottom: 12 }}><b>{NIET.cwo}</b> Iedereen kan aan CWO C beginnen: open hieronder je logboek als je gaat doortrainen.</div>}
          <Cwo5Pagina ik={ik} logboekId={null} />
        </>
      ) : !heeft(traject) ? (
        <div className="card">{alAchter(ik, traject) ? <><b>{alAchter(ik, traject)}</b> <Uitleg ik={ik} traject={traject} /></> : <><b>{NIET[traject]}</b> <Uitleg ik={ik} traject={traject} /></>}</div>
      ) : traject === 'hi' ? (
        <HiTraject ik={ik} deelnameId={eigen.deelnames.hi!} modules={hModules} />
      ) : (
        <Traject deelname={eigen.deelnames[traject]!} tab={tab} ik={ik} kModules={kModules} tModules={tModules} basis={'/mijn/' + traject} />
      )}
    </>
  )
}


// Een HI heeft het kaderwerk al achter de rug, een trainer de route naar trainer (zonder nep-afrondingen in de data).
// HI's die in de overgangsfase nog modules doen, krijgen er de functie kaderlid bij; dan staat hun traject er gewoon.
function alAchter(ik: Ik, t: MijnTraject): string | null {
  if (t === 'kader' && ik.hi) return 'Als HI heb je het kaderwerk al achter de rug.'
  if (t === 'trainer' && ik.trainer) return 'Als trainer heb je deze route al afgerond.'
  return null
}

// Waarom staat er geen traject? Een begeleidersfunctie (HI, trainer) is iets anders dan zelf een traject volgen.
function Uitleg({ ik, traject }: { ik: Ik; traject: MijnTraject }) {
  if (traject === 'hi') return <>Het HI-traject krijg je met de functie HI.</>
  if (traject === 'kader' && (ik.hi || ik.opleider))
    return <>{ik.hi ? <>Je eigen ontwikkeling staat in je <a href="#/mijn/hi">HI-traject</a>. </> : null}De kaderleden die je begeleidt, vind je onder <a href="#/deelnemers?groep=kader">Deelnemers</a>.</>
  if (traject === 'trainer' && (ik.trainer || ik.opleider))
    return <>{ik.trainer ? null : <>Het trainerstraject is voor trainers in opleiding (TiO). </>}De TiO's die je begeleidt, vind je onder <a href="#/deelnemers?groep=tio">Deelnemers</a>.</>
  return <>Wil je eraan beginnen? Bespreek het met een opleider; die zet het voor je klaar.</>
}
