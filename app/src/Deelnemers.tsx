import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { TRAINER_MODULE, dag, geslaagd, goOpen, type Ik, type Module } from './lib/data'
import { ga, type Groep } from './lib/route'
import { balkVan, statusVan, type Info, type ModuleStatus } from './lib/traject'
import { LOGBOEK_VELDEN, sorteer, status as cwoStatus, type Logboek } from './lib/cwo5'
import { Balk } from './onderdelen'
import { OpenenVoor, Ubar } from './Cwo5'
import { HiOverzicht } from './Hi'

type Deelname = { id: string; profiel_id: string; traject_id: 'kader' | 'trainer' | 'hi'; profielen: { naam: string; actief: boolean } | null }

type Props = { ik: Ik; kModules: Module[]; tModules: Module[]; hModules: Module[]; groep: Groep | null; filter: string }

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
  const [metInactief, setMetInactief] = useState(false)
  const [his, setHis] = useState<Set<string>>(new Set())
  const [fout, setFout] = useState('')
  const groepen = groepenVan(ik)
  const groep = gekozen && groepen.includes(gekozen) ? gekozen : groepen[0]

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, s, i, l, h] = await Promise.all([
        db.from('deelnames').select('id, profiel_id, traject_id, profielen(naam, actief)').neq('profiel_id', ik.id),
        db.rpc('module_status'),
        db.rpc('deelname_info'),
        ik.trainer || ik.opleider ? db.from('cwo5_logboeken').select(LOGBOEK_VELDEN).neq('profiel_id', ik.id) : Promise.resolve({ data: [], error: null }),
        db.from('rollen').select('profiel_id').eq('rol', 'hi'),
      ])
      const err = d.error || s.error || i.error || l.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      setHis(new Set(((h.data ?? []) as { profiel_id: string }[]).map((x) => x.profiel_id)))
      setDeelnames(((d.data ?? []) as unknown as Deelname[]).sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setStatus((s.data ?? []) as ModuleStatus[])
      setInfo(new Map(((i.data ?? []) as Info[]).map((x) => [x.deelname_id, x])))
      setLogboeken(((l.data ?? []) as unknown as Logboek[]).map(sorteer).sort((a, b) => (a.eigenaar?.naam ?? '').localeCompare(b.eigenaar?.naam ?? '')))
    })()
  }, [ik.id, ik.trainer, ik.opleider])

  if (!groep) return <div className="card">Je begeleidt (nog) niemand. Je eigen trajecten staan onder Mijn traject.</div>
  if (fout) return <p className="melding">{fout}</p>
  if (deelnames === null) return <p className="muted">Laden…</p>
  // Inactief is een label: standaard niet in de lijst, wel met "Toon inactief"
  const nInactief = deelnames.filter((d) => d.profielen?.actief === false).length
  const zichtbaar = metInactief ? deelnames : deelnames.filter((d) => d.profielen?.actief !== false)

  const st = (d: string, m: string) => status.find((x) => x.deelname_id === d && x.module_id === m)
  const lbVan = (p: string) => logboeken.find((l) => l.profiel_id === p)
  const wacht = (d: Deelname) => (info.get(d.id)?.niet_bevestigd ?? 0) > 0
  // Klaar voor de go of om af te ronden: alle clusters van een module beheerst en bevestigd (geen aanvraag nodig)
  const klaar = (d: Deelname) => status.some((x) => x.deelname_id === d.id && x.status === 'klaar')
  const pvb = (d: Deelname) => status.some((x) => x.deelname_id === d.id && x.status === 'pvb_open')
  // Dagdelen die op aftekenen wachten: voor een trainer de dagdelen die hij gaf, voor een opleider alle
  const wachtAf = (l: Logboek | undefined) => (l ? l.dagdelen.filter((x) => !x.afgetekend_op && (ik.opleider || x.trainer_id === ik.id)).length : 0)

  const traject = groep === 'tio' ? 'trainer' : 'kader'
  const inGroep = zichtbaar.filter((d) => d.traject_id === traject && groep !== 'cwo' && groep !== 'hi')
  const z = zoek.trim().toLowerCase()
  const naamPast = (n: string | undefined | null) => !z || (n ?? '').toLowerCase().includes(z)

  // Filters met het aantal in deze groep: zo zie je meteen wat er op je wacht
  const cwoAlle = logboeken.filter((l) => naamPast(l.eigenaar?.naam))
  const filters: [string, string, number | null][] =
    groep === 'cwo' ? [['alle', 'Alle', null], ['aftekenen', 'Af te tekenen', cwoAlle.reduce((n, l) => n + wachtAf(l), 0)]]
      : [
          ['alle', 'Alle', null],
          ['wacht', 'Wacht op bevestiging', inGroep.filter(wacht).length],
          ['klaar', 'Klaar voor go / afronding', inGroep.filter(klaar).length],
          ...(ik.opleider ? [['pvb', 'PvB open', inGroep.filter(pvb).length] as [string, string, number]] : []),
        ]
  const rijen = inGroep.filter((d) => {
    if (!naamPast(d.profielen?.naam)) return false
    switch (filter) {
      case 'wacht': return wacht(d)
      case 'klaar': return klaar(d)
      case 'pvb': return pvb(d)
      default: return true
    }
  })
  const cwoRijen = groep === 'cwo' ? logboeken.filter((l) => naamPast(l.eigenaar?.naam) && (filter !== 'aftekenen' || wachtAf(l) > 0)) : []
  const aantal = (g: Groep) =>
    g === 'cwo' ? logboeken.length : g === 'hi' ? zichtbaar.filter((d) => d.traject_id === 'hi').length : zichtbaar.filter((d) => d.traject_id === (g === 'tio' ? 'trainer' : 'kader')).length

  return (
    <>
      <h1 style={{ fontSize: 34 }}>Deelnemers</h1>
      <div className="muted">{{ kader: 'Alle kaderleden', tio: "Alle TiO's", cwo: 'Alle CWO C-logboeken', hi: "Alle HI's" }[groep]}.</div>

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
            {nInactief > 0 && (
              <button className={metInactief ? 'on' : ''} onClick={() => setMetInactief((x) => !x)}>
                Toon inactief<span className="cnt">{nInactief}</span>
              </button>
            )}
            {filters.map(([a, b, n]) => (
              <button key={a} className={filter === a ? 'on' : ''} onClick={() => ga('/deelnemers?groep=' + groep + (a === 'alle' ? '' : '&filter=' + a))}>
                {b}
                {n !== null && <span className={'cnt' + (n ? ' aan' : '')}>{n}</span>}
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
                    <div className="muted small">{d.traject_id === 'kader' ? 'Kaderlid' : 'TiO'}{d.traject_id === 'kader' && his.has(d.profiel_id) && <> <span className="pill p-go">HI</span></>}</div>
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
                      if (s?.status === 'klaar') return <span key={m.id}><span className="pill p-go">{m.code}: {statusVan(m, s)[0]}</span> </span>
                      if (s?.status === 'pvb_open') return <span key={m.id}><span className="pill p-pvb">{m.code}: {goOpen(m)}</span> </span>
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
                  <div className="muted small">CWO C{zichtbaar.some((d) => d.profiel_id === l.profiel_id && d.traject_id === 'trainer') ? ' · TiO' : ''}</div>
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
