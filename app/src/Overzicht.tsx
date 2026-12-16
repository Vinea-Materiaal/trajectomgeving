import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { TRAINER_MODULE, dag, isStaf, type Ik, type Module } from './lib/data'
import { ga } from './lib/route'
import { balkVan, type Info, type ModuleStatus } from './lib/traject'
import { LOGBOEK_VELDEN, sorteer, status as cwoStatus, type Logboek } from './lib/cwo5'
import { Balk } from './onderdelen'
import { Ubar } from './Cwo5'

type Deelname = { id: string; profiel_id: string; traject_id: 'kader' | 'trainer' | 'hi'; profielen: { naam: string } | null }

type Props = { ik: Ik; kModules: Module[]; tModules: Module[]; filter: string }

const plusDagen = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Startscherm. Zonder begeleidersfunctie: meteen naar het eigen traject.
// Met een of meer begeleidersfuncties: iedereen die je mag zien, in één lijst, met filters.
export default function Overzicht({ ik, kModules, tModules, filter }: Props) {
  const [deelnames, setDeelnames] = useState<Deelname[] | null>(null)
  const [status, setStatus] = useState<ModuleStatus[]>([])
  const [info, setInfo] = useState<Map<string, Info>>(new Map())
  const [logboeken, setLogboeken] = useState<Logboek[]>([])
  const [zoek, setZoek] = useState('')
  const [hiEigen, setHiEigen] = useState<string | null>(null)
  const [fout, setFout] = useState('')
  const staf = isStaf(ik)

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, s, i, l] = await Promise.all([
        db.from('deelnames').select('id, profiel_id, traject_id, profielen(naam)'),
        db.rpc('module_status'),
        db.rpc('deelname_info'),
        ik.trainer || ik.opleider ? db.from('cwo5_logboeken').select(LOGBOEK_VELDEN) : Promise.resolve({ data: [], error: null }),
      ])
      const err = d.error || s.error || i.error || l.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      const alle = (d.data ?? []) as unknown as Deelname[]
      const hiEigen = alle.find((x) => x.traject_id === 'hi' && x.profiel_id === ik.id)
      setHiEigen(hiEigen?.id ?? null)
      // Het HI-traject staat op een eigen pagina (HI's)
      const lijst = alle.filter((x) => x.traject_id !== 'hi')
      if (!staf) {
        const eigen = lijst.find((x) => x.traject_id === 'kader') ?? lijst.find((x) => x.traject_id === 'trainer')
        if (eigen) return window.location.replace('#/traject/' + eigen.id)
        return window.location.replace('#/cwo5')
      }
      setDeelnames(lijst.sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setStatus((s.data ?? []) as ModuleStatus[])
      setInfo(new Map(((i.data ?? []) as Info[]).map((x) => [x.deelname_id, x])))
      setLogboeken(((l.data ?? []) as unknown as Logboek[]).map(sorteer))
    })()
  }, [ik.id, ik.trainer, ik.opleider, staf])

  if (fout) return <p className="melding">{fout}</p>
  if (deelnames === null) return <p className="muted">Laden…</p>

  if (!staf)
    return (
      <div className="card">
        <p style={{ marginTop: 0 }}>Je hebt nog geen traject. Een opleider zet het voor je klaar.</p>
        <button className="btn" onClick={() => ga('/cwo5')}>Naar mijn CWO C-logboek</button>
      </div>
    )

  const eigen = deelnames.filter((d) => d.profiel_id === ik.id)
  const anderen = deelnames.filter((d) => d.profiel_id !== ik.id)
  const st = (d: string, m: string) => status.find((x) => x.deelname_id === d && x.module_id === m)
  const lbVan = (p: string) => logboeken.find((l) => l.profiel_id === p)
  const alleenCwo = logboeken.filter((l) => l.profiel_id !== ik.id && !deelnames.some((d) => d.profiel_id === l.profiel_id && d.traject_id === 'trainer'))
  const week = plusDagen(-7)
  const actief = (d: Deelname) => (info.get(d.id)?.laatste_activiteit ?? '') >= week
  const wacht = (d: Deelname) => (info.get(d.id)?.niet_bevestigd ?? 0) > 0
  const go = (d: Deelname) => (info.get(d.id)?.go_gevraagd ?? 0) > 0
  // Dagdelen die op aftekenen wachten: voor een trainer de dagdelen die hij gaf, voor een opleider alle
  const wachtAf = (l: Logboek | undefined) => (l ? l.dagdelen.filter((x) => !x.afgetekend_op && (ik.opleider || x.trainer_id === ik.id)).length : 0)
  const nAf = logboeken.filter((l) => l.profiel_id !== ik.id).reduce((n, l) => n + wachtAf(l), 0)

  const z = zoek.trim().toLowerCase()
  const naamPast = (n: string | undefined | null) => !z || (n ?? '').toLowerCase().includes(z)
  const rijen = anderen.filter((d) => {
    if (!naamPast(d.profielen?.naam)) return false
    switch (filter) {
      case 'kader': return d.traject_id === 'kader'
      case 'tio': return d.traject_id === 'trainer'
      case 'cwo': return d.traject_id === 'trainer' && !!lbVan(d.profiel_id)
      case 'wacht': return wacht(d)
      case 'go': return go(d)
      case 'actief': return actief(d)
      case 'aftekenen': return d.traject_id === 'trainer' && wachtAf(lbVan(d.profiel_id)) > 0
      default: return true
    }
  })
  const cwoRijen = filter === 'alle' || filter === 'cwo' || filter === 'aftekenen'
    ? alleenCwo.filter((l) => naamPast(l.eigenaar?.naam) && (filter !== 'aftekenen' || wachtAf(l) > 0))
    : []

  const heeftKader = anderen.some((d) => d.traject_id === 'kader')
  const heeftTio = anderen.some((d) => d.traject_id === 'trainer')
  const filters: [string, string][] = [
    ['alle', 'Alle'],
    ...(heeftKader ? [['kader', 'Kaderleden'] as [string, string]] : []),
    ...(heeftTio ? [['tio', "TiO's"] as [string, string]] : []),
    ...(logboeken.length ? [['cwo', 'CWO C'] as [string, string], ['aftekenen', 'Af te tekenen'] as [string, string]] : []),
    ['actief', 'Nu actief'],
    ['wacht', 'Wacht op bevestiging'],
    ['go', 'Go-gesprek gevraagd'],
  ]

  const kpi = (n: number, k: string, sub: string, doel: string, kleur?: string) => (
    <button className="card kpi kb" onClick={() => ga(doel)}>
      <div className="n" style={kleur && n ? { color: kleur } : undefined}>{n}</div>
      <div className="k">{k}</div>
      {sub && <div className="sub">{sub}</div>}
    </button>
  )

  return (
    <>
      <h1 style={{ fontSize: 34 }}>Overzicht</h1>
      <div className="muted">
        Iedereen die je mag zien{ik.hi && !ik.opleider ? ': alle kaderleden' : ''}. Wie wie begeleidt, spreken de opleiders vooraf af; dat staat niet in de site.
      </div>

      {(eigen.length > 0 || hiEigen) && (
        <div className="rows" style={{ marginTop: 14 }}>
          {hiEigen && (
            <button className="row" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => ga('/hi/' + hiEigen)}>
              <div>
                <div style={{ fontWeight: 600 }}>Mijn HI-traject</div>
                <div className="muted small">Traject van een hoofdinstructeur · zelfscan en reflecties</div>
              </div>
              <span className="pill p-go">openen</span>
            </button>
          )}
          {eigen.map((d) => (
            <button key={d.id} className="row" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => ga('/traject/' + d.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>Mijn traject</div>
                <div className="muted small">{d.traject_id === 'kader' ? 'Traject van een kaderlid' : 'Traject van een trainer'}</div>
              </div>
              <span className="pill p-go">openen</span>
            </button>
          ))}
        </div>
      )}

      <div className="kpis">
        {kpi(anderen.filter(actief).length, 'nu actief', 'iets vastgelegd in de laatste 7 dagen', '/?filter=actief')}
        {kpi(anderen.filter(wacht).length, 'wachten op bevestiging', 'stand zelf gezet, nog niet bevestigd', '/?filter=wacht', 'var(--w)')}
        {kpi(anderen.filter(go).length, 'go-gesprek gevraagd', 'door kaderleden', '/?filter=go', 'var(--teald)')}
        {(ik.trainer || ik.opleider) && kpi(nAf, ik.opleider ? 'dagdelen wachten op aftekenen' : 'dagdelen wachten op jou', 'CWO C-logboeken', '/?filter=aftekenen', 'var(--w)')}
      </div>
      <div className="muted small" style={{ margin: '-6px 0 12px' }}>
        In traject: {anderen.filter((d) => d.traject_id === 'kader').length} kaderleden · {anderen.filter((d) => d.traject_id === 'trainer').length} TiO's
        {logboeken.length ? ' · ' + logboeken.length + ' met een CWO C-logboek' : ''}
      </div>
      <div className="inl" style={{ margin: '0 0 6px', maxWidth: 360 }}>
        <input value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek op naam" aria-label="Zoek op naam" />
      </div>
      <div className="chips">
        {filters.map(([a, b]) => (
          <button key={a} className={filter === a ? 'on' : ''} onClick={() => ga(a === 'alle' ? '/' : '/?filter=' + a)}>
            {b}
          </button>
        ))}
      </div>

      <div className="rows">
        {rijen.map((d) => {
          const mods = d.traject_id === 'kader' ? kModules : tModules
          const i = info.get(d.id)
          const l = d.traject_id === 'trainer' ? lbVan(d.profiel_id) : undefined
          return (
            <button className="row" key={d.id} onClick={() => ga('/traject/' + d.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{d.profielen?.naam ?? 'Onbekend'}</div>
                <div className="muted small">{d.traject_id === 'kader' ? 'Kaderlid' : 'TiO'}</div>
                {l && <div className="muted small">CWO C: {cwoStatus(l)}</div>}
              </div>
              <div className="mods" style={d.traject_id === 'trainer' ? { gridTemplateColumns: 'repeat(4,1fr)' } : undefined}>
                {mods.map((m) => (
                  <div key={m.id}>
                    <div className="l">{m.code}</div>
                    <Balk {...balkVan(st(d.id, m.id))} />
                  </div>
                ))}
              </div>
              <div className="small">
                {i?.laatst_door ? (
                  <>
                    Laatst begeleid door {i.laatst_door}
                    {i.laatst_functie ? ' · ' + i.laatst_functie : ''}
                    <div className="muted">{dag(i.laatst_op!)}</div>
                  </>
                ) : (
                  <span className="muted">nog niet begeleid</span>
                )}
              </div>
              <div>
                {(i?.niet_bevestigd ?? 0) > 0 && <><span className="pill p-busy">{i!.niet_bevestigd} niet bevestigd</span> </>}
                {wachtAf(l) > 0 && <><span className="pill p-busy">{wachtAf(l)} dagdeel {ik.opleider ? 'af te tekenen' : 'wacht op jou'}</span> </>}
                {mods.map((m) => {
                  const s = st(d.id, m.id)
                  if (s?.acties.includes('go_gevraagd')) return <span key={m.id}><span className="pill p-go">go-gesprek {m.code} gevraagd</span> </span>
                  if (s?.status !== 'afgerond') return null
                  const tekst = d.traject_id === 'trainer' ? TRAINER_MODULE[m.code]?.mijl ?? m.code + ' afgerond' : s.mijlpaal_soort === 'go' ? m.code + ' afgerond (go)' : m.code + ' afgerond'
                  return <span key={m.id}><span className={'pill ' + (s.mijlpaal_soort === 'go' ? 'p-go' : 'p-done')}>{tekst}</span> </span>
                })}
              </div>
            </button>
          )
        })}
        {cwoRijen.map((l) => (
          <button className="row" key={l.id} onClick={() => ga('/cwo5/' + l.id)}>
            <div>
              <div style={{ fontWeight: 600 }}>{l.eigenaar?.naam ?? 'Onbekend'}</div>
              <div className="muted small">CWO C · geen TiO</div>
            </div>
            <div><Ubar l={l} /></div>
            <div className="small muted">alleen het CWO C-logboek</div>
            <div>
              <span className="pill p-off">{cwoStatus(l)}</span>{' '}
              {wachtAf(l) > 0 && <span className="pill p-busy">{wachtAf(l)} dagdeel {ik.opleider ? 'af te tekenen' : 'wacht op jou'}</span>}
            </div>
          </button>
        ))}
        {!rijen.length && !cwoRijen.length && <div className="card muted">Niemand in deze selectie.</div>}
      </div>
    </>
  )
}
