import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { INZET_VELDEN, isOpen, type Ik, type Inzet, type Module, type Stand, type Weergave } from './lib/data'
import { ga } from './lib/route'
import { Balk } from './onderdelen'

type Deelname = {
  id: string
  profiel_id: string
  profielen: { naam: string } | null
  clusterstand: { cluster_id: string; stand: Stand }[]
  mijlpalen: { module_id: string; soort: 'afgerond' | 'go'; ingetrokken_op: string | null }[]
}

type Props = { ik: Ik; weergave: Weergave; modules: Module[] }

// Startscherm per rol. Kaderlid: meteen naar het eigen traject.
// Opleider en HI: de lijst met kaderleden (tellers en filters volgen in stap 5).
export default function Overzicht({ ik, weergave, modules }: Props) {
  const [deelnames, setDeelnames] = useState<Deelname[] | null>(null)
  const [weken, setWeken] = useState<Inzet[]>([])
  const [fout, setFout] = useState('')

  useEffect(() => {
    const db = supabase
    if (!db || weergave === 'beheer') return
    ;(async () => {
      const [d, w] = await Promise.all([
        db.from('deelnames').select('id, profiel_id, profielen(naam), clusterstand(cluster_id, stand), mijlpalen(module_id, soort, ingetrokken_op)').eq('traject_id', 'kader'),
        db.from('inzet').select(INZET_VELDEN).eq('functie', 'kader'),
      ])
      const err = d.error || w.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      const lijst = (d.data ?? []) as unknown as Deelname[]
      if (weergave === 'kaderlid') {
        const eigen = lijst.find((x) => x.profiel_id === ik.id)
        if (eigen) return window.location.replace('#/traject/' + eigen.id)
      }
      setDeelnames(
        lijst.filter((x) => x.profiel_id !== ik.id).sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')),
      )
      setWeken(((w.data ?? []) as unknown as Inzet[]).filter((x) => isOpen(x.activiteiten)))
    })()
  }, [ik.id, weergave])

  if (weergave === 'beheer')
    return (
      <>
        <h1 style={{ fontSize: 34 }}>Beheer</h1>
        <div className="card" style={{ marginTop: 14 }}>
          <p style={{ margin: 0 }}>Gebruikers, rollen en de inhoud van de trajecten beheer je voorlopig in Supabase (testproject).</p>
          <p className="muted small" style={{ margin: '6px 0 0' }}>Een beheerscherm in de site komt later.</p>
        </div>
      </>
    )

  if (weergave === 'kaderlid')
    return deelnames === null ? (
      fout ? <p className="melding">{fout}</p> : <p className="muted">Laden…</p>
    ) : (
      <div className="card">Je hebt nog geen kadertraject. De opleiders zetten het voor je klaar.</div>
    )

  const hi = weergave === 'hi'
  return (
    <>
      <h1 style={{ fontSize: 34 }}>{hi ? 'Kaderleden op jouw locatie' : 'Kaderleden'}</h1>
      <div className="muted" style={{ marginBottom: 16 }}>
        {hi ? 'Deze week op jouw locatie. Bij wie jij coach bent, voer je het eindgesprek.' : 'Traject van een kaderlid'}
      </div>
      {fout && <p className="melding">{fout}</p>}
      {deelnames === null && !fout && <p className="muted">Laden…</p>}
      <div className="rows">
        {deelnames?.map((d) => {
          const w = weken.find((x) => x.persoon_id === d.profiel_id)
          const ik_coach = w?.coach_id === ik.id
          const mp = d.mijlpalen.filter((m) => !m.ingetrokken_op)
          return (
            <button className="row" key={d.id} onClick={() => ga('/traject/' + d.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{d.profielen?.naam ?? 'Onbekend'}</div>
                {ik_coach && <div className="small" style={{ color: 'var(--teald)', fontWeight: 600 }}>jij begeleidt</div>}
              </div>
              <div className="mods">
                {modules.map((m) => {
                  const st = d.clusterstand.filter((c) => m.clusters.some((x) => x.id === c.cluster_id))
                  return (
                    <div key={m.id}>
                      <div className="l">{m.code}</div>
                      <Balk d={st.filter((c) => c.stand === 'beheerst').length} b={st.filter((c) => c.stand === 'mee_bezig').length} n={m.clusters.length} />
                    </div>
                  )
                })}
              </div>
              <div className="small">
                {w ? (
                  <>
                    {w.activiteiten.naam} · {w.locaties.naam}
                    <div className={ik_coach ? '' : 'muted'} style={ik_coach ? { color: 'var(--teald)', fontWeight: 600 } : undefined}>
                      coach {w.coach?.naam ?? 'nog niet gekozen'}
                    </div>
                  </>
                ) : (
                  <span className="muted">niet op kamp</span>
                )}
              </div>
              <div>
                {mp.map((m) => {
                  const mod = modules.find((x) => x.id === m.module_id)
                  return (
                    <span key={m.module_id} className={'pill ' + (m.soort === 'go' ? 'p-go' : 'p-done')} style={{ marginRight: 4 }}>
                      {m.soort === 'go' ? 'go ' + mod?.code : mod?.code + ' afgerond'}
                    </span>
                  )
                })}
              </div>
            </button>
          )
        })}
        {deelnames?.length === 0 && (
          <div className="card muted">
            {hi ? 'Er staan deze week geen kaderleden op jouw locatie, of de week is gesloten.' : 'Nog geen kaderleden in een traject.'}
          </div>
        )}
      </div>
    </>
  )
}
