import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { supabase } from './lib/supabase'
import { STAND, bereik, clusterVan, coachRol, dag, melding, type Ik, type Module, type Stand, type Weergave } from './lib/data'
import { useCoachModules, type Focus, type TrajectData, type Week } from './lib/traject'
import { CoachBlok, WeekPil } from './coach'
import { Tag, Venster, toast } from './onderdelen'

type Log = { id: string; datum: string; tekst: string; cluster_id: string | null; auteur_id: string; aangemaakt_op: string; bewerkt_op: string | null; profielen: { naam: string } | null }
type Stap = 'begin' | 'tijdens' | 'eind'

type Props = { week: Week; data: TrajectData; ik: Ik; weergave: Weergave; modules: Module[]; laden: () => Promise<void>; terug: () => void }

// Eén week in drie stappen, zoals in demo v0.9: begin (focus kiezen), dagelijks gesprek, eindgesprek.
export default function WeekScherm({ week: w, data, ik, weergave, modules, laden, terug }: Props) {
  const [stap, setStap] = useState<Stap>(w.afgesloten || !w.open ? 'eind' : 'tijdens')
  const [logs, setLogs] = useState<Log[]>([])
  const bevoegd = useCoachModules(w.id)
  const zelf = w.persoon_id === ik.id
  const coach = w.coach_id === ik.id
  const staf = weergave === 'staf'
  const edit = w.open && !w.afgesloten
  const magKiezen = edit && (zelf || coach)
  const tr = data.deelname.traject === 'trainer'

  const ladenLog = useCallback(async () => {
    const { data: l, error } = await supabase!
      .from('logboek')
      .select('id, datum, tekst, cluster_id, auteur_id, aangemaakt_op, bewerkt_op, profielen(naam)')
      .eq('inzet_id', w.id)
      .order('aangemaakt_op', { ascending: false })
    if (error) return toast(melding(error))
    setLogs((l ?? []) as unknown as Log[])
  }, [w.id])
  useEffect(() => {
    ladenLog()
  }, [ladenLog])

  const kop = (f: Focus, weg?: boolean) => {
    const c = clusterVan(modules, f.cluster_id)
    return (
      <div className="h">
        {c && <Tag code={c.module.code} klein />}
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600 }}>{c?.cluster.naam}</div>
          <div className="muted small">{c?.module.naam}</div>
        </div>
        {weg && (
          <button
            className="x"
            aria-label="Verwijderen"
            onClick={async () => {
              const { error } = await supabase!.rpc('verwijder_focus', { p_focus: f.id })
              if (error) return toast(melding(error))
              laden()
            }}
          >
            ×
          </button>
        )}
      </div>
    )
  }

  const coachIsHI = !tr && !!w.coach_id && coachRol(data.rollen.get(w.coach_id)) === 'HI'

  return (
    <div>
      <button className="link" onClick={terug}>‹ {tr ? 'Alle opleidingsmomenten' : 'Alle weken'}</button>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
        <div>
          <h2 style={{ fontSize: 24 }}>
            {w.activiteiten.naam} · {w.locaties.naam}
          </h2>
          <div className="muted small">{bereik(w.activiteiten)}</div>
        </div>
        <WeekPil w={w} />
      </div>
      <CoachBlok week={w} rollen={data.rollen} modules={modules} bevoegd={bevoegd} titel={zelf ? undefined : tr ? 'Begeleider' : 'Coach deze week'} traject={data.deelname.traject} />
      <div className="steps">
        {(
          [
            ['begin', tr ? 'Bij de start' : 'Begin'],
            ['tijdens', tr ? 'Tijdens het werken' : 'Dagelijks gesprek'],
            ['eind', tr ? 'Na afloop' : 'Eindgesprek'],
          ] as [Stap, string][]
        ).map(([a, b]) => (
          <button key={a} className={stap === a ? 'on' : ''} onClick={() => setStap(a)}>
            {b}
          </button>
        ))}
      </div>

      {stap === 'begin' && (
        <Begin w={w} data={data} modules={modules} bevoegd={bevoegd} magKiezen={magKiezen} edit={edit} coachIsHI={coachIsHI} kop={kop} laden={laden} tr={tr} />
      )}
      {stap === 'tijdens' && (
        <Tijdens w={w} data={data} ik={ik} modules={modules} logs={logs} magSchrijven={(edit && (zelf || coach)) || staf} laden={ladenLog} tr={tr} />
      )}
      {stap === 'eind' && <Eind w={w} data={data} ik={ik} staf={staf} edit={edit} kop={kop} laden={laden} tr={tr} />}
    </div>
  )
}

// ---------------------------------------------------------------------
// Begin: focus kiezen
// ---------------------------------------------------------------------
function Begin(p: {
  w: Week; data: TrajectData; modules: Module[]; bevoegd: Set<string> | null; magKiezen: boolean; edit: boolean; coachIsHI: boolean
  kop: (f: Focus, weg?: boolean) => ReactElement; laden: () => Promise<void>; tr: boolean
}) {
  const { w } = p
  const [kies, setKies] = useState(false)
  const rol = p.w.coach_id ? coachRol(p.data.rollen.get(p.w.coach_id), 'trainer') : ''
  return (
    <>
      {p.tr ? (
        <p className="muted small">
          Bij de start bepaal je met je begeleider waar je staat en kies je één tot drie onderdelen.
          {rol && rol !== 'opleider' && rol !== 'OiO' ? ' Je begeleider is ' + rol + ', dus je kiest uit de modules die hij of zij begeleidt.' : ''}
          {w.activiteiten.soort === 'meiopleiding' ? ' In de meiopleiding werk je alleen aan B, C en D: geen eigen training.' : ''}
        </p>
      ) : (
        <p className="muted small">
          Aan het begin van de week kies je samen met je coach één tot drie clusters als focus.
          {p.coachIsHI ? ' Je coach is HI, dus de focus ligt deze week op de organisatiefase (module A of B), plus wat de opleiders je coach dit seizoen extra toevertrouwen.' : ''}
        </p>
      )}
      {w.focus.map((f) => {
        const c = clusterVan(p.modules, f.cluster_id)
        return (
          <div className="it" key={f.id}>
            {p.kop(f, p.magKiezen && !f.zelf_stand && !f.bevestigd_op)}
            <details style={{ margin: '8px 0 0 34px' }}>
              <summary className="small muted">Indicatoren als houvast</summary>
              <ul className="il">
                {c?.cluster.indicatoren.map((t, i) => (
                  <li key={i}>{t.tekst}</li>
                ))}
              </ul>
            </details>
          </div>
        )
      })}
      {!w.focus.length && <p className="muted">Nog geen focus gekozen.</p>}
      {p.magKiezen ? (
        w.focus.length < 3 ? (
          <button className="btn ghost" onClick={() => setKies(true)}>+ Focuscluster kiezen</button>
        ) : (
          <div className="lock">Drie focusclusters is het maximum voor één week.</div>
        )
      ) : p.edit ? (
        <div className="lock">{p.tr ? 'De TiO en de begeleider kiezen de focus.' : 'Het kaderlid en de coach kiezen de focus.'}</div>
      ) : null}
      {kies && <Kiezen {...p} sluit={() => setKies(false)} />}
    </>
  )
}

function Kiezen(p: { w: Week; data: TrajectData; modules: Module[]; bevoegd: Set<string> | null; coachIsHI: boolean; laden: () => Promise<void>; sluit: () => void; tr: boolean }) {
  const { w, data } = p
  const [gekozen, setGekozen] = useState<string[]>([])
  const [bezig, setBezig] = useState(false)
  const al = new Set(w.focus.map((f) => f.cluster_id))
  const ruimte = 3 - w.focus.length
  const mag = p.modules.filter((m) => m.afsluiting !== 'stappen' && p.bevoegd?.has(m.id))
  const bezigMet = mag.flatMap((m) => m.clusters.filter((c) => data.stand.get(c.id) === 'mee_bezig' && !al.has(c.id)).map((c) => ({ m, c })))
  const coachNaam = w.coach?.naam ?? 'je coach'

  const regel = (m: Module, c: Module['clusters'][number]) => {
    const aan = gekozen.includes(c.id)
    return (
      <label key={c.id}>
        <input
          type="checkbox"
          checked={aan}
          disabled={!aan && gekozen.length >= ruimte}
          onChange={() => setGekozen((g) => (aan ? g.filter((x) => x !== c.id) : [...g, c.id]))}
        />
        <Tag code={m.code} />
        <span>
          <b style={{ fontWeight: 600 }}>{c.naam}</b>
          <span className="muted small" style={{ display: 'block' }}>
            {m.naam} · {STAND[data.stand.get(c.id) ?? 'nog_niet']}
          </span>
        </span>
      </label>
    )
  }

  async function toevoegen() {
    if (!gekozen.length) return toast('Kies minstens één cluster')
    setBezig(true)
    for (const c of gekozen) {
      const { error } = await supabase!.rpc('voeg_focus_toe', { p_inzet: w.id, p_cluster: c })
      if (error) {
        setBezig(false)
        toast(melding(error))
        return p.laden()
      }
    }
    setBezig(false)
    toast(gekozen.length + ' focuscluster(s) toegevoegd')
    p.sluit()
    p.laden()
  }

  return (
    <Venster titel="Focus kiezen voor deze week" ok="Toevoegen" bezig={bezig} opOk={toevoegen} sluit={p.sluit}>
      <p className="muted small" style={{ marginTop: 0 }}>
        Kies samen met je {p.tr ? 'begeleider' : 'coach'} ({coachNaam}) één tot drie clusters. Je kunt er nog {ruimte} kiezen.
        {p.tr ? ' Je ziet de modules die deze begeleider begeleidt.' : ''}
      </p>
      <div className="pick">
        {bezigMet.length > 0 && (
          <>
            <h3>Suggesties: nog mee bezig</h3>
            {bezigMet.map(({ m, c }) => regel(m, c))}
          </>
        )}
        {mag.map((m) => {
          const l = m.clusters.filter((c) => !al.has(c.id) && data.stand.get(c.id) !== 'mee_bezig' && data.stand.get(c.id) !== 'beheerst')
          return l.length ? (
            <div key={m.id}>
              <h3>
                {m.code} · {m.naam}
              </h3>
              {l.map((c) => regel(m, c))}
            </div>
          ) : null
        })}
        {p.coachIsHI && (
          <div className="lock">
            Je coach is HI en begeleidt deze week alleen de modules hierboven. De andere modules kies je in een week met een opleider of OiO als coach.
            Beoordelaar 4 loopt apart, via stappen.
          </div>
        )}
      </div>
    </Venster>
  )
}

// ---------------------------------------------------------------------
// Tijdens: dagelijks gesprek
// ---------------------------------------------------------------------
function Tijdens(p: { w: Week; data: TrajectData; ik: Ik; modules: Module[]; logs: Log[]; magSchrijven: boolean; laden: () => Promise<void>; tr: boolean }) {
  const { w } = p
  const [cluster, setCluster] = useState(w.focus[0]?.cluster_id ?? '')
  const [tekst, setTekst] = useState('')
  const [bewerk, setBewerk] = useState<{ id: string; tekst: string } | null>(null)

  const rolVan = (id: string) =>
    id === w.persoon_id ? (p.tr ? 'TiO' : 'kaderlid') : coachRol(p.data.rollen.get(id), p.data.deelname.traject) || (id === w.coach_id ? (p.tr ? 'begeleider' : 'coach') : '')

  async function plaats() {
    if (!tekst.trim()) return
    const { error } = await supabase!.from('logboek').insert({ inzet_id: w.id, tekst: tekst.trim(), cluster_id: cluster || null })
    if (error) return toast(melding(error))
    setTekst('')
    toast('Gesprek vastgelegd')
    p.laden()
  }
  async function opslaan() {
    if (!bewerk?.tekst.trim()) return
    const { error } = await supabase!.from('logboek').update({ tekst: bewerk.tekst.trim() }).eq('id', bewerk.id)
    if (error) return toast(melding(error))
    setBewerk(null)
    p.laden()
  }

  return (
    <>
      {p.tr ? (
        <p className="muted small">Tijdens het werken verzamel je observaties en feedback. Leg ze hier kort vast.</p>
      ) : (
        <p className="muted small">
          Elke dag een kort gesprek met je coach: wat ging goed, wat pak je morgen op? Zet het hier in een paar zinnen neer. Anderen, zoals de HI,
          plaatsen een opmerking op de tijdlijn.
        </p>
      )}
      {p.magSchrijven && (
        <div className="card" style={{ marginBottom: 12 }}>
          <div className="inl" style={{ margin: 0, flexWrap: 'wrap' }}>
            <select value={cluster} onChange={(e) => setCluster(e.target.value)} style={{ flex: '0 1 220px' }} aria-label="Bij welk cluster">
              {w.focus.map((f) => {
                const c = clusterVan(p.modules, f.cluster_id)
                return (
                  <option key={f.id} value={f.cluster_id}>
                    {c?.module.code} · {c?.cluster.naam}
                  </option>
                )
              })}
              <option value="">algemeen</option>
            </select>
            <input
              value={tekst}
              onChange={(e) => setTekst(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && plaats()}
              placeholder={p.tr ? 'Observatie of feedback…' : 'Kort verslag van het gesprek van vandaag…'}
              style={{ flex: '1 1 240px' }}
            />
            <button className="btn sm" onClick={plaats} disabled={!tekst.trim()}>Plaats</button>
          </div>
        </div>
      )}
      {p.logs.map((l) => {
        const c = clusterVan(p.modules, l.cluster_id)
        const rol = rolVan(l.auteur_id)
        const later = l.aangemaakt_op.slice(0, 10) > w.activiteiten.open_tot
        return (
          <div className="note" key={l.id}>
            <div className="w">
              {dag(l.datum)} · {l.profielen?.naam ?? 'Onbekend'}
              {rol ? ' · ' + rol : ''}
              {c ? ` · ${c.module.code} ${c.cluster.naam}` : ''}
              {l.bewerkt_op ? ' · bewerkt' : ''}
              {later ? ' · later toegevoegd' : ''}
              {l.auteur_id === p.ik.id && bewerk?.id !== l.id && (
                <>
                  {' · '}
                  <button className="link small" style={{ padding: 0 }} onClick={() => setBewerk({ id: l.id, tekst: l.tekst })}>
                    bewerk
                  </button>
                </>
              )}
            </div>
            {bewerk?.id === l.id ? (
              <>
                <textarea rows={3} value={bewerk.tekst} onChange={(e) => setBewerk({ id: l.id, tekst: e.target.value })} />
                <div className="inl">
                  <button className="btn sm" onClick={opslaan}>Opslaan</button>
                  <button className="btn sm ghost" onClick={() => setBewerk(null)}>Annuleren</button>
                </div>
              </>
            ) : (
              <div style={{ whiteSpace: 'pre-wrap' }}>{l.tekst}</div>
            )}
          </div>
        )
      })}
      {!p.logs.length && <p className="muted">{p.tr ? 'Nog niets vastgelegd.' : 'Nog geen gesprekken vastgelegd.'}</p>}
    </>
  )
}

// ---------------------------------------------------------------------
// Eind: zelfbeoordeling en bevestiging
// ---------------------------------------------------------------------
const NAAM: Record<Stand, string> = { nog_niet: 'Nog niet', mee_bezig: 'Mee bezig', beheerst: 'Beheerst' }

function Eind(p: { w: Week; data: TrajectData; ik: Ik; staf: boolean; edit: boolean; kop: (f: Focus) => ReactElement; laden: () => Promise<void>; tr: boolean }) {
  const { w } = p
  const zelf = w.persoon_id === p.ik.id
  const coach = w.coach_id === p.ik.id
  return (
    <>
      {p.tr ? (
        <p className="muted small">
          <b>Na afloop:</b> de TiO beoordeelt zichzelf per focuscluster, de begeleider bevestigt of past aan. Zijn alle clusters bevestigd, dan sluit het
          moment.
        </p>
      ) : (
        <p className="muted small">
          <b>Stap 1:</b> het kaderlid vult per focuscluster zelf in of het beheerst is of nog bezig, met een korte reflectie. <b>Stap 2:</b> in het
          eindgesprek bevestigt de coach of past het aan. Zijn alle clusters bevestigd, dan sluit de week.
        </p>
      )}
      {w.focus.map((f) => (
        <EindCluster key={f.id} f={f} w={w} zelf={zelf} coach={coach} staf={p.staf} edit={p.edit} kop={p.kop} laden={p.laden} tr={p.tr} />
      ))}
      {!w.focus.length && <p className="muted">Nog geen focus gekozen.</p>}
    </>
  )
}

function EindCluster(p: { f: Focus; w: Week; zelf: boolean; coach: boolean; staf: boolean; edit: boolean; kop: (f: Focus) => ReactElement; laden: () => Promise<void>; tr: boolean }) {
  const { f, w } = p
  const [reflectie, setReflectie] = useState(f.zelf_toelichting ?? '')
  const [opm, setOpm] = useState('')
  const [bezig, setBezig] = useState(false)
  const ikVulIn = p.zelf && p.edit && !f.bevestigd_op
  const ikBevestig = ((p.coach && p.edit) || p.staf) && !!f.zelf_stand && !f.bevestigd_op

  async function zelfbeoordeling(stand: Stand, tekst: string) {
    const { error } = await supabase!.rpc('zelfbeoordeling', { p_focus: f.id, p_stand: stand, p_toelichting: tekst.trim() || null })
    if (error) return toast(melding(error))
    p.laden()
  }
  async function bevestig(stand: Stand) {
    setBezig(true)
    const { error } = await supabase!.rpc('bevestig_focus', { p_focus: f.id, p_stand: stand, p_toelichting: opm.trim() || null })
    setBezig(false)
    if (error) return toast(melding(error))
    const rest = w.focus.filter((x) => x.id !== f.id && !x.bevestigd_op).length
    toast(rest ? 'Bevestigd' : 'Alle clusters bevestigd, ' + (p.tr ? 'moment' : 'week') + ' afgesloten')
    p.laden()
  }

  let bev
  if (f.bevestigd_stand)
    bev = (
      <div className={'res ' + (f.bevestigd_stand === 'beheerst' ? 'done' : 'busy')}>
        <b>{NAAM[f.bevestigd_stand]}</b> · bevestigd door {f.door?.naam ?? (p.tr ? 'de begeleider' : 'de coach')}
        {f.bevestigd_stand !== f.zelf_stand ? ' (aangepast)' : ''}
        {f.bevestigd_toelichting && <div style={{ marginTop: 3 }}>{f.bevestigd_toelichting}</div>}
      </div>
    )
  else if (!f.zelf_stand) bev = <div className="lock">Wacht op de zelfbeoordeling van {p.tr ? 'de TiO' : 'het kaderlid'}.</div>
  else if (ikBevestig) {
    const ander: Stand = f.zelf_stand === 'beheerst' ? 'mee_bezig' : 'beheerst'
    bev = (
      <div className="conf">
        <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>{p.coach ? (p.tr ? 'Jij bent begeleider: bevestigen?' : 'Jij bent coach: bevestigen?') : 'Als opleider bevestigen?'}</div>
        <input value={opm} onChange={(e) => setOpm(e.target.value)} placeholder="Opmerking (optioneel)" />
        <div className="inl">
          <button className="btn sm" disabled={bezig} onClick={() => bevestig(f.zelf_stand!)}>Akkoord: {STAND[f.zelf_stand]}</button>
          <button className="btn sm ghost" disabled={bezig} onClick={() => bevestig(ander)}>Aanpassen naar {STAND[ander]}</button>
        </div>
      </div>
    )
  } else bev = <div className="lock">Ter bevestiging bij {p.tr ? '' : 'coach '}{w.coach?.naam ?? '(nog niet toegewezen)'}.</div>

  return (
    <div className="it">
      {p.kop(f)}
      <div style={{ marginLeft: 34 }}>
        <div className="small muted" style={{ marginTop: 8 }}>Zelfbeoordeling{p.zelf ? '' : p.tr ? ' van de TiO' : ' van het kaderlid'}</div>
        <div className="seg">
          <button className={'sd' + (f.zelf_stand === 'beheerst' ? ' on' : '')} disabled={!ikVulIn} onClick={() => zelfbeoordeling('beheerst', reflectie)}>
            ✓ Beheerst
          </button>
          <button className={'sb' + (f.zelf_stand === 'mee_bezig' ? ' on' : '')} disabled={!ikVulIn} onClick={() => zelfbeoordeling('mee_bezig', reflectie)}>
            Nog bezig
          </button>
        </div>
        {ikVulIn ? (
          <>
            <textarea
              rows={2}
              value={reflectie}
              onChange={(e) => setReflectie(e.target.value)}
              onBlur={() => f.zelf_stand && reflectie !== (f.zelf_toelichting ?? '') && zelfbeoordeling(f.zelf_stand, reflectie)}
              placeholder="Waarom? Wat laat je zien, wat wil je nog oefenen?"
            />
            {!f.zelf_stand && reflectie && <div className="muted small">Kies hierboven beheerst of nog bezig; dan wordt je reflectie bewaard.</div>}
          </>
        ) : (
          f.zelf_toelichting && (
            <div className="note">
              <div className="w">reflectie {p.tr ? 'TiO' : 'kaderlid'}</div>
              {f.zelf_toelichting}
            </div>
          )
        )}
        {bev}
      </div>
    </div>
  )
}
