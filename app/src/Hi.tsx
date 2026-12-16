import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { INZET_VELDEN, bereik, dag, initialen, isOpen, melding, type Ik, type Inzet, type Module, type Weergave } from './lib/data'
import { ga } from './lib/route'
import { Tag, toast } from './onderdelen'

// Traject van een hoofdinstructeur (fase 3). Geen opleiding maar een ontwikkelinstrument: niets wordt getoetst.

type Niveau = 'nieuw' | 'ontwikkeling' | 'goed' | 'helpen'
type Moment = 'voor' | 'tijdens'
type Scan = { profiel_id: string; seizoen: number; moment: Moment; module_id: string; niveau: Niveau | null; focus: boolean }
type HiTraject = { profiel_id: string; seizoen: number; leerpunten: string | null; eerste_stap: string | null }
type HiWeek = { inzet_id: string; let_op: string | null; reflectie: string | null; feedback: string | null; gedeeld: boolean }
type Notitie = { id: string; inzet_id: string | null; soort: 'week' | 'zelfscan'; tekst: string; aangemaakt_op: string; bewerkt_op: string | null; auteur: { naam: string } | null }
type CollegaWeek = { profiel_id: string; inzet_id: string; activiteit: string; start: string; locatie: string; let_op: string | null; reflectie: string | null; gedeeld: boolean }

const NIVEAU: [Niveau, string][] = [['nieuw', 'Nieuw voor mij'], ['ontwikkeling', 'In ontwikkeling'], ['goed', 'Gaat goed'], ['helpen', 'Kan anderen helpen']]
const NIVEAUNAAM = Object.fromEntries(NIVEAU) as Record<Niveau, string>
const MOMENT: Record<Moment, string> = { voor: 'Vóór het seizoen', tijdens: 'Tijdens het seizoen' }

// Seizoen: het lopende zomerseizoen; vanaf september al het volgende
export const hiSeizoen = () => {
  const d = new Date()
  return d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear()
}

// De laatst ingevulde scan van een HI (tijdens gaat voor vóór)
const laatste = (scans: Scan[], p: string) => {
  const t = scans.filter((s) => s.profiel_id === p && s.moment === 'tijdens' && s.niveau)
  return t.length ? t : scans.filter((s) => s.profiel_id === p && s.moment === 'voor')
}

export function HiTabs({ actief }: { actief: 'kl' | 'mijn' | 'coll' }) {
  return (
    <div className="tabs" style={{ marginTop: 0 }}>
      <button className={actief === 'kl' ? 'on' : ''} onClick={() => ga('/')}>Kaderleden</button>
      <button className={actief === 'mijn' ? 'on' : ''} onClick={() => ga('/hi')}>Mijn HI-traject</button>
      <button className={actief === 'coll' ? 'on' : ''} onClick={() => ga('/hi/collegas')}>Collega-HI's</button>
    </div>
  )
}

// ---------------------------------------------------------------------
// Mijn HI-traject (of dat van een HI die je als opleider/begeleider bekijkt)
// ---------------------------------------------------------------------
export function HiScherm({ ik, weergave, profielId, modules }: { ik: Ik; weergave: Weergave; profielId: string; modules: Module[] }) {
  const zelf = profielId === ik.id
  const op = weergave === 'staf'
  const seizoen = hiSeizoen()
  const [naam, setNaam] = useState('')
  const [traject, setTraject] = useState<HiTraject | null>(null)
  const [scans, setScans] = useState<Scan[]>([])
  const [weken, setWeken] = useState<Inzet[]>([])
  const [hiWeken, setHiWeken] = useState<HiWeek[]>([])
  const [notities, setNotities] = useState<Notitie[]>([])
  const [collegas, setCollegas] = useState<{ id: string; naam: string }[]>([])
  const [moment, setMoment] = useState<Moment>('voor')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [klaar, setKlaar] = useState(false)

  const laden = useCallback(async () => {
    const db = supabase!
    const [p, t, s, w, n, r] = await Promise.all([
      db.from('profielen').select('naam').eq('id', profielId).maybeSingle(),
      db.from('hi_trajecten').select('profiel_id, seizoen, leerpunten, eerste_stap').eq('profiel_id', profielId).eq('seizoen', seizoen).maybeSingle(),
      db.from('hi_zelfscan').select('profiel_id, seizoen, moment, module_id, niveau, focus').eq('seizoen', seizoen),
      db.from('inzet').select(INZET_VELDEN).eq('persoon_id', profielId).eq('functie', 'hi'),
      db.from('hi_notities').select('id, inzet_id, soort, tekst, aangemaakt_op, bewerkt_op, auteur:profielen!hi_notities_auteur_id_fkey(naam)').eq('profiel_id', profielId).eq('seizoen', seizoen).order('aangemaakt_op'),
      db.from('rollen').select('profiel_id, profielen(naam)').eq('rol', 'hi'),
    ])
    setNaam(p.data?.naam ?? '')
    setTraject((t.data as HiTraject) ?? null)
    setScans((s.data ?? []) as Scan[])
    const ws = ((w.data ?? []) as unknown as Inzet[]).sort((a, b) => b.activiteiten.start.localeCompare(a.activiteiten.start))
    setWeken(ws)
    const hw = ws.length ? await db.from('hi_weken').select('inzet_id, let_op, reflectie, feedback, gedeeld').in('inzet_id', ws.map((x) => x.id)) : { data: [] }
    setHiWeken((hw.data ?? []) as HiWeek[])
    setNotities((n.data ?? []) as unknown as Notitie[])
    setCollegas(((r.data ?? []) as unknown as { profiel_id: string; profielen: { naam: string } | null }[]).map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' })))
    if (!klaar) {
      const eigen = ((s.data ?? []) as Scan[]).filter((x) => x.profiel_id === profielId)
      if (eigen.some((x) => x.moment === 'tijdens' && x.niveau)) setMoment('tijdens')
      setKlaar(true)
    }
  }, [profielId, seizoen, klaar])
  useEffect(() => {
    laden()
  }, [laden])

  const mijnScan = (m: Moment) => scans.filter((x) => x.profiel_id === profielId && x.moment === m)
  const scanVan = (moduleId: string) => mijnScan(moment).find((x) => x.module_id === moduleId)

  async function zetScan(moduleId: string, wijziging: Partial<Scan>) {
    const nu = scanVan(moduleId)
    if (wijziging.focus && !nu?.focus && mijnScan(moment).filter((x) => x.focus).length >= 2) return toast('Kies één of twee modules als focus')
    const rij = { profiel_id: ik.id, seizoen, moment, module_id: moduleId, niveau: nu?.niveau ?? null, focus: nu?.focus ?? false, gewijzigd_op: new Date().toISOString(), ...wijziging }
    const { error } = await supabase!.from('hi_zelfscan').upsert(rij, { onConflict: 'profiel_id,seizoen,moment,module_id' })
    if (error) return toast(melding(error))
    laden()
  }
  async function zetTraject(veld: 'leerpunten' | 'eerste_stap', tekst: string) {
    const { error } = await supabase!.from('hi_trajecten').upsert(
      { profiel_id: ik.id, seizoen, leerpunten: traject?.leerpunten ?? null, eerste_stap: traject?.eerste_stap ?? null, [veld]: tekst, bewerkt_op: new Date().toISOString() },
      { onConflict: 'profiel_id,seizoen' },
    )
    if (error) return toast(melding(error))
    toast('Opgeslagen')
    laden()
  }
  async function zetWeek(inzetId: string, wijziging: Partial<HiWeek>) {
    const nu = hiWeken.find((x) => x.inzet_id === inzetId)
    const { error } = await supabase!.from('hi_weken').upsert(
      { inzet_id: inzetId, let_op: nu?.let_op ?? null, reflectie: nu?.reflectie ?? null, feedback: nu?.feedback ?? null, gedeeld: nu?.gedeeld ?? false, ...wijziging, bewerkt_op: new Date().toISOString() },
      { onConflict: 'inzet_id' },
    )
    if (error) return toast(melding(error))
    if ('gedeeld' in wijziging) toast(wijziging.gedeeld ? "Week gedeeld met andere HI's" : 'Week is nu privé')
    laden()
  }
  async function notitie(soort: 'week' | 'zelfscan', tekst: string, inzetId: string | null) {
    const { error } = await supabase!.from('hi_notities').insert({ profiel_id: profielId, seizoen, soort, tekst, inzet_id: inzetId })
    if (error) return toast(melding(error))
    toast('Notitie geplaatst')
    laden()
  }

  // Wie kan je helpen? Modules waar ik nog nieuw of in ontwikkeling ben, of die ik als focus koos
  const werk = modules.filter((m) => {
    const s = laatste(scans, profielId).find((x) => x.module_id === m.id)
    return s && (s.focus || s.niveau === 'nieuw' || s.niveau === 'ontwikkeling')
  })
  const helpers = (moduleId: string) =>
    collegas.filter((c) => c.id !== profielId && laatste(scans, c.id).some((x) => x.module_id === moduleId && x.niveau === 'helpen')).map((c) => c.naam)

  if (!klaar) return <p className="muted">Laden…</p>
  const wijzigbaar = zelf

  return (
    <>
      {zelf ? <HiTabs actief="mijn" /> : (
        <button className="link" onClick={() => ga(op ? '/his' : '/hi/collegas')}>‹ {op ? "Alle HI's" : "Collega-HI's"}</button>
      )}
      <div className="dgrid">
        <div>
          {!zelf && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '4px 0 8px' }}>
              <span className="av" style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(naam)}</span>
              <div><h1 style={{ fontSize: 30 }}>{naam}</h1><div className="muted small">Traject van een hoofdinstructeur · seizoen {seizoen}</div></div>
            </div>
          )}
          {zelf && (
            <>
              <h1 style={{ fontSize: 32 }}>Traject van een hoofdinstructeur</h1>
              <div className="muted small">Groeien in de rol van eindverantwoordelijke · versie 2026–2027 · seizoen {seizoen}</div>
            </>
          )}
          <div className="lock" style={{ margin: '12px 0' }}>
            <b>Geen opleiding, maar een ontwikkelinstrument.</b> Dit traject toetst niets. Je spiegelt je aan het eindbeeld per module en kiest zelf waar je aan
            werkt. Je zelfscan en leerpunten zijn zichtbaar voor andere HI's, zodat jullie elkaar kunnen helpen. Je begeleider (een opleider) leest alles mee.
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '18px 0 10px' }}>
            <h2 style={{ fontSize: 20 }}>Zelfscan</h2>
            <div className="chips" style={{ margin: 0 }}>
              {(['voor', 'tijdens'] as Moment[]).map((m) => (
                <button key={m} className={moment === m ? 'on' : ''} onClick={() => setMoment(m)}>{MOMENT[m]}</button>
              ))}
            </div>
          </div>
          <p className="muted small" style={{ marginTop: 0 }}>
            Vul de zelfscan in vóór het seizoen en opnieuw na een paar kampweken. Kies per module waar je nu staat, en kies één of twee modules als focus.
          </p>
          {modules.map((m) => {
            const s = scanVan(m.id)
            const o = !!open[m.id]
            const voor = mijnScan('voor').find((x) => x.module_id === m.id)
            return (
              <div className="mod" key={m.id}>
                <button aria-expanded={o} onClick={() => setOpen((x) => ({ ...x, [m.id]: !o }))}>
                  <Tag code={m.code} />
                  <div>
                    <h2>{m.naam}</h2>
                    {m.doel && <div className="muted small">{m.doel}</div>}
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 12.5 }}>
                    {s?.focus && <><span className="pill p-go">mijn focus</span> </>}
                    {s?.niveau ? (
                      <span className={'pill ' + (s.niveau === 'helpen' || s.niveau === 'goed' ? 'p-done' : 'p-busy')}>{NIVEAUNAAM[s.niveau]}</span>
                    ) : (
                      <span className="pill p-off">nog niet ingevuld</span>
                    )}
                    {moment === 'tijdens' && voor?.niveau && voor.niveau !== s?.niveau && <div className="muted small" style={{ marginTop: 4 }}>vóór: {NIVEAUNAAM[voor.niveau].toLowerCase()}</div>}
                    <div className="muted small" style={{ marginTop: 4 }}>{o ? '▴' : '▾'} eindbeeld</div>
                  </div>
                </button>
                <div className="cls" style={{ paddingTop: 0 }}>
                  <div className="chips" style={{ margin: '0 0 6px' }}>
                    {NIVEAU.map(([n, l]) => (
                      <button key={n} className={s?.niveau === n ? 'on' : ''} disabled={!wijzigbaar} onClick={() => zetScan(m.id, { niveau: s?.niveau === n ? null : n })}>{l}</button>
                    ))}
                    <button className={s?.focus ? 'on' : ''} disabled={!wijzigbaar} onClick={() => zetScan(m.id, { focus: !s?.focus })}>★ Mijn focus</button>
                  </div>
                  {o && m.clusters.map((c) => (
                    <div className="clr" key={c.id}>
                      <span style={{ fontWeight: 600 }}>{c.naam}</span>
                      <ul className="il">{c.indicatoren.map((t, i) => <li key={i}>{t.tekst}</li>)}</ul>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
          <div className="card" style={{ marginTop: 10 }}>
            <h3>Mijn focus en eerste stap</h3>
            {wijzigbaar ? (
              <Tekstvak waarde={traject?.eerste_stap ?? ''} plaats="Waar werk je deze zomer bewust aan, en wat is je eerste stap?" opslaan={(t) => zetTraject('eerste_stap', t)} />
            ) : (
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{traject?.eerste_stap || <span className="muted">Nog niet ingevuld.</span>}</p>
            )}
            <Notities lijst={notities.filter((n) => n.soort === 'zelfscan')} titel="Reactie van de begeleider" magSchrijven={op && !zelf} plaats={(t) => notitie('zelfscan', t, null)} />
          </div>

          <h2 style={{ fontSize: 20, margin: '22px 0 10px' }}>{zelf ? 'Mijn weken' : 'Weken'}</h2>
          <div className="lock" style={{ margin: '0 0 10px' }}>
            Schrijf over je eigen handelen als HI. Wat over een kaderlid gaat, hoort in diens traject: het kaderlid ziet alles wat over hem of haar wordt geschreven.
          </div>
          {weken.map((w) => {
            const hw = hiWeken.find((x) => x.inzet_id === w.id)
            return (
              <div className="it" key={w.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <b>{w.activiteiten.naam} · {w.locaties.naam}</b>
                    <div className="muted small">
                      {bereik(w.activiteiten)} · begeleider {w.coach?.naam ?? 'nog niet toegewezen'}
                      {isOpen(w.activiteiten) ? ' · nu' : ''}
                    </div>
                  </div>
                  {wijzigbaar ? (
                    <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input type="checkbox" checked={hw?.gedeeld ?? false} onChange={(e) => zetWeek(w.id, { gedeeld: e.target.checked })} style={{ width: 18, height: 18 }} />
                      delen met andere HI's
                    </label>
                  ) : (
                    <span className={'pill ' + (hw?.gedeeld ? 'p-go' : 'p-off')}>{hw?.gedeeld ? 'gedeeld' : 'privé'}</span>
                  )}
                </div>
                {([['let_op', 'Vóór de week: waar let ik op?', ''], ['reflectie', 'Na de week: reflectie', 'Wat ging goed, wat neem je mee naar een volgende week?'], ['feedback', 'Feedback van zeilcoach en schipper', 'Vraag je kader hoe zij jou ervaren']] as [keyof HiWeek, string, string][]).map(([veld, label, plaats]) => (
                  <div className="fld" style={{ marginTop: 10, marginBottom: 0 }} key={veld}>
                    <span>{label}</span>
                    {wijzigbaar ? (
                      <Tekstvak waarde={(hw?.[veld] as string) ?? ''} plaats={plaats} rijen={2} opslaan={(t) => zetWeek(w.id, { [veld]: t })} />
                    ) : (
                      <div style={{ whiteSpace: 'pre-wrap' }}>{(hw?.[veld] as string) || <span className="muted">–</span>}</div>
                    )}
                  </div>
                ))}
                <Notities lijst={notities.filter((n) => n.inzet_id === w.id)} titel="Notities van de begeleider" magSchrijven={op && !zelf} plaats={(t) => notitie('week', t, w.id)} />
              </div>
            )
          })}
          {!weken.length && <div className="card muted">Nog geen weken als HI in het rooster.</div>}
        </div>
        <aside className="side">
          <div className="card">
            <h3>{zelf ? 'Mijn leerpunten deze zomer' : 'Leerpunten deze zomer'}</h3>
            {wijzigbaar ? (
              <Tekstvak waarde={traject?.leerpunten ?? ''} plaats="Waar wil je deze zomer aan werken?" rijen={5} opslaan={(t) => zetTraject('leerpunten', t)} />
            ) : (
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{traject?.leerpunten || <span className="muted">Nog niet ingevuld.</span>}</p>
            )}
            <p className="muted small" style={{ margin: '8px 0 0' }}>Zichtbaar voor andere HI's en de opleiders.</p>
          </div>
          <div className="card">
            <h3>Wie kan {zelf ? 'je' : naam.split(' ')[0]} helpen?</h3>
            <p className="muted small" style={{ marginTop: 0 }}>Collega's die "kan anderen helpen" kozen bij de werkpunten en de focus.</p>
            {werk.map((m) => (
              <div className="ind" key={m.id}>
                <Tag code={m.code} klein />
                <span className="t">
                  <b style={{ fontWeight: 600 }}>{m.naam}</b>
                  <span className="muted small" style={{ display: 'block' }}>{helpers(m.id).join(', ') || 'nog niemand'}</span>
                </span>
              </div>
            ))}
            {!werk.length && <p className="muted small">Vul eerst de zelfscan in.</p>}
          </div>
        </aside>
      </div>
    </>
  )
}

function Tekstvak({ waarde, plaats, rijen = 3, opslaan }: { waarde: string; plaats: string; rijen?: number; opslaan: (t: string) => void }) {
  const [t, setT] = useState(waarde)
  useEffect(() => setT(waarde), [waarde])
  return <textarea rows={rijen} value={t} placeholder={plaats} onChange={(e) => setT(e.target.value)} onBlur={() => t !== waarde && opslaan(t)} />
}

function Notities({ lijst, titel, magSchrijven, plaats }: { lijst: Notitie[]; titel: string; magSchrijven: boolean; plaats: (t: string) => void }) {
  const [t, setT] = useState('')
  if (!lijst.length && !magSchrijven) return null
  return (
    <div style={{ marginTop: 10 }}>
      <div className="small" style={{ fontWeight: 600 }}>{titel}</div>
      {lijst.map((n) => (
        <div className="note" key={n.id}>
          <div className="w">{dag(n.aangemaakt_op)} · {n.auteur?.naam ?? 'begeleider'}{n.bewerkt_op ? ' · bewerkt' : ''}</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{n.tekst}</div>
        </div>
      ))}
      {magSchrijven && (
        <div className="inl" style={{ flexWrap: 'wrap' }}>
          <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Korte notitie na het gesprek…" style={{ flex: '1 1 240px' }} />
          <button className="btn sm" disabled={!t.trim()} onClick={() => { plaats(t.trim()); setT('') }}>Plaatsen</button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// Collega-HI's (voor HI's) en HI's (voor opleiders)
// ---------------------------------------------------------------------
export function HiKaarten({ ik, weergave, modules }: { ik: Ik; weergave: Weergave; modules: Module[] }) {
  const op = weergave === 'staf'
  const seizoen = hiSeizoen()
  const [his, setHis] = useState<{ id: string; naam: string }[] | null>(null)
  const [scans, setScans] = useState<Scan[]>([])
  const [trajecten, setTrajecten] = useState<HiTraject[]>([])
  const [weken, setWeken] = useState<CollegaWeek[]>([])
  const [feedback, setFeedback] = useState<Map<string, string>>(new Map())
  const [begeleid, setBegeleid] = useState<Set<string>>(new Set())
  useEffect(() => {
    const db = supabase!
    ;(async () => {
      const [r, s, t, w, z] = await Promise.all([
        db.from('rollen').select('profiel_id, profielen(naam)').eq('rol', 'hi'),
        db.from('hi_zelfscan').select('profiel_id, seizoen, moment, module_id, niveau, focus').eq('seizoen', seizoen),
        db.from('hi_trajecten').select('profiel_id, seizoen, leerpunten, eerste_stap').eq('seizoen', seizoen),
        db.rpc('collega_hi_weken'),
        db.from('inzet').select(INZET_VELDEN).eq('functie', 'hi'),
      ])
      setHis(((r.data ?? []) as unknown as { profiel_id: string; profielen: { naam: string } | null }[])
        .map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' }))
        .filter((x) => op || x.id !== ik.id)
        .sort((a, b) => a.naam.localeCompare(b.naam)))
      setScans((s.data ?? []) as Scan[])
      setTrajecten((t.data ?? []) as HiTraject[])
      setWeken((w.data ?? []) as CollegaWeek[])
      const inz = (z.data ?? []) as unknown as Inzet[]
      setBegeleid(new Set(inz.filter((x) => x.coach_id === ik.id && isOpen(x.activiteiten)).map((x) => x.persoon_id)))
      if (op) {
        const f = await db.from('hi_weken').select('inzet_id, feedback')
        setFeedback(new Map(((f.data ?? []) as { inzet_id: string; feedback: string | null }[]).filter((x) => x.feedback).map((x) => [x.inzet_id, x.feedback!])))
      }
    })()
  }, [ik.id, op, seizoen])

  const mod = (id: string) => modules.find((m) => m.id === id)
  const pil = (s: Scan, kl: string) => {
    const m = mod(s.module_id)
    return m ? <span key={s.module_id + kl} className={'pill ' + kl}>{m.code} · {m.naam}</span> : null
  }
  return (
    <>
      {op ? null : <HiTabs actief="coll" />}
      <h1 style={{ fontSize: 32 }}>{op ? 'Hoofdinstructeurs' : "Collega-HI's"}</h1>
      <div className="muted" style={{ marginBottom: 14 }}>
        {op
          ? 'Traject van een hoofdinstructeur · zelfscan, leerpunten en weken. Als opleider zie je ook de weken die niet gedeeld zijn en de feedback van het kader.'
          : 'Open leerklimaat: zie waar je collega\'s aan werken en waar ze sterk in zijn. Bel elkaar!'}
      </div>
      {his === null && <p className="muted">Laden…</p>}
      <div className="rows">
        {his?.map((h) => {
          const s = laatste(scans, h.id)
          const t = trajecten.find((x) => x.profiel_id === h.id)
          const w = weken.filter((x) => x.profiel_id === h.id && (x.reflectie || x.let_op))
          return (
            <div className="card" key={h.id}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="av">{initialen(h.naam)}</span>
                <div>
                  <b>{h.naam}</b>
                  <div className="muted small">HI{begeleid.has(h.id) && <> · <span style={{ color: 'var(--teald)', fontWeight: 600 }}>jij begeleidt</span></>}</div>
                </div>
                {op && <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => ga('/hi/p/' + h.id)}>Openen</button>}
              </div>
              {t?.leerpunten && <p className="small" style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap' }}>{t.leerpunten}</p>}
              <div className="small" style={{ margin: '8px 0 4px', fontWeight: 600 }}>Focus en wil aan werken</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {s.filter((x) => x.focus).map((x) => pil(x, 'p-go'))}
                {s.filter((x) => !x.focus && (x.niveau === 'nieuw' || x.niveau === 'ontwikkeling')).map((x) => pil(x, 'p-busy'))}
                {!s.some((x) => x.focus || x.niveau === 'nieuw' || x.niveau === 'ontwikkeling') && <span className="muted small">–</span>}
              </div>
              <div className="small" style={{ margin: '8px 0 4px', fontWeight: 600 }}>Kan anderen helpen</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {s.filter((x) => x.niveau === 'helpen').map((x) => pil(x, 'p-done'))}
                {!s.some((x) => x.niveau === 'helpen') && <span className="muted small">–</span>}
              </div>
              {w.length > 0 && (
                <>
                  <div className="small" style={{ margin: '10px 0 0', fontWeight: 600 }}>Weken{op ? '' : ' (gedeeld)'}</div>
                  {w.map((x) => (
                    <div className="note" key={x.inzet_id}>
                      <div className="w">{x.activiteit} · {x.locatie}{!x.gedeeld ? ' · privé, alleen zichtbaar voor opleiders' : ''}</div>
                      {x.let_op && <div><span className="muted">Waar let ik op:</span> {x.let_op}</div>}
                      {x.reflectie && <div><span className="muted">Reflectie:</span> {x.reflectie}</div>}
                      {op && feedback.get(x.inzet_id) && <div className="muted small" style={{ marginTop: 4 }}>Feedback kader: {feedback.get(x.inzet_id)}</div>}
                    </div>
                  ))}
                </>
              )}
            </div>
          )
        })}
        {his && !his.length && <div className="card muted">Nog geen {op ? '' : 'andere '}HI's met een account.</div>}
      </div>
    </>
  )
}
