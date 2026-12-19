import { useState } from 'react'
import { supabase } from './lib/supabase'
import {
  STAND, STKLAS, TRAINER_MODULE, activiteitenOp, begeleidt, dag, geslaagd, goOpen, initialen, melding, vandaag,
  type Activiteit, type Ik, type Module, type Stand,
} from './lib/data'
import { ga } from './lib/route'
import { GEEN_FILTER, balkVan, useTijdlijn, useTraject, type Filter, type ModuleStatus, type TrajectData } from './lib/traject'
import { status as cwoStatus, useLogboek } from './lib/cwo5'
import { Balk, Tag, Venster, Weghalen, toast } from './onderdelen'
import B4, { b4Tekst } from './B4'
import { PvbStatus } from './Pvb'
import { PersoonTrajecten, TerugNaarDeelnemers } from './PersoonTrajecten'
import Trajectkaart from './Kaart'

type Props = { deelname: string; tab: string; ik: Ik; kModules: Module[]; tModules: Module[]; basis?: string }

// Het traject van één kaderlid of TiO: tabbladen Traject en Tijdlijn, met rechts "Vastleggen" en de afronding
// per module. Er is geen week en geen vaste volgorde. Het CWO C-logboek is een eigen traject (knoppenrij).
export default function Traject({ deelname, tab, ik, kModules, tModules, basis: eigenBasis }: Props) {
  const { data, fout, laden } = useTraject(deelname)
  const [versie, setVersie] = useState(0)
  const terug = !eigenBasis && <TerugNaarDeelnemers groep={data?.deelname.traject === 'trainer' ? 'tio' : 'kader'} />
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
  const basis = eigenBasis ?? '/traject/' + data.deelname.id
  const opnieuw = async () => {
    await laden()
    setVersie((v) => v + 1)
  }
  const i = data.info

  return (
    <>
      {terug}
      {!zelf && <PersoonTrajecten profiel={data.deelname.profiel_id} actief={tr ? 'trainer' : 'kader'} />}
      <div className="dgrid">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
            <span className={'av' + (tr ? ' alt' : '')} style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(data.deelname.naam)}</span>
            <div>
              <h1 style={{ fontSize: 30 }}>{zelf ? (tr ? 'Mijn trainerstraject' : 'Mijn kadertraject') : data.deelname.naam}</h1>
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
            {[['traject', 'Traject'], ['tijdlijn', 'Tijdlijn']].map(([a, b]) => (
              <button key={a} className={tab === a ? 'on' : ''} onClick={() => ga(a === 'traject' ? basis : basis + '/' + a)}>{b}</button>
            ))}
          </div>
          {tab === 'tijdlijn' ? (
            <Tijdlijn data={data} versie={versie} opnieuw={opnieuw} />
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
  pvb_open: ['go: PvB open', 'p-go'],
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

  // Klik op een module in de kaart: open die module en scrol ernaartoe
  function naarModule(code: string) {
    const m = p.modules.find((x) => x.code === code)
    if (!m) return
    setOpen((x) => ({ ...x, [m.id]: true }))
    setTimeout(() => document.getElementById('mod-' + code)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }

  return (
    <>
      <Trajectkaart traject={data.deelname.traject} modules={p.modules} status={data.status} opKies={naarModule} inklapbaar />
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
          <div className="mod" key={m.id} id={'mod-' + m.code} style={{ scrollMarginTop: 12 }}>
            <button aria-expanded={o} onClick={() => setOpen((x) => ({ ...x, [m.id]: !o }))}>
              <Tag code={m.code} />
              <div>
                <h2>{m.naam}</h2>
                {m.doel && <div className="muted small">{m.doel}</div>}
                {info && <div className="muted small" style={{ marginTop: 4 }}>{info.afs}</div>}
                <div style={{ maxWidth: 320, marginTop: 6 }}><Balk {...r} /></div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className={'pill ' + stKl}>
                  {m.afsluiting === 'stappen' ? b4Tekst(data, s)
                    : s?.status === 'pvb_open' ? goOpen(m)
                    : s?.status === 'afgerond' && s.mijlpaal_soort === 'go' ? geslaagd(m)
                    : stTxt}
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
// Modules met een PvB: go -> "Go PvB … open" -> uitslag geslaagd of gezakt (door een opleider).
// Afronden, go of akkoord terwijl nog niet alles beheerst en bevestigd is: waarschuwing en een
// verplichte reden; de database zet dan alle clusters op "beheerst".
// ---------------------------------------------------------------------
const UITGEZET = ['afronden', 'go_geven', 'akkoord']

function Afronding({ data, modules, zelf, opnieuw }: { data: TrajectData; modules: Module[]; zelf: boolean; opnieuw: () => Promise<void> }) {
  const tr = data.deelname.traject === 'trainer'
  const [venster, setVenster] = useState<{ m: Module; s: ModuleStatus | undefined; actie: string } | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const { logboek } = useLogboek({ profiel: tr ? data.deelname.profiel_id : null })
  const naam = data.deelname.naam

  // Staat er nog iets niet op "beheerst" (bevestigd)? Dan gaat de module in één keer naar 100%.
  const nietKlaar = (s: ModuleStatus | undefined) => !!s && (s.beheerst < s.totaal || s.niet_bevestigd > 0)
  const ineens = !!venster && nietKlaar(venster.s)

  async function bevestig() {
    if (!venster) return
    if (ineens && !tekst.trim()) return toast('Schrijf kort waarom je de hele module op 100% zet')
    setBezig(true)
    const { error } = await supabase!.rpc('sluit_module_af', { p_deelname: data.deelname.id, p_module: venster.m.id, p_toelichting: tekst.trim() || null })
    setBezig(false)
    if (error) return toast(melding(error))
    toast(venster.actie === 'go_geven' ? 'Go gegeven: ' + goOpen(venster.m) : tr && venster.actie === 'akkoord' ? TRAINER_MODULE[venster.m.code]?.mijl ?? 'Akkoord' : 'Module ' + venster.m.code + ' afgerond')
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
    if (!window.confirm('Deze afronding intrekken? Hij blijft zichtbaar op de tijdlijn. De clusters blijven op "beheerst" staan.')) return
    const { error } = await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: s.mijlpaal_id })
    if (error) return toast(melding(error))
    toast('Afronding ingetrokken')
    opnieuw()
  }

  const wie = tr ? 'de TiO' : 'het kaderlid'

  return (
    <div className="card">
      <h3>{tr ? 'Kwalificatie trainer' : 'Mijlpalen'}</h3>
      {modules.map((m) => {
        const s = data.status.get(m.id)
        const a = s?.acties ?? []
        const label = tr ? TRAINER_MODULE[m.code]?.mijl ?? m.naam : m.pvb ? (m.pvb.startsWith(m.naam) ? m.pvb : m.naam + ' · ' + m.pvb) : m.naam + ' afgerond'
        let actie
        if (s && m.afsluiting !== 'stappen' && (s.status === 'pvb_open' || (s.status === 'afgerond' && s.mijlpaal_soort === 'go')))
          actie = <PvbStatus m={m} s={s} naam={naam} opnieuw={opnieuw} />
        else if (s?.status === 'afgerond')
          actie = (
            <>
              <span className="pill p-done">✓</span>
              <span className="dt">{dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
              {a.includes('intrekken') && <button className="link small" style={{ padding: 0 }} onClick={() => intrekken(s)}>intrekken</button>}
            </>
          )
        else if (m.afsluiting === 'stappen') actie = <span className="muted small">{b4Tekst(data, s)}</span>
        else if (a.some((x) => UITGEZET.includes(x)))
          actie = (
            <>
              {a.includes('go_gevraagd') && <span className="pill p-busy" style={{ marginRight: 6 }}>go-gesprek gevraagd</span>}
              <button className="btn sm ghost" onClick={() => { setTekst(''); setVenster({ m, s, actie: a.find((x) => UITGEZET.includes(x))! }) }}>
                {a.includes('go_geven') ? 'Go geven' : a.includes('akkoord') ? 'Akkoord' : 'Afronden'}
              </button>
            </>
          )
        else if (a.includes('go_aanvragen')) actie = <button className="btn sm ghost" onClick={() => aanvragen(m)}>Go-gesprek aanvragen</button>
        else if (a.includes('go_gevraagd')) actie = <span className="pill p-busy">go-gesprek gevraagd</span>
        else if (zelf && m.afsluiting === 'go') actie = <span className="muted small">Go-gesprek aanvragen kan als alle clusters beheerst en bevestigd zijn.</span>
        else if (tr && m.code === 'A') actie = <span className="muted small">{logboek ? cwoStatus(logboek) : 'nog geen CWO C-logboek'}</span>
        else actie = <span className="muted small">{m.afsluiting === 'go' ? 'Go geven: alleen een opleider.' : m.afsluiting === 'akkoord' ? 'Akkoord: alleen een opleider.' : 'Afronden: een HI of opleider.'}</span>
        return (
          <div className="ms stack" key={m.id}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><Tag code={m.code} klein /> <span>{m.afsluiting === 'stappen' ? m.naam + ' · ' + (m.pvb ?? '') : label}</span></span>
            <span style={{ paddingLeft: 32, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>{actie}</span>
          </div>
        )
      })}
      {zelf && (
        <p className="muted small" style={{ margin: '8px 0 0' }}>
          {tr
            ? 'Voor B (PvB 4.1) en D (PvB 4.8) vraag je een go-gesprek aan als alle clusters beheerst en bevestigd zijn. Na de go volgt de PvB; een opleider zet de uitslag.'
            : 'A en B rondt een HI of opleider af. Voor C (PvB 4.4) en D (Kampmanagement 4) vraag je een go-gesprek aan als alle clusters beheerst en bevestigd zijn. Na de go volgt de PvB; een opleider zet de uitslag.'}
        </p>
      )}
      {venster && (
        <Venster
          titel={venster.actie === 'go_geven' ? 'Go geven op module ' + venster.m.code : venster.actie === 'akkoord' ? (tr ? TRAINER_MODULE[venster.m.code]?.mijl : null) ?? 'Akkoord' : 'Module ' + venster.m.code + ' afronden'}
          ok={venster.actie === 'go_geven' ? 'Go geven' : venster.actie === 'akkoord' ? 'Akkoord' : 'Afronden'}
          bezig={bezig}
          okUit={ineens && !tekst.trim()}
          opOk={bevestig}
          sluit={() => setVenster(null)}
        >
          <p style={{ marginTop: 0 }}>
            {venster.actie === 'go_geven'
              ? <>Je geeft {naam} de go voor <b>{venster.m.pvb ?? 'de PvB'}</b> ({venster.m.naam}). De module staat daarna op <b>{goOpen(venster.m)}</b>; na de PvB zet een opleider de uitslag.</>
              : venster.actie === 'akkoord'
                ? 'Geef als opleider akkoord op module ' + venster.m.code + ' (' + (TRAINER_MODULE[venster.m.code]?.afs ?? venster.m.naam) + ').'
                : <>Je rondt <b>{venster.m.naam}</b> af voor {naam}. Je kunt het later weer intrekken.</>}
          </p>
          {ineens && (
            <div className="waarschuwing">
              <b>Let op:</b> je zet nu de hele module op 100%. Alle clusters komen op "beheerst" (bevestigd)
              {venster.s ? <> — nu {venster.s.beheerst} van {venster.s.totaal} beheerst{venster.s.niet_bevestigd ? ', ' + venster.s.niet_bevestigd + ' niet bevestigd' : ''}</> : null}.
              Na intrekken blijven de clusters op "beheerst" staan.
            </div>
          )}
          <div className="fld">
            <span>{ineens ? 'Waarom zet je de hele module op 100%? (verplicht, zichtbaar voor ' + wie + ')' : 'Toelichting (mag leeg)'}</span>
            <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} />
          </div>
        </Venster>
      )}
    </div>
  )
}
