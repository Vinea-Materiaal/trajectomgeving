import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { INZET_VELDEN, STAND, datum, isOpen, type Ik, type Inzet, type Module, type Stand, type Weergave } from './lib/data'
import { ga, type Route } from './lib/route'
import Week from './Week'

type Mijlpaal = { id: string; module_id: string; soort: 'afgerond' | 'go'; op: string; ingetrokken_op: string | null; door_p: { naam: string } | null }

type Deelname = { id: string; profiel_id: string; naam: string }
type Props = { route: Exclude<Route, { scherm: 'start' }>; ik: Ik; weergave: Weergave; modules: Module[] }

// Haalt het traject op dat in het adres staat. Mag je het niet zien, dan geeft de database niets terug.
export default function Traject({ route, ik, weergave, modules }: Props) {
  const [deelname, setDeelname] = useState<Deelname | null | undefined>(undefined)
  useEffect(() => {
    supabase
      ?.from('deelnames')
      .select('id, profiel_id, profielen(naam)')
      .eq('id', route.deelname)
      .maybeSingle()
      .then(({ data }) => {
        const d = data as unknown as { id: string; profiel_id: string; profielen: { naam: string } | null } | null
        setDeelname(d ? { id: d.id, profiel_id: d.profiel_id, naam: d.profielen?.naam ?? 'Onbekend' } : null)
      })
  }, [route.deelname])

  if (deelname === undefined) return <p className="muted">Laden…</p>
  if (deelname === null)
    return (
      <>
        <button className="link" onClick={() => ga('/')}>‹ Terug</button>
        <div className="card">Dit traject kun je (nu) niet inzien. Een coach of HI ziet een traject alleen zolang de week open is.</div>
      </>
    )
  return <TrajectScherm key={deelname.id} deelname={deelname} ik={ik} weergave={weergave} modules={modules} week={route.scherm === 'week' ? route.inzet : null} />
}

// Het traject van één kaderlid: weken en stand per cluster.
function TrajectScherm({ deelname, ik, weergave, modules, week }: { deelname: Deelname; ik: Ik; weergave: Weergave; modules: Module[]; week: string | null }) {
  const [stand, setStand] = useState<Map<string, Stand>>(new Map())
  const [mijlpalen, setMijlpalen] = useState<Mijlpaal[]>([])
  const [weken, setWeken] = useState<Inzet[]>([])
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [fout, setFout] = useState('')
  const zelf = deelname.profiel_id === ik.id

  const laden = useCallback(async () => {
    const db = supabase
    if (!db) return
    const [s, m, w] = await Promise.all([
      db.from('clusterstand').select('cluster_id, stand').eq('deelname_id', deelname.id),
      db.from('mijlpalen').select('id, module_id, soort, op, ingetrokken_op, door_p:profielen!mijlpalen_door_fkey(naam)').eq('deelname_id', deelname.id).is('ingetrokken_op', null),
      db.from('inzet').select(INZET_VELDEN).eq('persoon_id', deelname.profiel_id).eq('functie', 'kader'),
    ])
    const err = s.error || m.error || w.error
    if (err) return setFout('Ophalen lukte niet: ' + err.message)
    setStand(new Map((s.data ?? []).map((x) => [x.cluster_id as string, x.stand as Stand])))
    setMijlpalen((m.data ?? []) as unknown as Mijlpaal[])
    const ws = (w.data ?? []) as unknown as Inzet[]
    ws.sort((a, b) => b.activiteiten.start.localeCompare(a.activiteiten.start))
    setWeken(ws)
  }, [deelname.id, deelname.profiel_id])

  useEffect(() => {
    laden()
  }, [laden])

  // Mag ik (in de app) een module afronden? De database controleert het nogmaals.
  const coachNu = weken.some((w) => w.coach_id === ik.id && isOpen(w.activiteiten))
  const magAfsluiten = (m: Module) => (m.afsluiting === 'coach' ? ik.opleider || coachNu : m.afsluiting === 'go' ? ik.opleider : false)

  async function afsluiten(m: Module) {
    const tekst = m.afsluiting === 'go' ? `Go geven op module ${m.code} voor ${deelname.naam}?` : `Module ${m.code} afronden voor ${deelname.naam}? Dat kan ook als niet alle clusters op "beheerst" staan.`
    if (!window.confirm(tekst)) return
    const { error } = await supabase!.rpc('sluit_module_af', { p_deelname: deelname.id, p_module: m.id })
    if (error) return setFout(error.message)
    laden()
  }

  async function intrekken(mp: Mijlpaal) {
    if (!window.confirm('Deze mijlpaal intrekken?')) return
    const { error } = await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: mp.id })
    if (error) return setFout(error.message)
    laden()
  }

  const gekozenWeek = weken.find((w) => w.id === week)
  if (gekozenWeek)
    return (
      <Week
        inzet={gekozenWeek}
        deelnaam={deelname.naam}
        zelfVan={zelf}
        ik={ik}
        modules={modules}
        terug={() => ga('/traject/' + deelname.id)}
      />
    )

  return (
    <div>
      {weergave !== 'kaderlid' && (
        <button className="link" onClick={() => ga('/')}>
          ‹ {weergave === 'hi' ? 'Mijn kaderleden' : 'Alle kaderleden'}
        </button>
      )}
      <h2 className="titel">{zelf ? 'Mijn traject' : deelname.naam}</h2>
      <div className="muted small">Traject van een kaderlid</div>
      {fout && <p className="fout">{fout}</p>}

      <h3>Weken</h3>
      {!weken.length && <div className="kaart muted">Nog geen weken ingepland.</div>}
      {weken.map((w) => {
        const o = isOpen(w.activiteiten)
        return (
          <button className="kaart rij klikbaar" key={w.id} onClick={() => ga('/traject/' + deelname.id + '/week/' + w.id)}>
            <span>
              <b>{w.activiteiten.naam}</b> · {w.locaties.naam}
              <span className="muted klein blok">
                {datum(w.activiteiten.start)} – {datum(w.activiteiten.eind)} · coach {w.coach?.naam ?? 'nog niet gekozen'}
              </span>
            </span>
            <span className={'pil ' + (o ? 'open' : 'dicht')}>{o ? 'open t/m ' + datum(w.activiteiten.open_tot, true) : 'gesloten'}</span>
          </button>
        )
      })}

      <h3>{zelf ? 'Waar sta ik?' : 'Waar staat het kaderlid?'}</h3>
      <p className="muted klein">Per cluster zie je de stand. De indicatoren zijn houvast voor het gesprek, geen afvinklijst.</p>
      {modules.map((m) => {
        const mp = mijlpalen.find((x) => x.module_id === m.id)
        const n = m.clusters.filter((c) => stand.get(c.id) === 'beheerst').length
        return (
          <div className="kaart" key={m.id}>
            <button className="rij" onClick={() => setOpen((o) => ({ ...o, [m.id]: !o[m.id] }))} aria-expanded={!!open[m.id]}>
              <span>
                <span className="code">{m.code}</span> <b>{m.naam}</b>
              </span>
              <span className="muted">
                {mp ? <span className="pil open">{mp.soort === 'go' ? 'go gegeven' : 'afgerond'} {datum(mp.op)}</span> : `${n}/${m.clusters.length}`} {open[m.id] ? '▴' : '▾'}
              </span>
            </button>
            {open[m.id] && (
              <div className="module">
                <ul>
                  {m.clusters.map((c) => {
                    const s = stand.get(c.id) ?? 'nog_niet'
                    return (
                      <li key={c.id}>
                        <span>{c.naam}</span>
                        <span className={'stand ' + s}>{STAND[s]}</span>
                      </li>
                    )
                  })}
                </ul>
                {m.afsluiting === 'stappen' && <p className="muted klein">Beoordelaar 4 werkt met aanmelden, een start-go en vier stappen. Dat deel volgt later.</p>}
                <div className="acties">
                  {!mp && magAfsluiten(m) && (
                    <button className="knop klein" onClick={() => afsluiten(m)}>
                      {m.afsluiting === 'go' ? 'Go geven' : 'Module afronden'}
                    </button>
                  )}
                  {mp && ik.opleider && (
                    <button className="link klein" onClick={() => intrekken(mp)}>
                      Intrekken
                    </button>
                  )}
                  {mp && <span className="muted klein">door {mp.door_p?.naam ?? 'onbekend'}</span>}
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
