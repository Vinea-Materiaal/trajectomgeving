import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { ACT_VELDEN, activiteitenOp, dag, initialen, melding, vandaag, type Activiteit, type Ik, type Module } from './lib/data'
import { ga } from './lib/route'
import { Tag, Venster, Weghalen, fout, toast } from './onderdelen'
import { PersoonTrajecten, TerugNaarDeelnemers } from './PersoonTrajecten'

// Traject van een hoofdinstructeur: een ontwikkelinstrument, er wordt niets getoetst.
// Zelfscan per module op datum (de groei is zichtbaar), "Waar let ik op?", reflecties en reacties.
// Alles is zichtbaar voor alle HI's en opleiders.

type Niveau = 'nieuw' | 'ontwikkeling' | 'goed' | 'helpen'
const NIVEAUS: Niveau[] = ['nieuw', 'ontwikkeling', 'goed', 'helpen']
const NIVEAU: Record<Niveau, string> = { nieuw: 'nieuw voor mij', ontwikkeling: 'in ontwikkeling', goed: 'gaat goed', helpen: 'kan anderen helpen' }
const NKLAS: Record<Niveau, string> = { nieuw: 'p-off', ontwikkeling: 'p-busy', goed: 'p-done', helpen: 'p-go' }

type Scan = { id: string; deelname_id: string; datum: string; eerste_stap: string | null; op: string; hi_scan_modules: { module_id: string; niveau: Niveau; focus: boolean }[] }
const SCAN_VELDEN = 'id, deelname_id, datum, eerste_stap, op, hi_scan_modules(module_id, niveau, focus)'
const sorteerScans = (s: Scan[]) => [...s].sort((a, b) => a.datum.localeCompare(b.datum) || a.op.localeCompare(b.op))
const stand = (scan: Scan | undefined, m: string) => scan?.hi_scan_modules.find((x) => x.module_id === m)

type HiDeelname = { id: string; profiel_id: string; profielen: { naam: string } | null }

// ---------------------------------------------------------------------
// Overzicht van alle HI's: zelfscan, focus en wie anderen kan helpen
// ---------------------------------------------------------------------
export function HiOverzicht({ ik, modules, ingebed }: { ik: Ik; modules: Module[]; ingebed?: boolean }) {
  const [his, setHis] = useState<HiDeelname[] | null>(null)
  const [scans, setScans] = useState<Scan[]>([])
  const [foutTekst, setFout] = useState('')
  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, s] = await Promise.all([
        db.from('deelnames').select('id, profiel_id, profielen!inner(naam, actief)').eq('traject_id', 'hi').eq('profielen.actief', true),
        db.from('hi_scans').select(SCAN_VELDEN),
      ])
      if (d.error || s.error) return setFout('Ophalen lukte niet: ' + (d.error || s.error)!.message)
      setHis(((d.data ?? []) as unknown as HiDeelname[]).sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setScans(sorteerScans((s.data ?? []) as unknown as Scan[]))
    })()
  }, [])
  if (foutTekst) return <p className="melding">{foutTekst}</p>
  if (!his) return <p className="muted">Laden…</p>
  const laatste = (d: string) => scans.filter((s) => s.deelname_id === d).at(-1)
  const eigen = his.find((h) => h.profiel_id === ik.id)

  return (
    <>
      {!ingebed && <h1 style={{ fontSize: 34 }}>HI's</h1>}
      <div className="muted">Traject van een hoofdinstructeur · een ontwikkelinstrument, er wordt niets getoetst. Alles is zichtbaar voor alle HI's en opleiders.</div>
      {eigen && !ingebed && (
        <div className="rows" style={{ marginTop: 14 }}>
          <button className="row" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => ga('/hi/' + eigen.id)}>
            <div>
              <div style={{ fontWeight: 600 }}>Mijn HI-traject</div>
              <div className="muted small">{laatste(eigen.id) ? 'Laatste zelfscan ' + dag(laatste(eigen.id)!.datum) : 'Nog geen zelfscan ingevuld'}</div>
            </div>
            <span className="pill p-go">openen</span>
          </button>
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Wie kan anderen helpen?</h3>
        <p className="muted small" style={{ marginTop: 0 }}>Uit de laatste zelfscan van elke HI. Zoek iemand om mee te sparren over de module waar jij aan werkt.</p>
        {modules.map((m) => {
          const helpers = his.filter((h) => h.profiel_id !== ik.id && stand(laatste(h.id), m.id)?.niveau === 'helpen')
          return (
            <div className="ms" key={m.id}>
              <span><Tag code={m.code} /> <span style={{ marginLeft: 6 }}>{m.naam}</span></span>
              <span style={{ flex: 'none', textAlign: 'right' }} className="small">
                {helpers.length ? helpers.map((h) => h.profielen?.naam ?? 'Onbekend').join(', ') : <span className="muted">nog niemand</span>}
              </span>
            </div>
          )
        })}
      </div>

      <div className="rows" style={{ marginTop: 14 }}>
        {his.filter((h) => h.profiel_id !== ik.id).map((h) => {
          const l = laatste(h.id)
          return (
            <button className="row" key={h.id} onClick={() => ga('/hi/' + h.id)} style={{ gridTemplateColumns: 'minmax(150px,1fr) minmax(260px,2fr) minmax(150px,1fr)' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{h.profielen?.naam ?? 'Onbekend'}</div>
                <div className="muted small">{l ? 'Zelfscan ' + dag(l.datum) : 'Nog geen zelfscan'}</div>
              </div>
              <div className="small">
                {modules.map((m) => {
                  const x = stand(l, m.id)
                  return (
                    <span key={m.id} style={{ marginRight: 6, whiteSpace: 'nowrap' }}>
                      <b>{m.code}</b> <span className={'pill ' + (x ? NKLAS[x.niveau] : 'p-off')}>{x ? NIVEAU[x.niveau] : '–'}</span>
                      {x?.focus && ' ★'}{' '}
                    </span>
                  )
                })}
              </div>
              <div className="small muted">{l?.eerste_stap ?? ''}</div>
            </button>
          )
        })}
        {his.filter((h) => h.profiel_id !== ik.id).length === 0 && <div className="card muted">Nog geen andere HI's.</div>}
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>★ = focusmodule deze zomer</p>
    </>
  )
}

// ---------------------------------------------------------------------
// Het HI-traject van één HI
// ---------------------------------------------------------------------
type Reg = {
  id: string
  soort: 'let_op' | 'reflectie' | 'opmerking' | 'gesprek'
  datum: string
  tekst: string
  auteur_id: string
  aangemaakt_op: string
  bewerkt_op: string | null
  reactie_op: string | null
  activiteit: { naam: string } | null
  auteur: { naam: string } | null
}
const SOORT: Record<string, string> = { let_op: 'Waar let ik op?', reflectie: 'Reflectie', opmerking: 'Opmerking', gesprek: 'Gesprek' }

export function HiTraject({ ik, deelnameId, modules }: { ik: Ik; deelnameId: string; modules: Module[] }) {
  const [d, setD] = useState<HiDeelname | null | undefined>(undefined)
  const [scans, setScans] = useState<Scan[]>([])
  const [regs, setRegs] = useState<Reg[]>([])
  const [acts, setActs] = useState<Activiteit[]>([])
  const [foutTekst, setFout] = useState('')
  const [scanOpen, setScanOpen] = useState<'nieuw' | 'aanpassen' | null>(null)
  const [weg, setWeg] = useState<{ soort: 'scan' | 'reg'; id: string } | null>(null)

  const laden = useCallback(async () => {
    const db = supabase
    if (!db) return
    const [x, s, r, a] = await Promise.all([
      db.from('deelnames').select('id, profiel_id, profielen(naam)').eq('id', deelnameId).eq('traject_id', 'hi').maybeSingle(),
      db.from('hi_scans').select(SCAN_VELDEN).eq('deelname_id', deelnameId),
      db.from('registraties')
        .select('id, soort, datum, tekst, auteur_id, aangemaakt_op, bewerkt_op, reactie_op, activiteit:activiteiten(naam), auteur:profielen!registraties_auteur_id_fkey(naam)')
        .eq('deelname_id', deelnameId),
      db.from('activiteiten').select(ACT_VELDEN).order('start'),
    ])
    const err = x.error || s.error || r.error || a.error
    if (err) return setFout('Ophalen lukte niet: ' + err.message)
    setFout('')
    setD(x.data as unknown as HiDeelname | null)
    setScans(sorteerScans((s.data ?? []) as unknown as Scan[]))
    setRegs(((r.data ?? []) as unknown as Reg[]).sort((p, q) => q.datum.localeCompare(p.datum) || q.aangemaakt_op.localeCompare(p.aangemaakt_op)))
    setActs((a.data ?? []) as Activiteit[])
  }, [deelnameId])
  useEffect(() => {
    laden()
  }, [laden])

  const terug = (d === undefined || d === null || d.profiel_id !== ik.id) && <TerugNaarDeelnemers groep="hi" />
  if (foutTekst) return <>{terug}<p className="melding">{foutTekst}</p></>
  if (d === undefined) return <p className="muted">Laden…</p>
  if (d === null) return <>{terug}<div className="card">Dit HI-traject kun je niet inzien.</div></>

  const zelf = d.profiel_id === ik.id
  const naam = d.profielen?.naam ?? 'Onbekend'
  const laatste = scans.at(-1)

  async function verwijder() {
    if (!weg) return
    const w = weg
    setWeg(null)
    const { error } = w.soort === 'scan' ? await supabase!.rpc('verwijder_zelfscan', { p_scan: w.id }) : await supabase!.from('registraties').delete().eq('id', w.id)
    if (error) return fout(melding(error))
    toast('Verwijderd')
    laden()
  }

  return (
    <>
      {terug}
      {!zelf && <PersoonTrajecten profiel={d.profiel_id} actief="hi" />}
      <div className="dgrid">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
            <span className="av alt" style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(naam)}</span>
            <div>
              <h1 style={{ fontSize: 30 }}>{zelf ? 'Mijn HI-traject' : naam}</h1>
              <div className="muted small">Traject van een hoofdinstructeur 2026–2027 · ontwikkelinstrument, er wordt niets getoetst · <a href="#/uitleg/hi">ⓘ Over dit traject</a></div>
            </div>
          </div>
          <p className="muted small" style={{ margin: '10px 0 0' }}>Alles is zichtbaar voor de andere HI's en de opleiders.</p>

          <div className="card" style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>Zelfscan</h3>
              {zelf && (
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {laatste && <button className="btn sm ghost" onClick={() => setScanOpen('aanpassen')}>Laatste scan aanpassen</button>}
                  <button className="btn sm" onClick={() => setScanOpen('nieuw')}>{laatste ? 'Nieuwe zelfscan' : 'Zelfscan invullen'}</button>
                </span>
              )}
            </div>
            {laatste ? (
              <div className="muted small" style={{ margin: '4px 0 6px' }}>Laatste scan {dag(laatste.datum)} · {scans.length} {scans.length === 1 ? 'scan' : 'scans'} in totaal</div>
            ) : (
              <p className="muted small">{zelf ? 'Nog geen zelfscan. Vul hem in vóór het seizoen en daarna wanneer je vindt dat iets verandert.' : naam + ' heeft nog geen zelfscan ingevuld.'}</p>
            )}
            {modules.map((m) => <ModuleRij key={m.id} m={m} scans={scans} />)}
            {laatste?.eerste_stap && (
              <div className="note" style={{ marginTop: 10 }}>
                <div className="w">Mijn focus en eerste stap · {dag(laatste.datum)}</div>
                {laatste.eerste_stap}
              </div>
            )}
            {scans.length > 1 && (
              <details style={{ marginTop: 10 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>Alle scans</summary>
                {[...scans].reverse().map((s) => (
                  <div className="ms" key={s.id}>
                    <span className="small">{dag(s.datum)}{s.eerste_stap ? ' · ' + s.eerste_stap : ''}</span>
                    {zelf && <button className="link small" style={{ padding: 0 }} onClick={() => setWeg({ soort: 'scan', id: s.id })}>weghalen</button>}
                  </div>
                ))}
              </details>
            )}
          </div>

          <h2 style={{ fontSize: 22, margin: '22px 0 10px' }}>Waar let ik op en reflecties</h2>
          <Lijst regs={regs} ik={ik} deelnameId={d.id} opnieuw={laden} opWeg={(id) => setWeg({ soort: 'reg', id })} />
        </div>
        <aside className="side">
          <HiVastleggen zelf={zelf} naam={naam} deelnameId={d.id} acts={acts} opnieuw={laden} />
        </aside>
      </div>
      <button className="fab" onClick={() => {
        document.getElementById('vastleggen')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        setTimeout(() => (document.getElementById('vastleggen-tekst') as HTMLTextAreaElement | null)?.focus({ preventScroll: true }), 400)
      }}>+ Vastleggen</button>
      {scanOpen && <ScanVenster deelnameId={d.id} modules={modules} vorige={laatste} aanpassen={scanOpen === 'aanpassen'} sluit={() => setScanOpen(null)} klaar={() => { setScanOpen(null); laden() }} />}
      {weg && <Weghalen wat={weg.soort === 'scan' ? 'Zelfscan' : 'Item'} opOk={verwijder} sluit={() => setWeg(null)} />}
    </>
  )
}

// Eén module: huidig niveau, focus en de groei over de scans
function ModuleRij({ m, scans }: { m: Module; scans: Scan[] }) {
  const [ind, setInd] = useState(false)
  const reeks = scans.map((s) => ({ datum: s.datum, x: stand(s, m.id) })).filter((r) => r.x) as { datum: string; x: { niveau: Niveau; focus: boolean } }[]
  const nu = reeks.at(-1)?.x
  return (
    <div style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <Tag code={m.code} />
        <div style={{ flex: '1 1 220px' }}>
          <div style={{ fontWeight: 600 }}>{m.naam}{nu?.focus && <span className="pill p-go" style={{ marginLeft: 6 }}>focus</span>}</div>
          {m.doel && <div className="muted small">{m.doel}</div>}
          {reeks.length > 1 && (
            <div className="muted small" style={{ marginTop: 4 }}>
              {reeks.map((r, i) => <span key={i}>{i ? ' → ' : ''}{NIVEAU[r.x.niveau]} ({dag(r.datum)})</span>)}
            </div>
          )}
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className={'pill ' + (nu ? NKLAS[nu.niveau] : 'p-off')}>{nu ? NIVEAU[nu.niveau] : 'nog niet ingevuld'}</span>
          {reeks.length > 1 && <Groei reeks={reeks.map((r) => NIVEAUS.indexOf(r.x.niveau))} />}
        </div>
      </div>
      <button className="link small" onClick={() => setInd(!ind)}>{ind ? '▴ verberg' : '▾ toon'} clusters en indicatoren</button>
      {ind && m.clusters.map((c) => (
        <div key={c.id} style={{ marginTop: 6 }}>
          <div className="small" style={{ fontWeight: 600 }}>{c.naam}</div>
          <ul className="il">{c.indicatoren.map((t, i) => <li key={i}>{t.tekst}</li>)}</ul>
        </div>
      ))}
    </div>
  )
}

// Kleine lijn: van "nieuw voor mij" (onder) naar "kan anderen helpen" (boven)
function Groei({ reeks }: { reeks: number[] }) {
  const w = 120, h = 36, p = 4
  const x = (i: number) => p + (i * (w - 2 * p)) / Math.max(1, reeks.length - 1)
  const y = (n: number) => h - p - (n * (h - 2 * p)) / 3
  const pad = reeks.map((n, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(n)).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={'Groei: ' + reeks.map((n) => NIVEAU[NIVEAUS[n]]).join(', ')} style={{ display: 'block', marginTop: 6, marginLeft: 'auto' }}>
      {[0, 1, 2, 3].map((n) => <line key={n} x1={p} x2={w - p} y1={y(n)} y2={y(n)} stroke="var(--line)" strokeWidth={1} />)}
      <path d={pad} fill="none" stroke="var(--teal)" strokeWidth={2} />
      {reeks.map((n, i) => <circle key={i} cx={x(i)} cy={y(n)} r={3} fill="var(--teal)" />)}
    </svg>
  )
}

function ScanVenster({ deelnameId, modules, vorige, aanpassen, sluit, klaar }: { deelnameId: string; modules: Module[]; vorige: Scan | undefined; aanpassen?: boolean; sluit: () => void; klaar: () => void }) {
  const [waarden, setWaarden] = useState<Record<string, { niveau: Niveau | ''; focus: boolean }>>(() =>
    Object.fromEntries(modules.map((m) => {
      const v = stand(vorige, m.id)
      return [m.id, { niveau: v?.niveau ?? '', focus: v?.focus ?? false }]
    })),
  )
  const [stap, setStap] = useState(vorige?.eerste_stap ?? '')
  const [datum, setDatum] = useState(aanpassen && vorige ? vorige.datum : vandaag())
  const [bezig, setBezig] = useState(false)
  const nFocus = Object.values(waarden).filter((x) => x.focus).length
  const compleet = modules.every((m) => waarden[m.id]?.niveau)

  async function bewaar() {
    if (!compleet) return toast('Kies bij elke module waar je nu staat')
    setBezig(true)
    const { error } = await supabase!.rpc('bewaar_zelfscan', {
      p_deelname: deelnameId,
      p_modules: modules.map((m) => ({ module: m.id, niveau: waarden[m.id].niveau, focus: waarden[m.id].focus })),
      p_eerste_stap: stap.trim() || null,
      p_datum: datum,
      p_scan: aanpassen && vorige ? vorige.id : null,
    })
    setBezig(false)
    if (error) return fout(melding(error))
    toast(aanpassen ? 'Zelfscan aangepast' : 'Zelfscan bewaard')
    klaar()
  }
  return (
    <Venster titel={aanpassen ? 'Laatste zelfscan aanpassen' : 'Nieuwe zelfscan'} ok="Bewaren" bezig={bezig} okUit={!compleet} opOk={bewaar} sluit={sluit}>
      <p className="muted small" style={{ marginTop: 0 }}>
        {aanpassen
          ? 'Je past je laatste scan aan (bijvoorbeeld een vergissing). Eerdere scans blijven zoals ze zijn, zodat je groei klopt.'
          : 'Kies per module waar je nu staat en kies één of twee modules als focus voor deze zomer. Je vorige scan blijft bewaard.'}
      </p>
      {modules.map((m) => {
        const v = waarden[m.id]
        return (
          <div key={m.id} style={{ marginBottom: 12 }}>
            <div className="small" style={{ fontWeight: 600 }}><Tag code={m.code} klein /> {m.naam}</div>
            <div className="steps" style={{ margin: '6px 0' }}>
              {NIVEAUS.map((n) => (
                <button key={n} className={v.niveau === n ? 'on' : ''} style={{ fontSize: 12.5 }} onClick={() => setWaarden((w) => ({ ...w, [m.id]: { ...w[m.id], niveau: n } }))}>
                  {NIVEAU[n]}
                </button>
              ))}
            </div>
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={v.focus} disabled={!v.focus && nFocus >= 2} style={{ width: 18, height: 18 }}
                onChange={(e) => setWaarden((w) => ({ ...w, [m.id]: { ...w[m.id], focus: e.target.checked } }))} />
              Mijn focus deze zomer
            </label>
          </div>
        )
      })}
      <div className="fld"><span>Mijn focus en eerste stap</span><textarea rows={3} value={stap} onChange={(e) => setStap(e.target.value)} /></div>
      <div className="fld" style={{ maxWidth: 200 }}><span>Datum</span><input type="date" max={vandaag()} value={datum} onChange={(e) => setDatum(e.target.value)} /></div>
    </Venster>
  )
}

function Lijst({ regs, ik, deelnameId, opnieuw, opWeg }: { regs: Reg[]; ik: Ik; deelnameId: string; opnieuw: () => Promise<void>; opWeg: (id: string) => void }) {
  const [reageer, setReageer] = useState<string | null>(null)
  const [tekst, setTekst] = useState('')
  const [bewerk, setBewerk] = useState<{ id: string; tekst: string } | null>(null)
  // Staan er reacties van anderen onder? Dan kun je het niet weghalen (wel bewerken)
  const metReactiesVanAnderen = (r: Reg) => regs.some((x) => x.reactie_op === r.id && x.auteur_id !== r.auteur_id)
  async function opslaan() {
    if (!bewerk || !bewerk.tekst.trim()) return
    const { error } = await supabase!.from('registraties').update({ tekst: bewerk.tekst.trim() }).eq('id', bewerk.id)
    if (error) return fout(melding(error))
    setBewerk(null)
    toast('Bijgewerkt')
    opnieuw()
  }
  const hoofd = regs.filter((r) => !r.reactie_op)
  const reacties = (id: string) => regs.filter((r) => r.reactie_op === id).sort((a, b) => a.aangemaakt_op.localeCompare(b.aangemaakt_op))

  async function plaats(op: string) {
    if (!tekst.trim()) return
    const { error } = await supabase!.from('registraties').insert({ deelname_id: deelnameId, soort: 'opmerking', reactie_op: op, tekst: tekst.trim() })
    if (error) return fout(melding(error))
    setTekst('')
    setReageer(null)
    toast('Reactie geplaatst')
    opnieuw()
  }
  const item = (r: Reg, klein = false) => (
    <div className={klein ? 'note' : 'tli'} key={r.id} style={klein ? { marginTop: 6 } : undefined}>
      <div className="muted small">
        {r.activiteit && <><span className="pill p-off">{r.activiteit.naam}</span>{' '}</>}
        {dag(r.datum)} · {r.auteur?.naam ?? 'Onbekend'} · {klein ? 'reactie' : SOORT[r.soort] ?? r.soort}
        {r.bewerkt_op && ' · bewerkt'}
        {r.auteur_id === ik.id && bewerk?.id !== r.id && (
          <>
            {' · '}<button className="link small" style={{ padding: 0 }} onClick={() => setBewerk({ id: r.id, tekst: r.tekst })}>bewerk</button>
            {metReactiesVanAnderen(r)
              ? <span title="Hier staan reacties van anderen onder; weghalen kan daarom niet"> · niet weg te halen</span>
              : <> · <button className="link small" style={{ padding: 0 }} onClick={() => opWeg(r.id)}>weghalen</button></>}
          </>
        )}
      </div>
      {bewerk?.id === r.id ? (
        <div style={{ marginTop: 6 }}>
          <textarea rows={3} value={bewerk.tekst} onChange={(e) => setBewerk({ ...bewerk, tekst: e.target.value })} />
          <div className="inl">
            <button className="btn sm" onClick={opslaan} disabled={!bewerk.tekst.trim()}>Opslaan</button>
            <button className="btn sm ghost" onClick={() => setBewerk(null)}>Annuleren</button>
          </div>
        </div>
      ) : (
        <div style={{ whiteSpace: 'pre-wrap' }}>{r.tekst}</div>
      )}
    </div>
  )
  if (!hoofd.length) return <p className="muted">Nog niets vastgelegd.</p>
  return (
    <div className="tl">
      {hoofd.map((r) => (
        <div key={r.id} style={{ marginBottom: 14 }}>
          {item(r)}
          <div style={{ marginLeft: 8 }}>
            {reacties(r.id).map((x) => item(x, true))}
            {reageer === r.id ? (
              <div style={{ marginTop: 6 }}>
                <textarea rows={2} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Je reactie" />
                <div className="inl">
                  <button className="btn sm" onClick={() => plaats(r.id)} disabled={!tekst.trim()}>Plaatsen</button>
                  <button className="btn sm ghost" onClick={() => setReageer(null)}>Annuleren</button>
                </div>
              </div>
            ) : (
              <button className="link small" onClick={() => { setTekst(''); setReageer(r.id) }}>Reageren</button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function HiVastleggen({ zelf, naam, deelnameId, acts, opnieuw }: { zelf: boolean; naam: string; deelnameId: string; acts: Activiteit[]; opnieuw: () => Promise<void> }) {
  const [soort, setSoort] = useState<'let_op' | 'reflectie' | 'opmerking'>(zelf ? 'let_op' : 'opmerking')
  const [datum, setDatum] = useState(vandaag())
  const [act, setAct] = useState('')
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const opDatum = activiteitenOp(acts, datum)
  async function plaats() {
    if (!tekst.trim()) return
    if (opDatum.length > 1 && !act) return toast('Kies bij welke activiteit dit hoort')
    setBezig(true)
    const { error } = await supabase!.from('registraties').insert({
      deelname_id: deelnameId, soort, datum, activiteit_id: opDatum.length > 1 ? act : null, tekst: tekst.trim(),
    })
    setBezig(false)
    if (error) return fout(melding(error))
    setTekst('')
    setAct('')
    toast('Vastgelegd')
    opnieuw()
  }
  return (
    <div className="card" id="vastleggen" style={{ scrollMarginTop: 70 }}>
      <h3>{zelf ? 'Vastleggen' : 'Opmerking voor ' + naam.split(' ')[0]}</h3>
      {zelf && (
        <div className="seg" role="group" aria-label="Soort" style={{ marginTop: 0 }}>
          <button className={'sd' + (soort === 'let_op' ? ' on' : '')} onClick={() => setSoort('let_op')}>Waar let ik op?</button>
          <button className={'sd' + (soort === 'reflectie' ? ' on' : '')} onClick={() => setSoort('reflectie')}>Reflectie</button>
        </div>
      )}
      <input type="date" max={vandaag()} value={datum} onChange={(e) => { setDatum(e.target.value); setAct('') }} aria-label="Datum" style={{ marginBottom: 8 }} />
      {opDatum.length > 1 ? (
        <select value={act} onChange={(e) => setAct(e.target.value)} aria-label="Activiteit" style={{ marginBottom: 8 }}>
          <option value="">Bij welke activiteit?</option>
          {opDatum.map((a) => <option key={a.id} value={a.id}>{a.naam}</option>)}
        </select>
      ) : (
        <div className="muted small" style={{ marginBottom: 8 }}>{opDatum.length ? 'Activiteit: ' + opDatum[0].naam : 'Geen activiteit op deze datum'}</div>
      )}
      <textarea id="vastleggen-tekst" rows={4} value={tekst} onChange={(e) => setTekst(e.target.value)}
        placeholder={!zelf ? 'Zichtbaar voor ' + naam.split(' ')[0] + ', de andere HI\'s en de opleiders' : soort === 'let_op' ? 'Waar wil je deze week bewust op letten? Wat verwacht je in dit kader?' : 'Wat kwam je tegen, wat neem je mee?'} />
      <button className="btn" style={{ marginTop: 8 }} onClick={plaats} disabled={bezig || !tekst.trim()}>{zelf ? 'Vastleggen' : 'Plaatsen'}</button>
      <p className="muted small" style={{ margin: '8px 0 0' }}>Zichtbaar voor alle HI's en opleiders. Kan ook achteraf: pas de datum aan.</p>
    </div>
  )
}
