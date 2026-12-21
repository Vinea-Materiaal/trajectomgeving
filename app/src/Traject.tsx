import { useState } from 'react'
import { supabase } from './lib/supabase'
import {
  STAND, STKLAS, TRAINER_MODULE, activiteitenOp, begeleidt, dag, goOpen, initialen, melding, vandaag,
  type Activiteit, type Ik, type Module, type Stand,
} from './lib/data'
import { ga, onthoud } from './lib/route'
import { GEEN_FILTER, balkVan, ligtVast, statusVan, telling, useTijdlijn, useTraject, type Filter, type ModuleStatus, type TrajectData } from './lib/traject'
import { status as cwoStatus, useLogboek } from './lib/cwo5'
import { Balk, DatumVeld, Tag, Venster, Vraag, Weghalen, fout, naarDb, toast } from './onderdelen'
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
  const [open, setOpen] = useState<Record<string, boolean>>({})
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
  // Een module openklappen en ernaartoe scrollen (vanuit de kaart of het blok "Nu")
  const naarModule = (code: string) => {
    const m = modules.find((x) => x.code === code)
    if (!m) return
    setOpen((x) => ({ ...x, [m.id]: true }))
    if (tab === 'tijdlijn') ga(basis)
    setTimeout(() => document.getElementById('mod-' + code)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const naarVastleggen = () => {
    document.getElementById('vastleggen')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setTimeout(() => (document.getElementById('vastleggen-tekst') as HTMLTextAreaElement | null)?.focus({ preventScroll: true }), 400)
  }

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
          </div>
          {zelf ? <Nu data={data} modules={modules} naarModule={naarModule} /> : (
          <div className="lock" style={{ marginTop: 12 }}>
            {i?.laatst_door ? (
              <>
                Laatst begeleid door <b>{i.laatst_door}</b>
                {i.laatst_functie ? ' (' + i.laatst_functie + ')' : ''} op {dag(i.laatst_op!)}.
                {zelf && ' Met vragen kun je bij deze begeleider terecht.'}
              </>
            ) : (
              <>Nog niet begeleid.</>
            )}
          </div>
          )}
          <div className="tabs">
            {[['traject', 'Traject'], ['tijdlijn', 'Tijdlijn']].map(([a, b]) => (
              <button key={a} className={tab === a ? 'on' : ''} onClick={() => ga(a === 'traject' ? basis : basis + '/' + a)}>{b}</button>
            ))}
          </div>
          {tab === 'tijdlijn' ? (
            <Tijdlijn data={data} versie={versie} opnieuw={opnieuw} />
          ) : (
            <TrajectTab data={data} ik={ik} modules={modules} zelf={zelf} beg={beg} opnieuw={opnieuw} open={open} setOpen={setOpen} naarModule={naarModule} />
          )}
        </div>
        <aside className="side">
          <Vastleggen data={data} zelf={zelf} opnieuw={async () => { await opnieuw(); ga(basis + '/tijdlijn') }} />
          <Afronding data={data} modules={modules} zelf={zelf} opnieuw={opnieuw} />
        </aside>
      </div>
      {(zelf || beg) && <button className="fab" onClick={naarVastleggen}>+ Vastleggen</button>}
    </>
  )
}

// Blok "Nu" bovenaan je eigen traject: wat er op dit moment speelt, met een link naar de module
function Nu({ data, modules, naarModule }: { data: TrajectData; modules: Module[]; naarModule: (code: string) => void }) {
  const i = data.info
  const regels: { code: string; tekst: string; uitleg: string }[] = []
  for (const m of modules) {
    const s = data.status.get(m.id)
    if (s?.status === 'klaar') regels.push({ code: m.code, tekst: m.naam + ': ' + statusVan(m, s)[0], uitleg: m.afsluiting === 'coach' ? 'bespreek de afronding met je begeleider' : 'bespreek de go met je begeleider' })
    if (s?.status === 'pvb_open') regels.push({ code: m.code, tekst: m.naam + ': ' + goOpen(m), uitleg: 'na de PvB zet een opleider de uitslag' })
  }
  const nb = modules.filter((m) => (data.status.get(m.id)?.niet_bevestigd ?? 0) > 0)
  const nNb = nb.reduce((n, m) => n + (data.status.get(m.id)?.niet_bevestigd ?? 0), 0)
  return (
    <div className="nu">
      <h3>Nu</h3>
      <ul>
        {regels.map((r) => (
          <li key={r.code + r.tekst}>
            <button className="link" onClick={() => naarModule(r.code)}>{r.code} · {r.tekst}</button> <span className="muted small">— {r.uitleg}</span>
          </li>
        ))}
        {nNb > 0 && (
          <li>
            {nNb} {nNb === 1 ? 'cluster wacht' : 'clusters wachten'} op bevestiging:{' '}
            {nb.map((m, n) => <span key={m.id}>{n ? ', ' : ''}<button className="link" onClick={() => naarModule(m.code)}>{m.code}</button></span>)}
          </li>
        )}
        <li>
          {i?.laatst_door
            ? <>Laatst begeleid door <b>{i.laatst_door}</b>{i.laatst_functie ? ' (' + i.laatst_functie + ')' : ''} op {dag(i.laatst_op!)}. Met vragen kun je daar terecht.</>
            : <>Nog niet begeleid.</>}
        </li>
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------
// Tabblad Traject: modules, clusters en indicatoren
// ---------------------------------------------------------------------
type StandVenster = { soort: 'zet' | 'bevestig' | 'wijzig'; clusters: string[]; stand?: Stand; beheerst: boolean; bevestigdDoor?: string | null; bevestigdOp?: string | null }

function TrajectTab(p: {
  data: TrajectData; ik: Ik; modules: Module[]; zelf: boolean; beg: boolean; opnieuw: () => Promise<void>
  open: Record<string, boolean>; setOpen: (f: (x: Record<string, boolean>) => Record<string, boolean>) => void; naarModule: (code: string) => void
}) {
  const { data, zelf, beg, open, setOpen, naarModule } = p
  const [ind, setInd] = useState<Record<string, boolean>>({})
  const [keuze, setKeuze] = useState<Set<string>>(new Set())
  const [venster, setVenster] = useState<StandVenster | null>(null)
  const [tekst, setTekst] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [bezig, setBezig] = useState(false)
  const mag = zelf || beg
  const tr = data.deelname.traject === 'trainer'

  // Ongedaan maken: de database zet de vorige stand terug, ook een bevestiging (binnen 10 minuten)
  const ongedaan = (clusters: string[]) => async () => {
    const { error } = await supabase!.rpc('zet_stand_terug', { p_deelname: data.deelname.id, p_clusters: clusters })
    if (error) return fout(melding(error))
    toast('Ongedaan gemaakt')
    await p.opnieuw()
  }

  async function zet(cluster: string, stand: Stand, toelichting: string | null, d: string) {
    const { error } = await supabase!.rpc('zet_stand', { p_deelname: data.deelname.id, p_clusters: [cluster], p_stand: stand, p_toelichting: toelichting, p_datum: d })
    if (error) {
      fout(melding(error))
      return false
    }
    toast(beg ? 'Stand gezet en bevestigd' : 'Stand bijgewerkt, wacht op bevestiging', { ongedaan: ongedaan([cluster]) })
    await p.opnieuw()
    return true
  }
  function kies(cluster: string, stand: Stand) {
    const cs = data.stand.get(cluster)
    const nu = cs?.stand ?? 'nog_niet'
    if (stand === nu && !(beg && cs && !cs.bevestigd_op)) return
    // Bevestigd door een ander? Dan eerst een waarschuwing: de bevestiging vervalt.
    const ander = !!cs?.bevestigd_op && cs.bevestigd_door !== p.ik.id && stand !== nu
    const extra = { bevestigdDoor: ander ? cs?.bev?.naam ?? 'een begeleider' : null, bevestigdOp: ander ? cs?.bevestigd_op : null }
    // Een begeleider schrijft bij "beheerst" (of terug vanaf "beheerst") een korte opmerking waarom
    if (beg && (stand === 'beheerst' || nu === 'beheerst')) {
      setTekst('')
      setDatum(vandaag())
      setVenster({ soort: 'zet', clusters: [cluster], stand, beheerst: true, ...extra })
      return
    }
    if (ander) {
      setVenster({ soort: 'wijzig', clusters: [cluster], stand, beheerst: false, ...extra })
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
    else if (venster.soort === 'wijzig') ok = await zet(venster.clusters[0], venster.stand!, null, vandaag())
    else {
      const cl = venster.clusters
      const { error } = await supabase!.rpc('bevestig_stand', { p_deelname: data.deelname.id, p_clusters: cl, p_toelichting: tekst.trim() || null })
      ok = !error
      if (error) fout(melding(error))
      else {
        toast(cl.length === 1 ? 'Bevestigd' : cl.length + ' clusters bevestigd', { ongedaan: ongedaan(cl) })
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
      <Trajectkaart traject={data.deelname.traject} modules={p.modules} opKies={naarModule} inklapbaar />
      <div className="legenda" aria-hidden="true">
        <span><i style={{ background: 'var(--done)' }} />beheerst</span>
        <span><i style={{ background: 'var(--busy)' }} />mee bezig</span>
      </div>
      {p.modules.map((m) => {
        const s = data.status.get(m.id)
        const r = balkVan(s)
        const o = !!open[m.id]
        const info = tr ? TRAINER_MODULE[m.code] : null
        const gekozen = m.clusters.filter((c) => keuze.has(c.id))
        const [stTxt, stKl] = m.afsluiting === 'stappen' ? [b4Tekst(data, s), statusVan(m, s)[1]] : statusVan(m, s)
        const vast = ligtVast(s)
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
                <span className={'pill ' + stKl}>{stTxt}</span>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {vast && s?.afgerond_op ? dag(s.afgerond_op) : telling(m, s)} {o ? '▴' : '▾'}
                </div>
                {(s?.niet_bevestigd ?? 0) > 0 && <div className="small" style={{ color: 'var(--w)', marginTop: 2 }}>{s!.niet_bevestigd} niet bevestigd</div>}
              </div>
            </button>
            {o && m.afsluiting === 'stappen' && <B4 data={data} status={s} modules={p.modules} opnieuw={p.opnieuw} />}
            {o && m.afsluiting !== 'stappen' && (
              <div className="cls">
                {vast && (
                  <p className="vast">
                    {s?.status === 'pvb_open'
                      ? 'De go is gegeven: de stand ligt vast. Bij "gezakt" gaat hij weer open.'
                      : 'Module afgerond: de stand ligt vast. Wil je iets wijzigen, trek dan eerst de afronding in.'}
                  </p>
                )}
                {m.clusters.map((c) => {
                  const cs = data.stand.get(c.id)
                  const st = cs?.stand ?? 'nog_niet'
                  const nb = !!cs && st !== 'nog_niet' && !cs.bevestigd_op
                  const oi = !!ind[c.id]
                  return (
                    <div className="clr" key={c.id}>
                      <div className="clt">
                        <span style={{ fontWeight: 600 }}>
                          {beg && nb && !vast && (
                            <input type="checkbox" style={{ width: 18, height: 18, marginRight: 8, verticalAlign: '-3px' }} aria-label={'Selecteer ' + c.naam + ' om te bevestigen'}
                              checked={keuze.has(c.id)}
                              onChange={(e) => setKeuze((k) => { const n = new Set(k); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                          )}
                          {c.naam}
                        </span>
                        <span className="acts">
                          {mag && !vast
                            ? (['nog_niet', 'mee_bezig', 'beheerst'] as Stand[]).map((x) => (
                                <button key={x} className={'st ' + (x === st ? STKLAS[x] : 'none')}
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
                {beg && !vast && (s?.niet_bevestigd ?? 0) > 0 && (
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
          titel={venster.soort === 'bevestig' ? 'Stand bevestigen' : venster.soort === 'wijzig' ? 'Bevestigde stand wijzigen' : 'Stand zetten'}
          ok={venster.soort === 'bevestig' ? 'Bevestigen' : venster.soort === 'wijzig' ? 'Wijzigen' : 'Opslaan'}
          bezig={bezig}
          vuil={!!tekst.trim()}
          okUit={venster.beheerst && !tekst.trim()}
          opOk={bevestig}
          sluit={() => setVenster(null)}
        >
          <p style={{ marginTop: 0 }}>
            {venster.clusters.map((id) => {
              const x = naamVan(id)
              return x ? x.m.code + ' · ' + x.c.naam : ''
            }).join(', ')}
            {venster.soort !== 'bevestig' && <> → <b>{STAND[venster.stand!]}</b></>}
            {venster.soort === 'bevestig' && venster.clusters.length > 1 && <span className="muted small"> (één opmerking voor allemaal)</span>}
          </p>
          {venster.bevestigdDoor && (
            <div className="waarschuwing">
              <b>Let op:</b> deze stand is bevestigd door {venster.bevestigdDoor}{venster.bevestigdOp ? ' op ' + dag(venster.bevestigdOp) : ''}.
              Wijzig je hem, dan vervalt die bevestiging.
            </div>
          )}
          {venster.soort !== 'wijzig' && (
            <>
              <div className="fld">
                <span>Waarom? {venster.beheerst ? '(verplicht bij "beheerst")' : '(mag leeg)'}</span>
                <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Bijv. wat je in de praktijk zag" />
              </div>
              {venster.soort === 'zet' && <DatumVeld label="Wanneer" waarde={datum} zet={setDatum} />}
              <p className="muted small" style={{ margin: 0 }}>Je naam en functie komen erbij te staan, ook op de tijdlijn.</p>
            </>
          )}
          {venster.soort === 'wijzig' && <p className="muted small" style={{ margin: 0 }}>Vergissing? Direct daarna kun je het ongedaan maken; dan staat de bevestiging er weer.</p>}
        </Venster>
      )}
    </>
  )
}

// ---------------------------------------------------------------------
// Tabblad Tijdlijn, met filters, gegroepeerd per activiteit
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
    if (error) return fout(melding(error))
    setBewerk(null)
    toast('Bijgewerkt')
    opnieuw()
  }
  const [weg, setWeg] = useState<string | null>(null)
  async function verwijder() {
    if (!weg) return
    const { error } = await supabase!.from('registraties').delete().eq('id', weg)
    setWeg(null)
    if (error) return fout(melding(error))
    toast('Verwijderd')
    opnieuw()
  }

  return (
    <>
      <div className="inl" style={{ flexWrap: 'wrap', gap: 8, margin: '0 0 14px', alignItems: 'flex-end' }}>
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
        <label className="small muted" style={{ flex: '0 1 160px', display: 'grid', gap: 2 }}>Van
          <input type="date" value={f.van} onChange={(e) => zet('van', e.target.value)} />
        </label>
        <label className="small muted" style={{ flex: '0 1 160px', display: 'grid', gap: 2 }}>Tot en met
          <input type="date" value={f.tot} onChange={(e) => zet('tot', e.target.value)} />
        </label>
        {(f.soort || f.activiteit || f.van || f.tot) && <button className="btn sm ghost" onClick={() => setF(GEEN_FILTER)}>Wis filters</button>}
      </div>
      {regels === null ? (
        <p className="muted">Laden…</p>
      ) : !regels.length ? (
        <p className="muted">Niets op de tijdlijn{f.soort || f.activiteit || f.van || f.tot ? ' met deze filters' : ''}.</p>
      ) : (
        <div className="tl">
          {regels.map((e, n) => {
            const kop = n === 0 || regels[n - 1].activiteit !== e.activiteit
            return (
              <div key={n}>
                {kop && <div className="tlkop">{e.activiteit ?? 'Buiten een activiteit'}</div>}
                <div className={'tli' + (e.mijlpaal ? ' m' : '')}>
                  <div className="muted small">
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
              </div>
            )
          })}
        </div>
      )}
      {weg && <Weghalen wat="Registratie" opOk={verwijder} sluit={() => setWeg(null)} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Zijkolom: vastleggen. Wat je typt, blijft als concept bewaard (per traject, in deze browser).
// ---------------------------------------------------------------------
function Vastleggen({ data, zelf, opnieuw }: { data: TrajectData; zelf: boolean; opnieuw: () => Promise<void> }) {
  const sleutel = 'concept.' + data.deelname.id
  const [soort, setSoort] = useState<'gesprek' | 'opmerking'>('gesprek')
  const [label, setLabel] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [act, setAct] = useState('')
  const [tekst, setTekstState] = useState(() => onthoud(sleutel) ?? '')
  const [bezig, setBezig] = useState(false)
  const opDatum: Activiteit[] = activiteitenOp(data.activiteiten, datum)
  const concept = !!tekst.trim()
  const setTekst = (t: string) => {
    setTekstState(t)
    onthoud(sleutel, t)
  }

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
    if (error) return fout(melding(error))
    setTekst('')
    setLabel('')
    setAct('')
    toast('Staat op de tijdlijn')
    opnieuw()
  }
  return (
    <div className="card" id="vastleggen" style={{ scrollMarginTop: 70 }}>
      <h3>Vastleggen</h3>
      <div className="seg" role="group" aria-label="Soort" style={{ marginTop: 0 }}>
        <button className={'sd' + (soort === 'gesprek' ? ' on' : '')} onClick={() => setSoort('gesprek')}>Gesprek</button>
        <button className={'sd' + (soort === 'opmerking' ? ' on' : '')} onClick={() => setSoort('opmerking')}>Opmerking</button>
      </div>
      <div className="inl" style={{ margin: '0 0 8px', flexWrap: 'wrap', gap: 8 }}>
        {soort === 'gesprek' && (
          <select value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Soort gesprek" style={{ flex: '1 1 140px' }}>
            <option value="">Soort gesprek</option>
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
      <textarea id="vastleggen-tekst" rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)}
        placeholder={zelf ? 'Bijv. waar je aan werkte, of een vraag aan je begeleider' : 'Wat is er besproken? Zichtbaar voor ' + data.deelname.naam.split(' ')[0]} />
      {concept && <div className="muted small" style={{ marginTop: 4 }}>Concept: blijft bewaard tot je op Vastleggen klikt.</div>}
      <button className="btn" style={{ marginTop: 8 }} onClick={plaats} disabled={bezig || !tekst.trim()}>Vastleggen</button>
      <p className="muted small" style={{ margin: '8px 0 0' }}>
        {data.deelname.traject === 'trainer' ? 'De TiO' : 'Het kaderlid'} ziet alles wat over hem of haar wordt geschreven.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------
// Zijkolom: afronding per module (knoppen volgen uit de modulestatus)
// Per module de naam en één status uit een vaste rij. Modules met een PvB: go -> "Go PvB … open" -> uitslag
// geslaagd of gezakt (door een opleider); gezakt is terug te draaien. Afronden, go of akkoord terwijl nog niet
// alles beheerst en bevestigd is: waarschuwing en een verplichte reden. Bij elke mijlpaal een datum.
// ---------------------------------------------------------------------
const UITGEZET = ['afronden', 'go_geven', 'akkoord']

function Afronding({ data, modules, zelf, opnieuw }: { data: TrajectData; modules: Module[]; zelf: boolean; opnieuw: () => Promise<void> }) {
  const tr = data.deelname.traject === 'trainer'
  const [venster, setVenster] = useState<{ m: Module; s: ModuleStatus | undefined; actie: string } | null>(null)
  const [tekst, setTekst] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [bezig, setBezig] = useState(false)
  const [vraag, setVraag] = useState<{ soort: 'intrekken' | 'gezakt_terug'; m: Module; s: ModuleStatus } | null>(null)
  const { logboek } = useLogboek({ profiel: tr ? data.deelname.profiel_id : null })
  const naam = data.deelname.naam

  // Staat er nog iets niet op "beheerst" (bevestigd)? Dan gaat de module in één keer naar 100%.
  const nietKlaar = (s: ModuleStatus | undefined) => !!s && (s.beheerst < s.totaal || s.niet_bevestigd > 0)
  const ineens = !!venster && nietKlaar(venster.s)

  async function bevestig() {
    if (!venster) return
    if (ineens && !tekst.trim()) return toast('Schrijf kort waarom je de hele module op 100% zet')
    setBezig(true)
    const { error } = await supabase!.rpc('sluit_module_af', { p_deelname: data.deelname.id, p_module: venster.m.id, p_toelichting: tekst.trim() || null, p_datum: naarDb(datum) })
    setBezig(false)
    if (error) return fout(melding(error))
    toast(venster.actie === 'go_geven' ? 'Go gegeven: ' + goOpen(venster.m) : tr && venster.actie === 'akkoord' ? TRAINER_MODULE[venster.m.code]?.mijl ?? 'Akkoord' : 'Module ' + venster.m.code + ' afgerond')
    setVenster(null)
    setTekst('')
    opnieuw()
  }
  async function doeVraag(reden: string) {
    if (!vraag) return
    const { error } = vraag.soort === 'intrekken'
      ? await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: vraag.s.mijlpaal_id, p_toelichting: reden || null })
      : await supabase!.rpc('trek_uitslag_in', { p_mijlpaal: vraag.s.gezakt_id })
    if (error) return fout(melding(error))
    toast(vraag.soort === 'intrekken' ? 'Afronding ingetrokken' : 'Uitslag teruggedraaid: de go staat weer open')
    setVraag(null)
    opnieuw()
  }

  const wie = tr ? 'de TiO' : 'het kaderlid'

  return (
    <div className="card">
      <h3>{tr ? 'Kwalificatie trainer' : 'Mijlpalen'}</h3>
      {modules.map((m) => {
        const s = data.status.get(m.id)
        const a = s?.acties ?? []
        const naamRegel = m.naam + (m.pvb && !m.pvb.startsWith(m.naam) ? ' · ' + m.pvb : '')
        const [stTxt, stKl] = statusVan(m, s)
        let actie
        if (s && m.afsluiting !== 'stappen' && (s.status === 'pvb_open' || (s.status === 'afgerond' && s.mijlpaal_soort === 'go')))
          actie = <PvbStatus m={m} s={s} naam={naam} opnieuw={opnieuw} />
        else if (s?.status === 'afgerond')
          actie = (
            <>
              <span className="pill p-done">✓ {tr ? TRAINER_MODULE[m.code]?.mijl ?? 'afgerond' : 'afgerond'}</span>
              <span className="dt">{dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
              {a.includes('intrekken') && <button className="link small" style={{ padding: 0 }} onClick={() => setVraag({ soort: 'intrekken', m, s })}>intrekken</button>}
            </>
          )
        else if (m.afsluiting === 'stappen') actie = <span className={'pill ' + statusVan(m, s)[1]}>{b4Tekst(data, s)}</span>
        else
          actie = (
            <>
              <span className={'pill ' + stKl}>{stTxt}</span>
              {a.some((x) => UITGEZET.includes(x)) ? (
                <button className="btn sm ghost" onClick={() => { setTekst(''); setDatum(vandaag()); setVenster({ m, s, actie: a.find((x) => UITGEZET.includes(x))! }) }}>
                  {a.includes('go_geven') ? 'Go geven' : a.includes('akkoord') ? 'Akkoord' : 'Afronden'}
                </button>
              ) : tr && m.code === 'A' ? (
                <span className="muted small">{logboek ? cwoStatus(logboek) : 'nog geen CWO C-logboek'}</span>
              ) : !zelf ? (
                <span className="muted small">{m.afsluiting === 'go' ? 'go: door een opleider' : m.afsluiting === 'akkoord' ? 'akkoord: door een opleider' : 'afronden: HI of opleider'}</span>
              ) : null}
            </>
          )
        return (
          <div className="ms stack" key={m.id}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><Tag code={m.code} klein /> <span>{naamRegel}</span></span>
            <span style={{ paddingLeft: 32, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>{actie}</span>
            {s?.gezakt_id && s.status !== 'pvb_open' && s.status !== 'afgerond' && (
              <span style={{ paddingLeft: 32 }} className="small">
                <span style={{ color: 'var(--w)' }}>{m.pvb ?? 'PvB'} niet gehaald</span>
                <span className="muted"> · {dag(s.gezakt_op!)}</span>
                {a.includes('gezakt_terug') && <> · <button className="link small" style={{ padding: 0 }} onClick={() => setVraag({ soort: 'gezakt_terug', m, s })}>terugdraaien</button></>}
              </span>
            )}
          </div>
        )
      })}
      {venster && (
        <Venster
          titel={venster.actie === 'go_geven' ? 'Go geven op module ' + venster.m.code : venster.actie === 'akkoord' ? (tr ? TRAINER_MODULE[venster.m.code]?.mijl : null) ?? 'Akkoord' : 'Module ' + venster.m.code + ' afronden'}
          ok={venster.actie === 'go_geven' ? 'Go geven' : venster.actie === 'akkoord' ? 'Akkoord' : 'Afronden'}
          bezig={bezig}
          vuil={!!tekst.trim()}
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
          <p className="muted small" style={{ marginTop: 0 }}>Daarna ligt de stand van de clusters vast, tot iemand de {venster.actie === 'go_geven' ? 'go' : 'afronding'} intrekt.</p>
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
          <DatumVeld waarde={datum} zet={setDatum} uitleg="Later ingevuld? Kies de dag waarop het gebeurde." />
        </Venster>
      )}
      {vraag && (
        <Vraag
          titel={vraag.soort === 'intrekken' ? 'Afronding intrekken' : 'Uitslag "gezakt" terugdraaien'}
          ok={vraag.soort === 'intrekken' ? 'Intrekken' : 'Terugdraaien'}
          reden={vraag.soort === 'intrekken' ? 'mag' : undefined}
          opOk={doeVraag}
          sluit={() => setVraag(null)}
        >
          {vraag.soort === 'intrekken'
            ? <>De afronding van <b>{vraag.m.naam}</b> vervalt. Hij blijft zichtbaar op de tijdlijn. De clusters blijven op "beheerst" staan.</>
            : <>De uitslag "gezakt" voor <b>{vraag.m.pvb ?? 'de PvB'}</b> vervalt en de go staat weer open. Doe dit alleen bij een vergissing.</>}
        </Vraag>
      )}
    </div>
  )
}
