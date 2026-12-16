import { useState, type ReactNode } from 'react'
import { supabase } from './lib/supabase'
import { KADERFUNCTIE, STAND, STKLAS, bereik, dag, datum, initialen, melding, vandaag, type Ik, type Module, type Stand, type Weergave } from './lib/data'
import { ga, type Route } from './lib/route'
import { huidigeWeek, useCoachModules, useTraject, volgendeWeek, type TrajectData, type Week } from './lib/traject'
import { CoachBlok, WeekPil, coachRegel } from './coach'
import { Balk, Tag, Venster, toast } from './onderdelen'
import B4, { b4Tekst } from './B4'
import WeekScherm from './Week'
import TrainerScherm from './Trainer'

type Props = { route: Extract<Route, { scherm: 'traject' | 'week' }>; ik: Ik; weergave: Weergave; modules: Module[]; tModules: Module[] }

// Het traject van één kaderlid, zoals in demo v0.9: tabbladen Traject, Weken en Tijdlijn,
// met rechts de zijkolom Deze week, Mijlpalen en Opmerking plaatsen.
export default function Traject({ route, ik, weergave, modules, tModules }: Props) {
  const { data, fout, laden } = useTraject(route.deelname)
  const terug = weergave !== 'kaderlid' && (
    <button className="link" onClick={() => ga('/')}>
      ‹ {weergave === 'hi' ? 'Mijn kaderleden' : 'Alle kaderleden'}
    </button>
  )
  if (fout) return <>{terug}<p className="melding">{fout}</p></>
  if (data === undefined) return <p className="muted">Laden…</p>
  if (data === null)
    return (
      <>
        {terug}
        <div className="card">Dit traject kun je (nu) niet inzien. Een coach of HI ziet een traject alleen zolang de week open is.</div>
      </>
    )

  if (data.deelname.traject === 'trainer')
    return <TrainerScherm data={data} laden={laden} ik={ik} weergave={weergave} modules={tModules} tab={route.scherm === 'week' ? 'momenten' : route.tab} weekId={route.scherm === 'week' ? route.inzet : null} />
  const tab = route.scherm === 'week' ? 'weken' : route.tab
  return <Scherm data={data} laden={laden} ik={ik} weergave={weergave} modules={modules} tab={tab} weekId={route.scherm === 'week' ? route.inzet : null} terug={terug} />
}

type SchermProps = {
  data: TrajectData
  laden: () => Promise<void>
  ik: Ik
  weergave: Weergave
  modules: Module[]
  tab: string
  weekId: string | null
  terug: ReactNode
}

function Scherm({ data, laden, ik, weergave, modules, tab, weekId, terug }: SchermProps) {
  const zelf = data.deelname.profiel_id === ik.id
  const w = huidigeWeek(data)
  const bevoegd = useCoachModules(w?.id)
  const basis = '/traject/' + data.deelname.id
  const functie = data.weken.find((x) => x.kaderfunctie)?.kaderfunctie
  const week = weekId ? data.weken.find((x) => x.id === weekId) : null

  let main
  if (tab === 'weken') main = week ? <WeekScherm week={week} data={data} ik={ik} weergave={weergave} modules={modules} laden={laden} terug={() => ga(basis + '/weken')} /> : <Weken data={data} zelf={zelf} basis={basis} />
  else if (tab === 'tijdlijn') main = <TijdlijnLijst regels={data.tijdlijn} laden={laden} />
  else main = <TrajectTab data={data} ik={ik} weergave={weergave} modules={modules} week={w} bevoegd={bevoegd} laden={laden} />

  return (
    <>
      {terug}
      <div className="dgrid">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
            <span className="av" style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(data.deelname.naam)}</span>
            <div>
              <h1 style={{ fontSize: 30 }}>{zelf ? 'Mijn traject' : data.deelname.naam}</h1>
              <div className="muted small">{functie ? KADERFUNCTIE[functie] + ' · ' : ''}Traject van een kaderlid 2026–2027</div>
            </div>
            <span style={{ marginLeft: 'auto' }}>
              <span className="pill prof-k">Profiel: kaderlid</span>
            </span>
          </div>
          <div className="tabs">
            {[['traject', 'Traject'], ['weken', 'Weken'], ['tijdlijn', 'Tijdlijn']].map(([a, b]) => (
              <button key={a} className={tab === a ? 'on' : ''} onClick={() => ga(a === 'traject' ? basis : basis + '/' + a)}>
                {b}
              </button>
            ))}
          </div>
          {main}
        </div>
        <aside className="side">
          <DezeWeek data={data} zelf={zelf} week={w} bevoegd={bevoegd} modules={modules} basis={basis} />
          <Mijlpalen data={data} ik={ik} weergave={weergave} zelf={zelf} week={w} modules={modules} laden={laden} />
          <Opmerking data={data} zelf={zelf} laden={laden} basis={basis} />
        </aside>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------
// Tabblad Traject: modules, clusters en indicatoren
// ---------------------------------------------------------------------
export function tellen(data: TrajectData, m: Module) {
  if (m.afsluiting === 'stappen') {
    const n = data.b4?.stappen.length ?? 0
    return { d: n, b: data.b4?.start_go_op && n < 4 ? 1 : 0, n: 4 }
  }
  let d = 0, b = 0
  for (const c of m.clusters) {
    const s = data.stand.get(c.id)
    if (s === 'beheerst') d++
    else if (s === 'mee_bezig') b++
  }
  return { d, b, n: m.clusters.length }
}

function ModuleStand({ data, m }: { data: TrajectData; m: Module }) {
  const mp = data.mijlpalen.find((x) => x.module_id === m.id)
  if (m.afsluiting === 'stappen') {
    const kl = mp ? 'p-done' : data.b4?.start_go_op ? 'p-busy' : data.b4 ? 'p-go' : 'p-off'
    return <span className={'pill ' + kl}>{b4Tekst(data, !!mp)}</span>
  }
  if (mp) return mp.soort === 'go' ? <span className="pill p-go">go gegeven</span> : <span className="pill p-done">afgerond</span>
  const r = tellen(data, m)
  return r.d + r.b ? <span className="pill p-busy">mee bezig</span> : <span className="pill p-off">nog niet gestart</span>
}

const VOLGENDE: Record<Stand, Stand> = { nog_niet: 'mee_bezig', mee_bezig: 'beheerst', beheerst: 'nog_niet' }

function TrajectTab(p: { data: TrajectData; ik: Ik; weergave: Weergave; modules: Module[]; week: Week | null; bevoegd: Set<string> | null; laden: () => Promise<void> }) {
  const { data, ik, week } = p
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ind, setInd] = useState<Record<string, boolean>>({})
  const zelf = data.deelname.profiel_id === ik.id
  const staf = p.weergave === 'staf'
  const magFocus = !!week && !week.afgesloten && (zelf || week.coach_id === ik.id)
  const inWeek = new Set(week?.focus.map((f) => f.cluster_id))

  async function cyclus(cluster: string, nu: Stand) {
    const nieuw = VOLGENDE[nu]
    const { error } = await supabase!.rpc('corrigeer_clusterstand', { p_deelname: data.deelname.id, p_cluster: cluster, p_stand: nieuw })
    if (error) return toast(melding(error))
    toast('Stand bijgewerkt')
    p.laden()
  }
  async function focus(cluster: string, naam: string) {
    if (!week) return
    const { error } = await supabase!.rpc('voeg_focus_toe', { p_inzet: week.id, p_cluster: cluster })
    if (error) return toast(melding(error))
    toast(naam + ' is focus deze week')
    p.laden()
  }

  return (
    <>
      <p className="muted small" style={{ marginTop: 0 }}>
        Per cluster zie je waar {zelf ? 'je' : 'het kaderlid'} staat. De indicatoren eronder zijn houvast voor het gesprek, geen afvinklijst.
      </p>
      {p.modules.map((m) => {
        const r = tellen(data, m)
        const o = !!open[m.id]
        return (
          <div className="mod" key={m.id}>
            <button aria-expanded={o} onClick={() => setOpen((x) => ({ ...x, [m.id]: !o }))}>
              <Tag code={m.code} />
              <div>
                <h2>{m.naam}</h2>
                {m.doel && <div className="muted small">{m.doel}</div>}
                <div style={{ maxWidth: 320, marginTop: 6 }}>
                  <Balk {...r} />
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <ModuleStand data={data} m={m} />
                <div className="muted small" style={{ marginTop: 4 }}>
                  {r.d}/{r.n} {m.afsluiting === 'stappen' ? 'stappen' : 'clusters'} {o ? '▴' : '▾'}
                </div>
              </div>
            </button>
            {o && m.afsluiting === 'stappen' && <B4 data={data} ik={ik} weergave={p.weergave} module={m} modules={p.modules} laden={p.laden} />}
            {o && m.afsluiting !== 'stappen' && (
              <div className="cls">
                {m.clusters.map((c) => {
                  const s = data.stand.get(c.id) ?? 'nog_niet'
                  const oi = !!ind[c.id]
                  return (
                    <div className="clr" key={c.id}>
                      <div className="clt">
                        <span style={{ fontWeight: 600 }}>{c.naam}</span>
                        <span className="acts">
                          {week && !week.afgesloten && (inWeek.has(c.id) ? (
                            <span className="pill p-go">focus deze week</span>
                          ) : magFocus && p.bevoegd?.has(m.id) && (week.focus.length < 3) ? (
                            <button className="addw" onClick={() => focus(c.id, c.naam)}>+ focus</button>
                          ) : null)}
                          {staf ? (
                            <button className={'st ' + STKLAS[s]} title="Klik om de stand te wijzigen" onClick={() => cyclus(c.id, s)}>
                              {STAND[s]}
                            </button>
                          ) : (
                            <span className={'st ' + STKLAS[s]}>{STAND[s]}</span>
                          )}
                        </span>
                      </div>
                      <button className="link small" onClick={() => setInd((x) => ({ ...x, [c.id]: !oi }))}>
                        {oi ? '▴ verberg' : '▾ toon'} {c.indicatoren.length} indicatoren
                      </button>
                      {oi && (
                        <ul className="il">
                          {c.indicatoren.map((t, i) => (
                            <li key={i}>{t.tekst}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------------
// Tabblad Weken
// ---------------------------------------------------------------------
function Weken({ data, zelf, basis }: { data: TrajectData; zelf: boolean; basis: string }) {
  const v = volgendeWeek(data)
  return (
    <div className="wk">
      {zelf && v && (
        <div className="card">
          <div style={{ fontWeight: 600 }}>
            Volgende week: {v.activiteiten.naam} · {v.locaties.naam}
          </div>
          <div className="muted small">
            {bereik(v.activiteiten)} · coach (vastgesteld door de opleiders): {coachRegel(v, data.rollen)}
          </div>
          <div className="muted small" style={{ marginTop: 4 }}>
            De week gaat vanzelf open op {datum(v.activiteiten.start, true)}. Daarna kies je samen met je coach je focus.
          </div>
        </div>
      )}
      {data.weken
        .filter((w) => w.activiteiten.start <= vandaag() || w.open || w.focus.length)
        .map((w) => (
          <button className="wkc" key={w.id} onClick={() => ga(basis + '/week/' + w.id)}>
            <div>
              <div style={{ fontWeight: 600 }}>
                {w.activiteiten.naam} · {w.locaties.naam}
              </div>
              <div className="muted small">
                {bereik(w.activiteiten)} · coach {coachRegel(w, data.rollen)} · {w.focus.length} focusclusters
                {w.kaderfunctie ? ' · ' + KADERFUNCTIE[w.kaderfunctie].toLowerCase() : ''}
              </div>
            </div>
            <WeekPil w={w} />
          </button>
        ))}
      {!data.weken.length && <div className="card muted">Nog geen weken. Je weken komen uit het rooster.</div>}
    </div>
  )
}


// ---------------------------------------------------------------------
// Tabblad Tijdlijn
// ---------------------------------------------------------------------
export function TijdlijnLijst({ regels, laden }: { regels: TrajectData['tijdlijn']; laden: () => Promise<void> }) {
  const [bewerk, setBewerk] = useState<{ id: string; tekst: string } | null>(null)
  async function opslaan() {
    if (!bewerk || !bewerk.tekst.trim()) return
    const { error } = await supabase!.from('opmerkingen').update({ tekst: bewerk.tekst.trim() }).eq('id', bewerk.id)
    if (error) return toast(melding(error))
    setBewerk(null)
    toast('Opmerking bijgewerkt')
    laden()
  }
  if (!regels.length) return <p className="muted">Nog niets op de tijdlijn.</p>
  return (
    <div className="tl">
      {regels.map((e, i) => (
        <div className={'tli' + (e.mijlpaal ? ' m' : '')} key={i}>
          <div className="muted small">
            {dag(e.op)} · {e.wie}
            {e.bewerkt && ' · bewerkt'}
            {e.eigen && e.opmerking_id && bewerk?.id !== e.opmerking_id && (
              <>
                {' · '}
                <button className="link small" style={{ padding: 0 }} onClick={() => setBewerk({ id: e.opmerking_id!, tekst: e.tekst })}>
                  bewerk
                </button>
              </>
            )}
          </div>
          {bewerk && bewerk.id === e.opmerking_id ? (
            <div style={{ marginTop: 6 }}>
              <textarea rows={3} value={bewerk.tekst} onChange={(x) => setBewerk({ ...bewerk, tekst: x.target.value })} />
              <div className="inl">
                <button className="btn sm" onClick={opslaan}>Opslaan</button>
                <button className="btn sm ghost" onClick={() => setBewerk(null)}>Annuleren</button>
              </div>
            </div>
          ) : (
            <div style={{ whiteSpace: 'pre-wrap' }}>{e.tekst}</div>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------
// Zijkolom
// ---------------------------------------------------------------------
function DezeWeek(p: { data: TrajectData; zelf: boolean; week: Week | null; bevoegd: Set<string> | null; modules: Module[]; basis: string }) {
  const w = p.week
  const v = volgendeWeek(p.data)
  const wacht = w ? w.focus.filter((f) => f.zelf_stand && !f.bevestigd_op).length : 0
  const cl = (id: string) => {
    for (const m of p.modules) {
      const c = m.clusters.find((x) => x.id === id)
      if (c) return { m, c }
    }
    return null
  }
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Deze week</h3>
        {w && <WeekPil w={w} />}
      </div>
      {w ? (
        <>
          <div className="muted small" style={{ margin: '4px 0' }}>
            {w.activiteiten.naam} · {w.locaties.naam}
          </div>
          <CoachBlok week={w} rollen={p.data.rollen} modules={p.modules} bevoegd={p.bevoegd} titel={p.zelf ? undefined : 'Coach deze week'} />
          <div className="small" style={{ fontWeight: 600, margin: '10px 0 2px' }}>Focus</div>
          {w.focus.map((f) => {
            const x = cl(f.cluster_id)
            return (
              <div className="ind" key={f.id}>
                {x && <Tag code={x.m.code} klein />}
                <span className="t">
                  {x?.c.naam}
                  <span className="muted small" style={{ display: 'block' }}>
                    {f.bevestigd_stand ? 'bevestigd: ' + STAND[f.bevestigd_stand] : f.zelf_stand ? 'ter bevestiging bij de coach' : 'mee bezig deze week'}
                  </span>
                </span>
              </div>
            )
          })}
          {!w.focus.length && <p className="muted small">Nog geen focus gekozen.</p>}
          {wacht > 0 && !p.zelf && (
            <div className="lock" style={{ color: 'var(--w)' }}>
              {wacht} cluster(s) wachten op bevestiging
            </div>
          )}
          <button className="btn" style={{ marginTop: 10, width: '100%' }} onClick={() => ga(p.basis + '/week/' + w.id)}>
            Week openen
          </button>
        </>
      ) : (
        <>
          <p className="muted small">Geen open week.</p>
          {p.zelf && v && (
            <p className="small">
              Volgende week: {v.activiteiten.naam} · {v.locaties.naam}, coach {coachRegel(v, p.data.rollen)}
            </p>
          )}
        </>
      )}
    </div>
  )
}

function Mijlpalen(p: { data: TrajectData; ik: Ik; weergave: Weergave; zelf: boolean; week: Week | null; modules: Module[]; laden: () => Promise<void> }) {
  const { data } = p
  const staf = p.weergave === 'staf'
  const magAfronden = staf || (p.weergave === 'hi' && p.week?.coach_id === p.ik.id)
  const [venster, setVenster] = useState<{ soort: 'afronden' | 'go'; m: Module } | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)

  async function bevestig() {
    if (!venster) return
    setBezig(true)
    const { error } = await supabase!.rpc('sluit_module_af', { p_deelname: data.deelname.id, p_module: venster.m.id, p_toelichting: tekst.trim() || null })
    setBezig(false)
    if (error) return toast(melding(error))
    toast(venster.soort === 'go' ? 'Go gegeven' : 'Module ' + venster.m.code + ' afgerond')
    setVenster(null)
    setTekst('')
    p.laden()
  }
  async function aanvragen(m: Module) {
    const { error } = await supabase!.from('go_aanvragen').insert({ deelname_id: data.deelname.id, module_id: m.id })
    if (error) return toast(melding(error))
    toast('Go-gesprek aangevraagd bij de opleiders')
    p.laden()
  }
  async function intrekken(id: string) {
    if (!window.confirm('Deze mijlpaal intrekken? Hij blijft zichtbaar op de tijdlijn.')) return
    const { error } = await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: id })
    if (error) return toast(melding(error))
    toast('Mijlpaal ingetrokken')
    p.laden()
  }

  return (
    <div className="card">
      <h3>Mijlpalen</h3>
      {p.modules.map((m) => {
        const mp = data.mijlpalen.find((x) => x.module_id === m.id)
        const gevraagd = data.goOpen.has(m.id)
        if (m.afsluiting === 'stappen' && !mp)
          return (
            <div className="ms" key={m.id}>
              <span><Tag code={m.code} /> <span style={{ marginLeft: 6 }}>{m.naam} (stappen)</span></span>
              <span style={{ flex: 'none', textAlign: 'right' }}><span className="muted small">{b4Tekst(data, false)}</span></span>
            </div>
          )
        const label = m.afsluiting === 'go' ? 'Go op ' + m.naam + (m.pvb ? ' (' + m.pvb + ')' : '') : m.naam + ' afgerond'
        let actie
        if (mp)
          actie = (
            <>
              <span className={'pill ' + (mp.soort === 'go' ? 'p-go' : 'p-done')}>{mp.soort === 'go' ? 'go gegeven' : 'afgerond'}</span>
              <span className="dt">
                {dag(mp.op)}
                {mp.door_p ? ' · ' + mp.door_p.naam : ''}
              </span>
              {staf && (
                <button className="link small" style={{ padding: 0 }} onClick={() => intrekken(mp.id)}>
                  intrekken
                </button>
              )}
            </>
          )
        else if (m.afsluiting === 'coach' && magAfronden)
          actie = <button className="btn sm ghost" onClick={() => setVenster({ soort: 'afronden', m })}>Afronden</button>
        else if (m.afsluiting === 'go' && staf)
          actie = (
            <>
              {gevraagd && <span className="pill p-busy" style={{ marginRight: 6 }}>gevraagd</span>}
              <button className="btn sm ghost" onClick={() => setVenster({ soort: 'go', m })}>Go geven</button>
            </>
          )
        else if (m.afsluiting === 'go' && p.zelf)
          actie = gevraagd ? (
            <span className="pill p-busy">go-gesprek gevraagd</span>
          ) : (
            <button className="btn sm ghost" onClick={() => aanvragen(m)}>Go-gesprek aanvragen</button>
          )
        else
          actie = <span className="muted small">{m.afsluiting === 'go' ? (gevraagd ? 'go-gesprek gevraagd' : 'go door opleider') : 'door coach'}</span>
        return (
          <div className="ms" key={m.id}>
            <span><Tag code={m.code} /> <span style={{ marginLeft: 6 }}>{m.afsluiting === 'stappen' ? m.naam + ' afgerond' : label}</span></span>
            <span style={{ flex: 'none', textAlign: 'right' }}>{actie}</span>
          </div>
        )
      })}
      {venster && (
        <Venster
          titel={venster.soort === 'go' ? 'Go geven op module ' + venster.m.code : 'Module ' + venster.m.code + ' afronden'}
          ok={venster.soort === 'go' ? 'Go geven' : 'Afronden'}
          bezig={bezig}
          opOk={bevestig}
          sluit={() => setVenster(null)}
        >
          {venster.soort === 'go' ? (
            <p style={{ marginTop: 0 }}>
              Met de go mag {data.deelname.naam} verder{venster.m.pvb ? <> richting <b>{venster.m.pvb}</b></> : ''}. Alleen opleiders en OiO's kunnen dit.
            </p>
          ) : (
            <p style={{ marginTop: 0 }}>
              Je rondt <b>{venster.m.naam}</b> af voor {data.deelname.naam}. Dat kan ook als niet alle clusters op "beheerst" staan: het oordeel ligt bij jou.
            </p>
          )}
          <div className="fld">
            <span>Toelichting</span>
            <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} />
          </div>
        </Venster>
      )}
    </div>
  )
}

export function Opmerking({ data, zelf, laden, basis }: { data: TrajectData; zelf: boolean; laden: () => Promise<void>; basis: string }) {
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  async function plaats() {
    if (!tekst.trim()) return
    setBezig(true)
    const { error } = await supabase!.from('opmerkingen').insert({ deelname_id: data.deelname.id, tekst: tekst.trim() })
    setBezig(false)
    if (error) return toast(melding(error))
    setTekst('')
    toast('Opmerking geplaatst')
    await laden()
    ga(basis + '/tijdlijn')
  }
  return (
    <div className="card">
      <h3>Opmerking plaatsen</h3>
      <textarea
        rows={3}
        value={tekst}
        onChange={(e) => setTekst(e.target.value)}
        placeholder={zelf ? 'Bijv. reflectie of vraag aan je begeleider' : 'Opmerking voor ' + data.deelname.naam.split(' ')[0] + ', zichtbaar voor ' + (data.deelname.traject === 'trainer' ? 'de TiO' : 'het kaderlid')}
      />
      <button className="btn" style={{ marginTop: 8 }} onClick={plaats} disabled={bezig || !tekst.trim()}>
        Plaatsen
      </button>
      <p className="muted small" style={{ margin: '8px 0 0' }}>
        Komt op de tijdlijn. {data.deelname.traject === 'trainer' ? 'De TiO' : 'Het kaderlid'} ziet alles wat over hem of haar geschreven wordt.
      </p>
    </div>
  )
}

