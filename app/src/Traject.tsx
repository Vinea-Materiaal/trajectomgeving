import { useState } from 'react'
import { supabase } from './lib/supabase'
import {
  STAND, STKLAS, TRAINER_MODULE, activiteitenOp, begeleidt, dag, initialen, isStaf, melding, vandaag,
  type Activiteit, type Ik, type Module, type Stand,
} from './lib/data'
import { ga, type Route } from './lib/route'
import { GEEN_FILTER, balkVan, useTijdlijn, useTraject, type Filter, type ModuleStatus, type TrajectData } from './lib/traject'
import { status as cwoStatus, useLogboek } from './lib/cwo5'
import { Balk, Tag, Venster, Weghalen, toast } from './onderdelen'
import B4, { b4Tekst } from './B4'
import { LogboekScherm, Openen } from './Cwo5'

type Props = { route: Extract<Route, { scherm: 'traject' }>; ik: Ik; kModules: Module[]; tModules: Module[] }

// Het traject van één kaderlid of TiO: tabbladen Traject en Tijdlijn (bij een TiO ook het CWO C-logboek),
// met rechts "Vastleggen" en de afronding per module. Er is geen week en geen vaste volgorde meer.
export default function Traject({ route, ik, kModules, tModules }: Props) {
  const { data, fout, laden } = useTraject(route.deelname)
  const [versie, setVersie] = useState(0)
  const terug = isStaf(ik) && (
    <button className="link" onClick={() => ga('/')}>‹ Overzicht</button>
  )
  if (fout) return <>{terug}<p className="melding">{fout}</p></>
  if (data === undefined) return <p className="muted">Laden…</p>
  if (data === null) return <>{terug}<div className="card">Dit traject kun je niet inzien.</div></>
  if ((data.deelname.traject as string) === 'hi') {
    window.location.replace('#/hi/' + data.deelname.id)
    return null
  }

  const tr = data.deelname.traject === 'trainer'
  const modules = tr ? tModules : kModules
  const zelf = data.deelname.profiel_id === ik.id
  const beg = begeleidt(ik, data.deelname.traject, data.deelname.profiel_id)
  const basis = '/traject/' + data.deelname.id
  const tab = route.tab
  const opnieuw = async () => {
    await laden()
    setVersie((v) => v + 1)
  }
  const i = data.info

  return (
    <>
      {terug}
      <div className="dgrid">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
            <span className={'av' + (tr ? ' alt' : '')} style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(data.deelname.naam)}</span>
            <div>
              <h1 style={{ fontSize: 30 }}>{zelf ? 'Mijn traject' : data.deelname.naam}</h1>
              <div className="muted small">{tr ? 'Trainer in opleiding (TiO) · Traject van een trainer 2026–2027' : 'Traject van een kaderlid 2026–2027'}</div>
            </div>
            <span style={{ marginLeft: 'auto' }}>
              <span className={'pill ' + (tr ? 'prof-t' : 'prof-k')}>Profiel: {tr ? 'trainer in opleiding' : 'kaderlid'}</span>
            </span>
          </div>
          <div className="lock" style={{ marginTop: 12 }}>
            {i?.laatst_door ? (
              <>
                Laatst begeleid door <b>{i.laatst_door}</b>
                {i.laatst_functie ? ' (' + i.laatst_functie + ')' : ''} op {dag(i.laatst_op!)}.
                {zelf && ' Met vragen kun je bij deze begeleider terecht.'}
              </>
            ) : (
              <>Nog niet begeleid. {zelf ? 'Wie je begeleidt, spreken de opleiders vooraf met je af.' : ''}</>
            )}
          </div>
          <div className="tabs">
            {[['traject', 'Traject'], ['tijdlijn', 'Tijdlijn'], ...(tr ? [['cwo', 'CWO C-logboek']] : [])].map(([a, b]) => (
              <button key={a} className={tab === a ? 'on' : ''} onClick={() => ga(a === 'traject' ? basis : basis + '/' + a)}>{b}</button>
            ))}
          </div>
          {tab === 'tijdlijn' ? (
            <Tijdlijn data={data} versie={versie} opnieuw={opnieuw} />
          ) : tab === 'cwo' && tr ? (
            <CwoTab ik={ik} profiel={data.deelname.profiel_id} naam={data.deelname.naam} opMijlpaal={opnieuw} />
          ) : (
            <TrajectTab data={data} ik={ik} modules={modules} zelf={zelf} beg={beg} opnieuw={opnieuw} />
          )}
        </div>
        <aside className="side">
          <Vastleggen data={data} zelf={zelf} opnieuw={async () => { await opnieuw(); ga(basis + '/tijdlijn') }} />
          <Afronding data={data} modules={modules} zelf={zelf} opnieuw={opnieuw} />
        </aside>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------
// Tabblad Traject: modules, clusters en indicatoren
// ---------------------------------------------------------------------
const STATUS: Record<ModuleStatus['status'], [string, string]> = {
  afgerond: ['afgerond', 'p-done'],
  bezig: ['mee bezig', 'p-busy'],
  niet_gestart: ['nog niet gestart', 'p-off'],
  niet_vrijgegeven: ['nog niet vrijgegeven', 'p-off'],
}

function TrajectTab(p: { data: TrajectData; ik: Ik; modules: Module[]; zelf: boolean; beg: boolean; opnieuw: () => Promise<void> }) {
  const { data, zelf, beg } = p
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ind, setInd] = useState<Record<string, boolean>>({})
  const [keuze, setKeuze] = useState<Set<string>>(new Set())
  const [venster, setVenster] = useState<{ soort: 'zet' | 'bevestig'; clusters: string[]; stand?: Stand; beheerst: boolean } | null>(null)
  const [tekst, setTekst] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [bezig, setBezig] = useState(false)
  const mag = zelf || beg
  const tr = data.deelname.traject === 'trainer'

  async function zet(cluster: string, stand: Stand, toelichting: string | null, d: string) {
    const { error } = await supabase!.rpc('zet_stand', { p_deelname: data.deelname.id, p_clusters: [cluster], p_stand: stand, p_toelichting: toelichting, p_datum: d })
    if (error) {
      toast(melding(error))
      return false
    }
    toast(beg ? 'Stand gezet en bevestigd' : 'Stand bijgewerkt, wacht op bevestiging')
    await p.opnieuw()
    return true
  }
  function kies(cluster: string, stand: Stand) {
    const nu = data.stand.get(cluster)?.stand ?? 'nog_niet'
    if (stand === nu && !(beg && data.stand.get(cluster) && !data.stand.get(cluster)!.bevestigd_op)) return
    // Een begeleider schrijft bij "beheerst" (of terug vanaf "beheerst") een korte opmerking waarom
    if (beg && (stand === 'beheerst' || nu === 'beheerst')) {
      setTekst('')
      setDatum(vandaag())
      setVenster({ soort: 'zet', clusters: [cluster], stand, beheerst: true })
      return
    }
    zet(cluster, stand, null, vandaag())
  }
  async function bevestig() {
    if (!venster) return
    if (venster.beheerst && !tekst.trim()) return toast('Schrijf bij "beheerst" een korte opmerking waarom')
    setBezig(true)
    let ok
    if (venster.soort === 'zet') ok = await zet(venster.clusters[0], venster.stand!, tekst.trim() || null, datum)
    else {
      const { error } = await supabase!.rpc('bevestig_stand', { p_deelname: data.deelname.id, p_clusters: venster.clusters, p_toelichting: tekst.trim() || null })
      ok = !error
      if (error) toast(melding(error))
      else {
        toast(venster.clusters.length === 1 ? 'Bevestigd' : venster.clusters.length + ' clusters bevestigd')
        setKeuze(new Set())
        await p.opnieuw()
      }
    }
    setBezig(false)
    if (ok) setVenster(null)
  }

  const naamVan = (id: string) => p.modules.flatMap((m) => m.clusters.map((c) => ({ c, m }))).find((x) => x.c.id === id)

  return (
    <>
      <p className="muted small" style={{ marginTop: 0 }}>
        Per cluster zie je waar {zelf ? 'je' : tr ? 'de TiO' : 'het kaderlid'} staat. De indicatoren zijn houvast voor het gesprek, geen afvinklijst.
        {zelf && ' Je zet je stand zelf; een begeleider bevestigt.'}
        {beg && ' Wat jij zet, is meteen bevestigd. Bij "beheerst" schrijf je kort waarom.'}
      </p>
      {p.modules.map((m) => {
        const s = data.status.get(m.id)
        const r = balkVan(s)
        const o = !!open[m.id]
        const info = tr ? TRAINER_MODULE[m.code] : null
        const gekozen = m.clusters.filter((c) => keuze.has(c.id))
        const [stTxt, stKl] = s ? STATUS[s.status] : STATUS.niet_gestart
        return (
          <div className="mod" key={m.id}>
            <button aria-expanded={o} onClick={() => setOpen((x) => ({ ...x, [m.id]: !o }))}>
              <Tag code={m.code} />
              <div>
                <h2>{m.naam}</h2>
                {m.doel && <div className="muted small">{m.doel}</div>}
                {info && <div className="muted small" style={{ marginTop: 4 }}>{info.afs}</div>}
                <div style={{ maxWidth: 320, marginTop: 6 }}><Balk {...r} /></div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className={'pill ' + (s?.mijlpaal_soort === 'go' ? 'p-go' : stKl)}>
                  {m.afsluiting === 'stappen' ? b4Tekst(data, s?.status === 'afgerond') : s?.mijlpaal_soort === 'go' ? 'afgerond met go' : stTxt}
                </span>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {s?.procent ?? 0}% · {s?.beheerst ?? 0}/{s?.totaal ?? 0} {m.afsluiting === 'stappen' ? 'stappen' : 'beheerst'} {o ? '▴' : '▾'}
                </div>
                {(s?.niet_bevestigd ?? 0) > 0 && <div className="small" style={{ color: 'var(--w)', marginTop: 2 }}>{s!.niet_bevestigd} niet bevestigd</div>}
              </div>
            </button>
            {o && m.afsluiting === 'stappen' && <B4 data={data} status={s} modules={p.modules} opnieuw={p.opnieuw} />}
            {o && m.afsluiting !== 'stappen' && (
              <div className="cls">
                {m.clusters.map((c) => {
                  const cs = data.stand.get(c.id)
                  const st = cs?.stand ?? 'nog_niet'
                  const nb = !!cs && st !== 'nog_niet' && !cs.bevestigd_op
                  const oi = !!ind[c.id]
                  return (
                    <div className="clr" key={c.id}>
                      <div className="clt">
                        <span style={{ fontWeight: 600 }}>
                          {beg && nb && (
                            <input type="checkbox" style={{ width: 18, height: 18, marginRight: 8, verticalAlign: '-3px' }} aria-label={'Selecteer ' + c.naam + ' om te bevestigen'}
                              checked={keuze.has(c.id)}
                              onChange={(e) => setKeuze((k) => { const n = new Set(k); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                          )}
                          {c.naam}
                        </span>
                        <span className="acts">
                          {mag
                            ? (['nog_niet', 'mee_bezig', 'beheerst'] as Stand[]).map((x) => (
                                <button key={x} className={'st ' + (x === st ? STKLAS[x] : 'none')} style={x === st ? undefined : { opacity: 0.55 }}
                                  aria-pressed={x === st} onClick={() => kies(c.id, x)}>
                                  {STAND[x]}
                                </button>
                              ))
                            : <span className={'st ' + STKLAS[st]}>{STAND[st]}</span>}
                        </span>
                      </div>
                      {nb && <div className="small" style={{ color: 'var(--w)' }}>niet bevestigd</div>}
                      {cs?.bevestigd_op && st !== 'nog_niet' && (
                        <div className="muted small">
                          bevestigd door {cs.bev?.naam ?? 'begeleider'} · {dag(cs.bevestigd_op)}
                          {cs.bevestigd_toelichting ? ': ' + cs.bevestigd_toelichting : ''}
                        </div>
                      )}
                      <button className="link small" onClick={() => setInd((x) => ({ ...x, [c.id]: !oi }))}>
                        {oi ? '▴ verberg' : '▾ toon'} {c.indicatoren.length} indicatoren
                      </button>
                      {oi && <ul className="il">{c.indicatoren.map((t, n) => <li key={n}>{t.tekst}</li>)}</ul>}
                    </div>
                  )
                })}
                {beg && (s?.niet_bevestigd ?? 0) > 0 && (
                  <div className="inl" style={{ marginTop: 8 }}>
                    <button className="btn sm" disabled={!gekozen.length}
                      onClick={() => {
                        setTekst('')
                        setVenster({ soort: 'bevestig', clusters: gekozen.map((c) => c.id), beheerst: gekozen.some((c) => data.stand.get(c.id)?.stand === 'beheerst') })
                      }}>
                      Bevestig geselecteerde ({gekozen.length})
                    </button>
                    <button className="btn sm ghost"
                      onClick={() => setKeuze((k) => new Set([...k, ...m.clusters.filter((c) => { const x = data.stand.get(c.id); return x && x.stand !== 'nog_niet' && !x.bevestigd_op }).map((c) => c.id)]))}>
                      Selecteer alle niet bevestigde
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}
      {venster && (
        <Venster
          titel={venster.soort === 'zet' ? 'Stand zetten' : 'Stand bevestigen'}
          ok={venster.soort === 'zet' ? 'Opslaan' : 'Bevestigen'}
          bezig={bezig}
          okUit={venster.beheerst && !tekst.trim()}
          opOk={bevestig}
          sluit={() => setVenster(null)}
        >
          <p style={{ marginTop: 0 }}>
            {venster.clusters.map((id) => {
              const x = naamVan(id)
              return x ? x.m.code + ' · ' + x.c.naam : ''
            }).join(', ')}
            {venster.soort === 'zet' && <> → <b>{STAND[venster.stand!]}</b></>}
            {venster.soort === 'bevestig' && venster.clusters.length > 1 && <span className="muted small"> (één opmerking voor allemaal)</span>}
          </p>
          <div className="fld">
            <span>Waarom? {venster.beheerst ? '(verplicht bij "beheerst")' : '(mag leeg)'}</span>
            <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Bijv. wat je in de praktijk zag" />
          </div>
          {venster.soort === 'zet' && (
            <div className="fld" style={{ maxWidth: 200 }}>
              <span>Wanneer</span>
              <input type="date" max={vandaag()} value={datum} onChange={(e) => setDatum(e.target.value)} />
            </div>
          )}
          <p className="muted small" style={{ margin: 0 }}>Je naam en functie komen erbij te staan, ook op de tijdlijn.</p>
        </Venster>
      )}
    </>
  )
}

// ---------------------------------------------------------------------
// Tabblad Tijdlijn, met filters
// ---------------------------------------------------------------------
const LABEL: Record<string, string> = { begin: 'begingesprek', tussen: 'tussengesprek', eind: 'eindgesprek', overig: 'gesprek' }

function Tijdlijn({ data, versie, opnieuw }: { data: TrajectData; versie: number; opnieuw: () => Promise<void> }) {
  const [f, setF] = useState<Filter>(GEEN_FILTER)
  const regels = useTijdlijn(data.deelname.id, f, versie)
  const [bewerk, setBewerk] = useState<{ id: string; tekst: string; datum: string } | null>(null)
  const zet = (k: keyof Filter, v: string) => setF((x) => ({ ...x, [k]: v }))

  async function opslaan() {
    if (!bewerk || !bewerk.tekst.trim()) return
    const { error } = await supabase!.from('registraties').update({ tekst: bewerk.tekst.trim(), datum: bewerk.datum }).eq('id', bewerk.id)
    if (error) return toast(melding(error))
    setBewerk(null)
    toast('Bijgewerkt')
    opnieuw()
  }
  const [weg, setWeg] = useState<string | null>(null)
  async function verwijder() {
    if (!weg) return
    const { error } = await supabase!.from('registraties').delete().eq('id', weg)
    setWeg(null)
    if (error) return toast(melding(error))
    toast('Verwijderd')
    opnieuw()
  }

  return (
    <>
      <div className="inl" style={{ flexWrap: 'wrap', gap: 8, margin: '0 0 14px' }}>
        <select value={f.soort} onChange={(e) => zet('soort', e.target.value)} aria-label="Soort" style={{ flex: '0 1 220px' }}>
          <option value="">Alles</option>
          <option value="registratie">Gesprekken en opmerkingen</option>
          <option value="gesprek">Alleen gesprekken</option>
          <option value="voortgang">Voortgang</option>
          <option value="mijlpaal">Mijlpalen</option>
        </select>
        <select value={f.activiteit} onChange={(e) => zet('activiteit', e.target.value)} aria-label="Activiteit" style={{ flex: '0 1 220px' }}>
          <option value="">Alle activiteiten</option>
          {data.activiteiten.filter((a) => a.start <= vandaag()).map((a) => <option key={a.id} value={a.id}>{a.naam}</option>)}
        </select>
        <input type="date" value={f.van} onChange={(e) => zet('van', e.target.value)} aria-label="Vanaf" style={{ flex: '0 1 160px' }} />
        <input type="date" value={f.tot} onChange={(e) => zet('tot', e.target.value)} aria-label="Tot en met" style={{ flex: '0 1 160px' }} />
        {(f.soort || f.activiteit || f.van || f.tot) && <button className="btn sm ghost" onClick={() => setF(GEEN_FILTER)}>Wis filters</button>}
      </div>
      {regels === null ? (
        <p className="muted">Laden…</p>
      ) : !regels.length ? (
        <p className="muted">Niets op de tijdlijn{f.soort || f.activiteit || f.van || f.tot ? ' met deze filters' : ''}.</p>
      ) : (
        <div className="tl">
          {regels.map((e, n) => (
            <div className={'tli' + (e.mijlpaal ? ' m' : '')} key={n}>
              <div className="muted small">
                {e.activiteit && <><span className="pill p-off">{e.activiteit}</span>{' '}</>}
                {dag(e.datum)} · {e.wie}
                {e.label && ' · ' + (LABEL[e.label] ?? e.label)}
                {e.soort === 'opmerking' && ' · opmerking'}
                {e.later && ' · later toegevoegd'}
                {e.bewerkt && ' · bewerkt'}
                {e.eigen && e.registratie_id && bewerk?.id !== e.registratie_id && (
                  <>
                    {' · '}
                    <button className="link small" style={{ padding: 0 }} onClick={() => setBewerk({ id: e.registratie_id!, tekst: e.tekst, datum: e.datum })}>bewerk</button>
                    {' · '}
                    <button className="link small" style={{ padding: 0 }} onClick={() => setWeg(e.registratie_id!)}>weghalen</button>
                  </>
                )}
              </div>
              {bewerk && bewerk.id === e.registratie_id ? (
                <div style={{ marginTop: 6 }}>
                  <textarea rows={3} value={bewerk.tekst} onChange={(x) => setBewerk({ ...bewerk, tekst: x.target.value })} />
                  <div className="inl">
                    <input type="date" max={vandaag()} value={bewerk.datum} onChange={(x) => setBewerk({ ...bewerk, datum: x.target.value })} style={{ flex: '0 1 170px' }} aria-label="Datum" />
                    <button className="btn sm" onClick={opslaan}>Opslaan</button>
                    <button className="btn sm ghost" onClick={() => setBewerk(null)}>Annuleren</button>
                  </div>
                </div>
              ) : (
                <div style={{ whiteSpace: 'pre-wrap' }}>
                  {e.tekst}
                  {e.niet_bevestigd && <> <span className="pill p-busy">niet bevestigd</span></>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {weg && <Weghalen wat="Registratie" opOk={verwijder} sluit={() => setWeg(null)} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Zijkolom: vastleggen
// ---------------------------------------------------------------------
function Vastleggen({ data, zelf, opnieuw }: { data: TrajectData; zelf: boolean; opnieuw: () => Promise<void> }) {
  const [soort, setSoort] = useState<'gesprek' | 'opmerking'>('gesprek')
  const [label, setLabel] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [act, setAct] = useState('')
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const opDatum: Activiteit[] = activiteitenOp(data.activiteiten, datum)

  async function plaats() {
    if (!tekst.trim()) return
    if (opDatum.length > 1 && !act) return toast('Kies bij welke activiteit dit hoort')
    setBezig(true)
    const { error } = await supabase!.from('registraties').insert({
      deelname_id: data.deelname.id,
      soort,
      label: soort === 'gesprek' && label ? label : null,
      datum,
      activiteit_id: opDatum.length > 1 ? act : null,
      tekst: tekst.trim(),
    })
    setBezig(false)
    if (error) return toast(melding(error))
    setTekst('')
    setLabel('')
    setAct('')
    toast('Staat op de tijdlijn')
    opnieuw()
  }
  return (
    <div className="card">
      <h3>Vastleggen</h3>
      <div className="seg" role="group" aria-label="Soort" style={{ marginTop: 0 }}>
        <button className={'sd' + (soort === 'gesprek' ? ' on' : '')} onClick={() => setSoort('gesprek')}>Gesprek</button>
        <button className={'sd' + (soort === 'opmerking' ? ' on' : '')} onClick={() => setSoort('opmerking')}>Opmerking</button>
      </div>
      <div className="inl" style={{ margin: '0 0 8px', flexWrap: 'wrap', gap: 8 }}>
        {soort === 'gesprek' && (
          <select value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Soort gesprek" style={{ flex: '1 1 140px' }}>
            <option value="">Gesprek (geen label)</option>
            <option value="begin">Begingesprek</option>
            <option value="tussen">Tussengesprek</option>
            <option value="eind">Eindgesprek</option>
            <option value="overig">Overig gesprek</option>
          </select>
        )}
        <input type="date" max={vandaag()} value={datum} onChange={(e) => { setDatum(e.target.value); setAct('') }} aria-label="Datum" style={{ flex: '1 1 140px' }} />
      </div>
      {opDatum.length > 1 ? (
        <select value={act} onChange={(e) => setAct(e.target.value)} aria-label="Activiteit" style={{ marginBottom: 8 }}>
          <option value="">Bij welke activiteit?</option>
          {opDatum.map((a) => <option key={a.id} value={a.id}>{a.naam}</option>)}
        </select>
      ) : (
        <div className="muted small" style={{ marginBottom: 8 }}>{opDatum.length ? 'Activiteit: ' + opDatum[0].naam : 'Geen activiteit op deze datum'}</div>
      )}
      <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)}
        placeholder={zelf ? 'Bijv. waar je aan werkte, of een vraag aan je begeleider' : 'Wat is er besproken? Zichtbaar voor ' + data.deelname.naam.split(' ')[0]} />
      <button className="btn" style={{ marginTop: 8 }} onClick={plaats} disabled={bezig || !tekst.trim()}>Vastleggen</button>
      <p className="muted small" style={{ margin: '8px 0 0' }}>
        Kan ook achteraf: pas de datum aan. {data.deelname.traject === 'trainer' ? 'De TiO' : 'Het kaderlid'} ziet alles wat over hem of haar wordt geschreven.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------
// Zijkolom: afronding per module (knoppen volgen uit de modulestatus)
// ---------------------------------------------------------------------
function Afronding({ data, modules, zelf, opnieuw }: { data: TrajectData; modules: Module[]; zelf: boolean; opnieuw: () => Promise<void> }) {
  const tr = data.deelname.traject === 'trainer'
  const [venster, setVenster] = useState<{ m: Module; actie: string } | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const { logboek } = useLogboek({ profiel: tr ? data.deelname.profiel_id : null })

  async function bevestig() {
    if (!venster) return
    setBezig(true)
    const { error } = await supabase!.rpc('sluit_module_af', { p_deelname: data.deelname.id, p_module: venster.m.id, p_toelichting: tekst.trim() || null })
    setBezig(false)
    if (error) return toast(melding(error))
    toast(venster.actie === 'go_geven' ? 'Module ' + venster.m.code + ' afgerond met go' : tr ? TRAINER_MODULE[venster.m.code]?.mijl ?? 'Afgerond' : 'Module ' + venster.m.code + ' afgerond')
    setVenster(null)
    setTekst('')
    opnieuw()
  }
  async function aanvragen(m: Module) {
    const { error } = await supabase!.from('go_aanvragen').insert({ deelname_id: data.deelname.id, module_id: m.id })
    if (error) return toast(melding(error))
    toast('Go-gesprek aangevraagd bij de opleiders')
    opnieuw()
  }
  async function intrekken(s: ModuleStatus) {
    if (!window.confirm('Deze afronding intrekken? Hij blijft zichtbaar op de tijdlijn.')) return
    const { error } = await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: s.mijlpaal_id })
    if (error) return toast(melding(error))
    toast('Afronding ingetrokken')
    opnieuw()
  }

  const kwal = tr && ['A', 'B', 'D'].every((c) => data.status.get(modules.find((m) => m.code === c)?.id ?? '')?.status === 'afgerond')

  return (
    <div className="card">
      <h3>{tr ? 'Kwalificatie trainer' : 'Mijlpalen'}</h3>
      {modules.map((m) => {
        const s = data.status.get(m.id)
        const a = s?.acties ?? []
        const label = tr
          ? TRAINER_MODULE[m.code]?.mijl ?? m.naam
          : m.afsluiting === 'go' ? m.naam + ' afgerond met go' + (m.pvb ? ' (' + m.pvb + ')' : '') : m.naam + ' afgerond'
        let actie
        if (s?.status === 'afgerond')
          actie = (
            <>
              <span className={'pill ' + (s.mijlpaal_soort === 'go' ? 'p-go' : 'p-done')}>{s.mijlpaal_soort === 'go' ? '✓ go' : '✓'}</span>
              <span className="dt">{dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
              {a.includes('intrekken') && <button className="link small" style={{ padding: 0 }} onClick={() => intrekken(s)}>intrekken</button>}
            </>
          )
        else if (m.afsluiting === 'stappen') actie = <span className="muted small">{b4Tekst(data, false)}</span>
        else if (a.includes('afronden') || a.includes('go_geven') || a.includes('akkoord'))
          actie = (
            <>
              {a.includes('go_gevraagd') && <span className="pill p-busy" style={{ marginRight: 6 }}>gevraagd</span>}
              <button className="btn sm ghost" onClick={() => setVenster({ m, actie: a.find((x) => ['afronden', 'go_geven', 'akkoord'].includes(x))! })}>
                {a.includes('go_geven') ? 'Afronden met go' : a.includes('akkoord') ? 'Akkoord' : 'Afronden'}
              </button>
            </>
          )
        else if (a.includes('go_aanvragen')) actie = <button className="btn sm ghost" onClick={() => aanvragen(m)}>Go-gesprek aanvragen</button>
        else if (a.includes('go_gevraagd')) actie = <span className="pill p-busy">go-gesprek gevraagd</span>
        else if (zelf && m.afsluiting === 'go') actie = <span className="muted small">go-gesprek kan als alles beheerst en bevestigd is</span>
        else if (tr && m.code === 'A') actie = <span className="muted small">{logboek ? cwoStatus(logboek) : 'nog geen CWO C-logboek'}</span>
        else actie = <span className="muted small">{m.afsluiting === 'go' ? 'go door opleider' : m.afsluiting === 'akkoord' ? 'akkoord door opleider' : 'door HI of opleider'}</span>
        return (
          <div className="ms stack" key={m.id}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><Tag code={m.code} klein /> <span>{m.afsluiting === 'stappen' ? m.naam + ' afgerond' : label}</span></span>
            <span style={{ paddingLeft: 32 }}>{actie}</span>
          </div>
        )
      })}
      {tr && (
        <div className="lock" style={{ marginTop: 10 }}>
          {kwal ? <><b style={{ color: 'var(--ok)' }}>Kwalificatie trainer behaald.</b> De beheerder zet de functie om naar trainer.</> : 'Trainer na A, B en D. C hoort bij de inzet binnen Vinea.'}
        </div>
      )}
      {zelf && !tr && <p className="muted small" style={{ margin: '8px 0 0' }}>A en B rondt een HI of opleider af. C en D rondt een opleider af met een go voor de PvB; een go-gesprek vraag je aan als alle clusters beheerst en bevestigd zijn.</p>}
      {venster && (
        <Venster
          titel={venster.actie === 'go_geven' ? 'Module ' + venster.m.code + ' afronden met go' : venster.actie === 'akkoord' ? TRAINER_MODULE[venster.m.code]?.mijl ?? 'Akkoord' : 'Module ' + venster.m.code + ' afronden'}
          ok={venster.actie === 'go_geven' ? 'Afronden met go' : venster.actie === 'akkoord' ? 'Bevestigen' : 'Afronden'}
          bezig={bezig}
          opOk={bevestig}
          sluit={() => setVenster(null)}
        >
          <p style={{ marginTop: 0 }}>
            {venster.actie === 'go_geven'
              ? <>Je rondt <b>{venster.m.naam}</b> af voor {data.deelname.naam} met een go{venster.m.pvb ? <> voor <b>{venster.m.pvb}</b></> : ''}. Alleen opleiders en OiO's kunnen dit.</>
              : venster.actie === 'akkoord'
                ? 'Geef als opleider akkoord op module ' + venster.m.code + ' (' + (TRAINER_MODULE[venster.m.code]?.afs ?? '') + ').'
                : <>Je rondt <b>{venster.m.naam}</b> af voor {data.deelname.naam}. Dat kan ook als niet alle clusters op "beheerst" staan: het oordeel ligt bij jou. Je kunt het later weer intrekken.</>}
          </p>
          <div className="fld"><span>Toelichting</span><textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} /></div>
        </Venster>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// Tabblad CWO C-logboek (alleen bij een TiO)
// ---------------------------------------------------------------------
function CwoTab({ ik, profiel, naam, opMijlpaal }: { ik: Ik; profiel: string; naam: string; opMijlpaal: () => Promise<void> }) {
  const { logboek, laden } = useLogboek({ profiel })
  if (logboek === undefined) return <p className="muted">Laden…</p>
  if (logboek) return <LogboekScherm l={logboek} ik={ik} laden={laden} opMijlpaal={opMijlpaal} />
  if (profiel === ik.id || ik.trainer || ik.opleider) return <Openen ik={ik} voor={profiel === ik.id ? null : { id: profiel, naam }} klaar={laden} />
  return <div className="card muted">{naam} heeft nog geen CWO C-logboek.</div>
}
