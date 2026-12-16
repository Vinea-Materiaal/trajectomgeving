import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { INZET_VELDEN, TRAINER_MODULE, isOpen, type Ik, type Inzet, type Module, type Stand } from './lib/data'
import { LOGBOEK_VELDEN, sorteer, status, type Logboek } from './lib/cwo5'
import { ga } from './lib/route'
import { Balk } from './onderdelen'
import { Ubar } from './Cwo5'
import { StafTabs } from './Overzicht'

type TDeelname = {
  id: string
  profiel_id: string
  profielen: { naam: string } | null
  clusterstand: { cluster_id: string; stand: Stand }[]
  mijlpalen: { module_id: string; ingetrokken_op: string | null }[]
}

function useTrainerGegevens() {
  const [deelnames, setDeelnames] = useState<TDeelname[] | null>(null)
  const [inzet, setInzet] = useState<Inzet[]>([])
  const [logboeken, setLogboeken] = useState<Logboek[]>([])
  const [fout, setFout] = useState('')
  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, w, l] = await Promise.all([
        db.from('deelnames').select('id, profiel_id, profielen(naam), clusterstand(cluster_id, stand), mijlpalen(module_id, ingetrokken_op)').eq('traject_id', 'trainer'),
        db.from('inzet').select(INZET_VELDEN).eq('functie', 'tio'),
        db.from('cwo5_logboeken').select(LOGBOEK_VELDEN),
      ])
      const err = d.error || w.error || l.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      setDeelnames(((d.data ?? []) as unknown as TDeelname[]).sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setInzet((w.data ?? []) as unknown as Inzet[])
      setLogboeken(((l.data ?? []) as unknown as Logboek[]).map(sorteer))
    })()
  }, [])
  return { deelnames, inzet, logboeken, fout }
}

// Opleider: tabblad Trainers & CWO V
export function Trainers({ modules, filter }: { modules: Module[]; filter: string }) {
  const { deelnames, inzet, logboeken, fout } = useTrainerGegevens()
  const open = inzet.filter((x) => isOpen(x.activiteiten))
  const lbVan = (p: string) => logboeken.find((l) => l.profiel_id === p)
  const alleenCwo = logboeken.filter((l) => !(deelnames ?? []).some((d) => d.profiel_id === l.profiel_id))
  const behaald = (d: TDeelname) => ['A', 'B', 'D'].every((c) => d.mijlpalen.some((m) => !m.ingetrokken_op && modules.find((x) => x.id === m.module_id)?.code === c))
  const toonTio = filter === 'alle' || filter === 'tio'
  const tioRijen = (deelnames ?? []).filter((d) => filter !== 'cwo' || lbVan(d.profiel_id))
  return (
    <>
      <StafTabs actief="tio" />
      <h1 style={{ fontSize: 34 }}>Trainers &amp; CWO V</h1>
      <div className="muted">Traject van een trainer en het CWO V-traject · los van het kadertraject</div>
      <div className="lock" style={{ margin: '14px 0' }}>
        Kwalificatie trainer = module A (CWO V-diploma), B (PvB 4.1) en D (PvB 4.8). Module C hoort bij de inzet binnen Vinea. <b>CWO V is een eigen traject:</b>{' '}
        ook wie geen TiO is, kan eraan beginnen. Bij een TiO telt het mee voor module A.
      </div>
      <div className="chips">
        {[['alle', 'Alle'], ['tio', 'TiO'], ['cwo', 'CWO V']].map(([a, b]) => (
          <button key={a} className={filter === a ? 'on' : ''} onClick={() => ga(a === 'alle' ? '/trainers' : '/trainers?filter=' + a)}>{b}</button>
        ))}
      </div>
      {fout && <p className="melding">{fout}</p>}
      {deelnames === null && !fout && <p className="muted">Laden…</p>}
      <div className="rows">
        {(toonTio || filter === 'cwo') && tioRijen.map((d) => {
          const o = open.find((x) => x.persoon_id === d.profiel_id)
          const l = lbVan(d.profiel_id)
          return (
            <button className="row" key={d.id} onClick={() => ga('/traject/' + d.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{d.profielen?.naam ?? 'Onbekend'}</div>
                <div className="muted small">CWO V: {l ? status(l) : 'nog geen logboek'}</div>
                <div className="muted small">TiO{behaald(d) && <> · <b style={{ color: 'var(--ok)' }}>kwalificatie trainer</b></>}</div>
              </div>
              <div className="mods" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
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
                {o ? <>{o.activiteiten.naam}<div className="muted">begeleider {o.coach?.naam ?? 'nog niet toegewezen'}</div></> : <span className="muted">geen open moment</span>}
              </div>
              <div>
                {d.mijlpalen.filter((m) => !m.ingetrokken_op).map((m) => {
                  const mod = modules.find((x) => x.id === m.module_id)
                  return <span key={m.module_id}><span className="pill p-done">{mod ? TRAINER_MODULE[mod.code]?.mijl : 'afgerond'}</span> </span>
                })}
                {!d.mijlpalen.some((m) => !m.ingetrokken_op) && <span className="muted small">–</span>}
              </div>
            </button>
          )
        })}
        {filter !== 'tio' && alleenCwo.map((l) => (
          <button className="row" key={l.id} onClick={() => ga('/cwo5/' + l.id)}>
            <div>
              <div style={{ fontWeight: 600 }}>{l.eigenaar?.naam ?? 'Onbekend'}</div>
              <div className="muted small">CWO V · geen TiO</div>
            </div>
            <div><Ubar l={l} /></div>
            <div className="small muted">alleen het CWO V-logboek</div>
            <div><span className="pill p-busy">{status(l)}</span></div>
          </button>
        ))}
        {deelnames && !tioRijen.length && !alleenCwo.length && <div className="card muted">Nog geen trainers in opleiding of CWO V-logboeken.</div>}
      </div>
    </>
  )
}

// Trainer (I4): logboeken waar je op de lijst "mag aftekenen" staat, en TiO's die je nu begeleidt
export function AfTeTekenen({ ik }: { ik: Ik }) {
  const { logboeken, fout } = useTrainerGegevens()
  const lijst = logboeken.filter((l) => l.profiel_id !== ik.id && !l.intern_akkoord_op && l.aftekenaars.some((a) => a.profiel_id === ik.id))
  return (
    <>
      <h1 style={{ fontSize: 34 }}>Af te tekenen</h1>
      <div className="muted">CWO V-logboeken waarvoor een opleider jou heeft toegevoegd aan "mag aftekenen"</div>
      {fout && <p className="melding">{fout}</p>}
      <div className="rows" style={{ marginTop: 14 }}>
        {lijst.map((l) => {
          const w = l.dagdelen.filter((d) => !d.afgetekend_op && d.trainer_id === ik.id).length
          return (
            <button className="row" key={l.id} onClick={() => ga('/cwo5/' + l.id)} style={{ gridTemplateColumns: '1fr 1.4fr auto' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{l.eigenaar?.naam ?? 'Onbekend'}</div>
                <div className="muted small">opleider {l.opleider?.naam ?? ''}</div>
              </div>
              <div><Ubar l={l} /></div>
              <div>{w ? <span className="pill p-busy">{w} dagdeel{w === 1 ? '' : 'en'} wacht{w === 1 ? '' : 'en'} op jou</span> : <span className="pill p-off">niets af te tekenen</span>}</div>
            </button>
          )
        })}
        {!lijst.length && <div className="card muted">Je staat bij geen enkel open logboek op de lijst "mag aftekenen".</div>}
      </div>
      <BegeleidNu ik={ik} />
    </>
  )
}

// TiO's die ik nu begeleid (voor trainers en HI's)
export function BegeleidNu({ ik }: { ik: Ik }) {
  const [rijen, setRijen] = useState<{ d: string; naam: string; act: string }[]>([])
  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const w = await db.from('inzet').select(INZET_VELDEN + ', persoon:profielen!inzet_persoon_id_fkey(naam)').eq('functie', 'tio').eq('coach_id', ik.id)
      const open = ((w.data ?? []) as unknown as (Inzet & { persoon: { naam: string } | null })[]).filter((x) => isOpen(x.activiteiten))
      if (!open.length) return setRijen([])
      const d = await db.from('deelnames').select('id, profiel_id').eq('traject_id', 'trainer').in('profiel_id', open.map((x) => x.persoon_id))
      const ds = (d.data ?? []) as { id: string; profiel_id: string }[]
      setRijen(open.flatMap((x) => {
        const dn = ds.find((y) => y.profiel_id === x.persoon_id)
        return dn ? [{ d: dn.id, naam: x.persoon?.naam ?? 'Onbekend', act: x.activiteiten.naam }] : []
      }))
    })()
  }, [ik.id])
  if (!rijen.length) return null
  return (
    <>
      <h2 style={{ fontSize: 22, margin: '26px 0 10px' }}>Trainers in opleiding die je nu begeleidt</h2>
      <div className="rows">
        {rijen.map((r) => (
          <button key={r.d} className="row" style={{ gridTemplateColumns: '1fr 1fr' }} onClick={() => ga('/traject/' + r.d)}>
            <div>
              <div style={{ fontWeight: 600 }}>{r.naam}</div>
              <div className="muted small">TiO · <span style={{ color: 'var(--teald)', fontWeight: 600 }}>jij begeleidt</span></div>
            </div>
            <div className="small">{r.act}</div>
          </button>
        ))}
      </div>
    </>
  )
}
