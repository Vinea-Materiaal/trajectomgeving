import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { TRAINER_MODULE, dag, geslaagd, goOpen, type Ik, type Module } from './lib/data'
import { ga, type Groep } from './lib/route'
import { balkVan, type Info, type ModuleStatus } from './lib/traject'
import { LOGBOEK_VELDEN, sorteer, status as cwoStatus, type Logboek } from './lib/cwo5'
import { Balk } from './onderdelen'
import { OpenenVoor, Ubar } from './Cwo5'
import { HiOverzicht } from './Hi'

type Deelname = { id: string; profiel_id: string; traject_id: 'kader' | 'trainer' | 'hi'; profielen: { naam: string } | null }

type Props = { ik: Ik; kModules: Module[]; tModules: Module[]; hModules: Module[]; groep: Groep | null; filter: string }

const plusDagen = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const GROEPNAAM: Record<Groep, string> = { kader: 'Kaderleden', tio: "TiO's", cwo: 'CWO C', hi: "HI's" }

// Welke groepen mag iemand zien? (De database bepaalt wat er echt in staat.)
const groepenVan = (ik: Ik): Groep[] => [
  ...(ik.hi || ik.opleider ? ['kader' as const] : []),
  ...(ik.trainer || ik.opleider ? ['tio' as const, 'cwo' as const] : []),
  ...(ik.hi || ik.opleider ? ['hi' as const] : []),
]

// Deelnemers: iedereen die je begeleidt, per groep (dezelfde knoppenrij als bij Mijn traject).
// Bovenaan wat er op jou wacht. Wie wie begeleidt, spreken de opleiders vooraf af; dat staat niet in de site.
export default function Deelnemers({ ik, kModules, tModules, hModules, groep: gekozen, filter }: Props) {
  const [deelnames, setDeelnames] = useState<Deelname[] | null>(null)
  const [status, setStatus] = useState<ModuleStatus[]>([])
  const [info, setInfo] = useState<Map<string, Info>>(new Map())
  const [logboeken, setLogboeken] = useState<Logboek[]>([])
  const [zoek, setZoek] = useState('')
  const [fout, setFout] = useState('')
  const groepen = groepenVan(ik)
  const groep = gekozen && groepen.includes(gekozen) ? gekozen : groepen[0]

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, s, i, l] = await Promise.all([
        db.from('deelnames').select('id, profiel_id, traject_id, profielen(naam)').neq('profiel_id', ik.id),
        db.rpc('module_status'),
        db.rpc('deelname_info'),
        ik.trainer || ik.opleider ? db.from('cwo5_logboeken').select(LOGBOEK_VELDEN).neq('profiel_id', ik.id) : Promise.resolve({ data: [], error: null }),
      ])
      const err = d.error || s.error || i.error || l.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      setDeelnames(((d.data ?? []) as unknown as Deelname[]).sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setStatus((s.data ?? []) as ModuleStatus[])
      setInfo(new Map(((i.data ?? []) as Info[]).map((x) => [x.deelname_id, x])))
      setLogboeken(((l.data ?? []) as unknown as Logboek[]).map(sorteer).sort((a, b) => (a.eigenaar?.naam ?? '').localeCompare(b.eigenaar?.naam ?? '')))
    })()
  }, [ik.id, ik.trainer, ik.opleider])

  if (!groep) return <div className="card">Je begeleidt (nog) niemand. Je eigen trajecten staan onder Mijn traject.</div>
  if (fout) return <p className="melding">{fout}</p>
  if (deelnames === null) return <p className="muted">Laden…</p>

  const st = (d: string, m: string) => status.find((x) => x.deelname_id === d && x.module_id === m)
  const lbVan = (p: string) => logboeken.find((l) => l.profiel_id === p)
  const week = plusDagen(-7)
  const actief = (d: Deelname) => (info.get(d.id)?.laatste_activiteit ?? '') >= week
  const wacht = (d: Deelname) => (info.get(d.id)?.niet_bevestigd ?? 0) > 0
  const go = (d: Deelname) => (info.get(d.id)?.go_gevraagd ?? 0) > 0
  const pvb = (d: Deelname) => status.some((x) => x.deelname_id === d.id && x.status === 'pvb_open')
  // Dagdelen die op aftekenen wachten: voor een trainer de dagdelen die hij gaf, voor een opleider alle
  const wachtAf = (l: Logboek | undefined) => (l ? l.dagdelen.filter((x) => !x.afgetekend_op && (ik.opleider || x.trainer_id === ik.id)).length : 0)

  const traject = groep === 'tio' ? 'trainer' : 'kader'
  const inGroep = deelnames.filter((d) => d.traject_id === traject && groep !== 'cwo' && groep !== 'hi')
  const z = zoek.trim().toLowerCase()
  const naamPast = (n: string | undefined | null) => !z || (n ?? '').toLowerCase().includes(z)

  // Wat wacht er op jou? (over alle groepen heen)
  const begeleid = deelnames.filter((d) => d.traject_id !== 'hi' && ((d.traject_id === 'kader' && (ik.hi || ik.opleider)) || (d.traject_id === 'trainer' && (ik.trainer || ik.opleider))))
  const tel = {
    wacht: begeleid.filter(wacht).length,
    go: begeleid.filter(go).length,
    pvb: begeleid.filter(pvb).length,
    af: logboeken.reduce((n, l) => n + wachtAf(l), 0),
  }
  const doel = (f: string, g: Groep) => '/deelnemers?groep=' + g + '&filter=' + f
  const eersteMet = (f: (d: Deelname) => boolean): Groep => (begeleid.some((d) => d.traject_id === 'kader' && f(d)) && groepen.includes('kader') ? 'kader' : groepen.includes('tio') ? 'tio' : 'kader')
  const kpi = (n: number, k: string, sub: string, pad: string, kleur?: string) => (
    <button className="card kpi kb" onClick={() => ga(pad)}>
      <div className="n" style={kleur && n ? { color: kleur } : undefined}>{n}</div>
      <div className="k">{k}</div>
      {sub && <div className="sub">{sub}</div>}
    </button>
  )

  const filters: [string, string][] =
    groep === 'cwo' ? [['alle', 'Alle'], ['aftekenen', 'Af te tekenen']]
      : [['alle', 'Alle'], ['actief', 'Nu actief'], ['wacht', 'Wacht op bevestiging'], ['go', 'Go-gesprek gevraagd'], ['pvb', 'PvB open']]
  const rijen = inGroep.filter((d) => {
    if (!naamPast(d.profielen?.naam)) return false
    switch (filter) {
      case 'wacht': return wacht(d)
      case 'go': return go(d)
      case 'pvb': return pvb(d)
      case 'actief': return actief(d)
      default: return true
    }
  })
  const cwoRijen = groep === 'cwo' ? logboeken.filter((l) => naamPast(l.eigenaar?.naam) && (filter !== 'aftekenen' || wachtAf(l) > 0)) : []
  const aantal = (g: Groep) =>
    g === 'cwo' ? logboeken.length : g === 'hi' ? deelnames.filter((d) => d.traject_id === 'hi').length : deelnames.filter((d) => d.traject_id === (g === 'tio' ? 'trainer' : 'kader')).length

  return (
    <>
      <h1 style={{ fontSize: 34 }}>Deelnemers</h1>
      <div className="muted">Iedereen die je begeleidt. Wie wie begeleidt, spreken de opleiders vooraf af; dat staat niet in de site.</div>

      <div className="kpis">
        {kpi(tel.wacht, 'wachten op bevestiging', 'stand zelf gezet, nog niet bevestigd', doel('wacht', eersteMet(wacht)), 'var(--w)')}
        {kpi(tel.go, 'go-gesprek gevraagd', 'alle clusters beheerst en bevestigd', doel('go', eersteMet(go)), 'var(--teald)')}
        {ik.opleider && kpi(tel.pvb, 'PvB open', 'go gegeven, uitslag nog zetten', doel('pvb', eersteMet(pvb)), 'var(--teald)')}
        {(ik.trainer || ik.opleider) && kpi(tel.af, ik.opleider ? 'dagdelen wachten op aftekenen' : 'dagdelen wachten op jou', 'CWO C-logboeken', doel('aftekenen', 'cwo'), 'var(--w)')}
      </div>

      <div className="trajkeuze" role="tablist" aria-label="Groepen">
        {groepen.map((g) => (
          <button key={g} role="tab" aria-selected={groep === g} className={groep === g ? 'on' : ''} onClick={() => ga('/deelnemers?groep=' + g)}>
            <span>{GROEPNAAM[g]}</span>
            <span className="pct">{aantal(g)}</span>
          </button>
        ))}
      </div>

      {groep === 'hi' ? (
        <HiOverzicht ik={ik} modules={hModules} ingebed />
      ) : (
        <>
          <div className="inl" style={{ margin: '0 0 6px', maxWidth: 360 }}>
            <input value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek op naam" aria-label="Zoek op naam" />
          </div>
          <div className="chips">
            {filters.map(([a, b]) => (
              <button key={a} className={filter === a ? 'on' : ''} onClick={() => ga('/deelnemers?groep=' + groep + (a === 'alle' ? '' : '&filter=' + a))}>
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
                      if (s?.status === 'pvb_open') return <span key={m.id}><span className="pill p-go">{m.code}: {goOpen(m)}</span> </span>
                      if (s?.status !== 'afgerond') return null
                      const tekst = s.mijlpaal_soort === 'go' ? m.code + ': ' + geslaagd(m) : d.traject_id === 'trainer' ? TRAINER_MODULE[m.code]?.mijl ?? m.code + ' afgerond' : m.code + ' afgerond'
                      return <span key={m.id}><span className="pill p-done">{tekst}</span> </span>
                    })}
                  </div>
                </button>
              )
            })}
            {cwoRijen.map((l) => (
              <button className="row" key={l.id} onClick={() => ga('/cwo5/' + l.id)}>
                <div>
                  <div style={{ fontWeight: 600 }}>{l.eigenaar?.naam ?? 'Onbekend'}</div>
                  <div className="muted small">CWO C{deelnames.some((d) => d.profiel_id === l.profiel_id && d.traject_id === 'trainer') ? ' · TiO' : ''}</div>
                </div>
                <div><Ubar l={l} /></div>
                <div className="small muted">{cwoStatus(l)}</div>
                <div>{wachtAf(l) > 0 && <span className="pill p-busy">{wachtAf(l)} dagdeel {ik.opleider ? 'af te tekenen' : 'wacht op jou'}</span>}</div>
              </button>
            ))}
            {!rijen.length && !cwoRijen.length && <div className="card muted">Niemand in deze selectie.</div>}
          </div>
          {groep === 'cwo' && <OpenenVoor ik={ik} />}
        </>
      )}
    </>
  )
}
