import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { STAND, STKLAS, TRAINER_MODULE, bereik, dag, initialen, isMoment, melding, vandaag, type Activiteit, type Ik, type Module, type Stand, type Weergave } from './lib/data'
import { ga } from './lib/route'
import { huidigeWeek, useCoachModules, volgendeWeek, type TrajectData, type Week } from './lib/traject'
import { status, useLogboek } from './lib/cwo5'
import { CoachBlok, WeekPil, coachRegel } from './coach'
import { Balk, Tag, Venster, toast } from './onderdelen'
import { Opmerking, TijdlijnLijst } from './Traject'
import { Cwo5Tijdlijn, LogboekScherm, Openen } from './Cwo5'
import WeekScherm from './Week'

type Props = { data: TrajectData; laden: () => Promise<void>; ik: Ik; weergave: Weergave; modules: Module[]; tab: string; weekId: string | null }

// Het traject van een trainer in opleiding (TiO), zoals in demo v0.9:
// Traject, Opleidingsmomenten, CWO V-logboek en Tijdlijn, met rechts Nu, Kwalificatie trainer en Opmerking.
export default function TrainerScherm({ data, laden, ik, weergave, modules, tab, weekId }: Props) {
  const zelf = data.deelname.profiel_id === ik.id
  const o = huidigeWeek(data)
  const bevoegd = useCoachModules(o?.id)
  const basis = '/traject/' + data.deelname.id
  const { logboek, laden: ladenLb } = useLogboek({ profiel: data.deelname.profiel_id })
  const week = weekId ? data.weken.find((x) => x.id === weekId) : null
  const kwalificatie = ['A', 'B', 'D'].every((c) => data.mijlpalen.some((m) => modules.find((x) => x.id === m.module_id)?.code === c))

  let main
  if (tab === 'momenten')
    main = week ? (
      <WeekScherm week={week} data={data} ik={ik} weergave={weergave} modules={modules} laden={laden} terug={() => ga(basis + '/momenten')} />
    ) : (
      <Momenten data={data} zelf={zelf} basis={basis} />
    )
  else if (tab === 'cwo')
    main =
      logboek === undefined ? (
        <p className="muted">Laden…</p>
      ) : logboek ? (
        <LogboekScherm l={logboek} ik={ik} weergave={weergave} laden={ladenLb} opMijlpaal={laden} />
      ) : zelf ? (
        <Openen ik={ik} klaar={ladenLb} />
      ) : (
        <div className="card muted">{data.deelname.naam} heeft nog geen CWO V-logboek geopend.</div>
      )
  else if (tab === 'tijdlijn')
    main = logboek ? <Cwo5Tijdlijn logboekId={logboek.id} extra={data.tijdlijn} /> : <TijdlijnLijst regels={data.tijdlijn} laden={laden} />
  else
    main = (
      <>
        <p className="muted small" style={{ marginTop: 0 }}>
          Geen afvinklijst en geen vaste route: per cluster zie je waar {zelf ? 'je' : 'de TiO'} staat, de indicatoren zijn houvast voor het gesprek met de
          begeleider.
        </p>
        <div className="lock" style={{ marginBottom: 12 }}>
          <b>Module A koppelt aan het CWO V-traject.</b> Dat is een eigen traject dat ook mensen volgen die geen TiO zijn. Stand:{' '}
          {logboek ? status(logboek) : 'nog geen logboek geopend'}.
        </div>
        <Modules data={data} ik={ik} weergave={weergave} modules={modules} moment={o} bevoegd={bevoegd} laden={laden} />
      </>
    )

  return (
    <>
      {weergave !== 'tio' && (
        <button className="link" onClick={() => ga(weergave === 'staf' ? '/trainers' : '/')}>
          ‹ {weergave === 'staf' ? 'Alle trainers in opleiding' : 'Terug'}
        </button>
      )}
      <div className="dgrid">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
            <span className="av alt" style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(data.deelname.naam)}</span>
            <div>
              <h1 style={{ fontSize: 30 }}>{zelf ? 'Mijn traject' : data.deelname.naam}</h1>
              <div className="muted small">Trainer in opleiding (TiO) · Traject van een trainer 2026–2027</div>
            </div>
            <span style={{ marginLeft: 'auto' }}><span className="pill prof-t">Profiel: trainer in opleiding</span></span>
          </div>
          <div className="tabs">
            {[['traject', 'Traject'], ['momenten', 'Opleidingsmomenten'], ['cwo', 'CWO V-logboek'], ['tijdlijn', 'Tijdlijn']].map(([a, b]) => (
              <button key={a} className={tab === a ? 'on' : ''} onClick={() => ga(a === 'traject' ? basis : basis + '/' + a)}>{b}</button>
            ))}
          </div>
          {main}
        </div>
        <aside className="side">
          <Nu data={data} moment={o} bevoegd={bevoegd} modules={modules} basis={basis} zelf={zelf} />
          <Kwalificatie data={data} weergave={weergave} modules={modules} laden={laden} cwo={logboek ? status(logboek) : 'nog geen logboek'} behaald={kwalificatie} />
          <Opmerking data={data} zelf={zelf} laden={laden} basis={basis} />
        </aside>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------
// Modules met clusters en indicatoren
// ---------------------------------------------------------------------
const VOLGENDE: Record<Stand, Stand> = { nog_niet: 'mee_bezig', mee_bezig: 'beheerst', beheerst: 'nog_niet' }

function Modules(p: { data: TrajectData; ik: Ik; weergave: Weergave; modules: Module[]; moment: Week | null; bevoegd: Set<string> | null; laden: () => Promise<void> }) {
  const { data, moment } = p
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ind, setInd] = useState<Record<string, boolean>>({})
  const zelf = data.deelname.profiel_id === p.ik.id
  const staf = p.weergave === 'staf'
  const magFocus = !!moment && !moment.afgesloten && (zelf || moment.coach_id === p.ik.id) && moment.focus.length < 3
  const inMoment = new Set(moment?.focus.map((f) => f.cluster_id))

  async function cyclus(cluster: string, nu: Stand) {
    const { error } = await supabase!.rpc('corrigeer_clusterstand', { p_deelname: data.deelname.id, p_cluster: cluster, p_stand: VOLGENDE[nu] })
    if (error) return toast(melding(error))
    toast('Stand bijgewerkt')
    p.laden()
  }
  async function focus(cluster: string, naam: string) {
    if (!moment) return
    const { error } = await supabase!.rpc('voeg_focus_toe', { p_inzet: moment.id, p_cluster: cluster })
    if (error) return toast(melding(error))
    toast(naam + ' is nu focus')
    p.laden()
  }

  return (
    <>
      {p.modules.map((m) => {
        let d = 0, b = 0
        for (const c of m.clusters) {
          const s = data.stand.get(c.id)
          if (s === 'beheerst') d++
          else if (s === 'mee_bezig') b++
        }
        const mp = data.mijlpalen.find((x) => x.module_id === m.id)
        const info = TRAINER_MODULE[m.code]
        const o = !!open[m.id]
        return (
          <div className="mod" key={m.id}>
            <button aria-expanded={o} onClick={() => setOpen((x) => ({ ...x, [m.id]: !o }))}>
              <Tag code={m.code} />
              <div>
                <h2>{m.naam}</h2>
                {m.doel && <div className="muted small">{m.doel}</div>}
                {info && <div className="muted small" style={{ marginTop: 4 }}>Begeleider: {info.beg} · {info.afs}</div>}
                <div style={{ maxWidth: 320, marginTop: 6 }}><Balk d={d} b={b} n={m.clusters.length} /></div>
              </div>
              <div style={{ textAlign: 'right' }}>
                {mp ? <span className="pill p-done">{info?.mijl ?? 'afgerond'}</span> : d + b ? <span className="pill p-busy">mee bezig</span> : <span className="pill p-off">nog niet gestart</span>}
                <div className="muted small" style={{ marginTop: 4 }}>{d}/{m.clusters.length} clusters {o ? '▴' : '▾'}</div>
              </div>
            </button>
            {o && (
              <div className="cls">
                {m.clusters.map((c) => {
                  const s = data.stand.get(c.id) ?? 'nog_niet'
                  const oi = !!ind[c.id]
                  return (
                    <div className="clr" key={c.id}>
                      <div className="clt">
                        <span style={{ fontWeight: 600 }}>{c.naam}</span>
                        <span className="acts">
                          {moment && !moment.afgesloten && (inMoment.has(c.id) ? (
                            <span className="pill p-go">focus nu</span>
                          ) : magFocus && p.bevoegd?.has(m.id) ? (
                            <button className="addw" onClick={() => focus(c.id, c.naam)}>+ focus</button>
                          ) : null)}
                          {staf ? (
                            <button className={'st ' + STKLAS[s]} title="Klik om de stand te wijzigen" onClick={() => cyclus(c.id, s)}>{STAND[s]}</button>
                          ) : (
                            <span className={'st ' + STKLAS[s]}>{STAND[s]}</span>
                          )}
                        </span>
                      </div>
                      <button className="link small" onClick={() => setInd((x) => ({ ...x, [c.id]: !oi }))}>
                        {oi ? '▴ verberg' : '▾ toon'} {c.indicatoren.length} indicatoren
                      </button>
                      {oi && <ul className="il">{c.indicatoren.map((t, i) => <li key={i}>{t.tekst}</li>)}</ul>}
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
// Opleidingsmomenten: kalender van het seizoen en de eigen momenten
// ---------------------------------------------------------------------
function Momenten({ data, zelf, basis }: { data: TrajectData; zelf: boolean; basis: string }) {
  const [kalender, setKalender] = useState<Activiteit[] | null>(null)
  useEffect(() => {
    supabase
      ?.from('activiteiten')
      .select('id, naam, soort, start, eind, open_tot, seizoen, vast')
      .in('soort', ['trainingsweekend', 'meiopleiding'])
      .gte('eind', vandaag())
      .order('start')
      .then(({ data: d }) => setKalender((d ?? []) as Activiteit[]))
  }, [])
  const v = volgendeWeek(data)
  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Opleidingsmomenten</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Planning van de trainingsweekenden, aangevuld met de meiopleiding. In de meiopleiding werk je alleen aan B, C en D; eigen vaardigheid (A) en het
          CWO V-logboek horen bij de trainingsweekenden. Per moment stellen de opleiders één begeleider vast.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="lb">
            <thead><tr><th>Datum</th><th>Moment</th><th></th></tr></thead>
            <tbody>
              {(kalender ?? []).filter(isMoment).map((m) => (
                <tr key={m.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{bereik(m)}</td>
                  <td>
                    <b style={{ fontWeight: 600 }}>{m.naam}</b>
                    <div className="muted small">{m.soort === 'meiopleiding' ? 'Opleiding · alleen B, C en D' : 'Trainingsweekend'}</div>
                  </td>
                  <td>{m.vast === false ? <span className="pill p-busy">nog niet vast</span> : <span className="pill p-done">staat vast</span>}</td>
                </tr>
              ))}
              {kalender && !kalender.length && <tr><td colSpan={3} className="muted">Nog geen komende opleidingsmomenten.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <div className="wk">
        {zelf && v && (
          <div className="card">
            <div style={{ fontWeight: 600 }}>Volgende: {v.activiteiten.naam} ({bereik(v.activiteiten)})</div>
            <div className="muted small">Begeleider (vastgesteld door de opleiders): {coachRegel(v, data.rollen, 'trainer')}</div>
            <div className="muted small" style={{ marginTop: 4 }}>Het moment gaat vanzelf open op {dag(v.activiteiten.start)}.</div>
          </div>
        )}
        {data.weken
          .filter((w) => w.activiteiten.start <= vandaag() || w.open || w.focus.length)
          .map((w) => (
            <button className="wkc" key={w.id} onClick={() => ga(basis + '/week/' + w.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{w.activiteiten.naam}</div>
                <div className="muted small">
                  {bereik(w.activiteiten)} · begeleider {coachRegel(w, data.rollen, 'trainer')} · {w.focus.length} focusclusters
                </div>
              </div>
              <WeekPil w={w} />
            </button>
          ))}
        {!data.weken.length && <div className="card muted">Nog geen opleidingsmomenten. De opleiders plannen je in.</div>}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------
// Zijkolom
// ---------------------------------------------------------------------
function Nu(p: { data: TrajectData; moment: Week | null; bevoegd: Set<string> | null; modules: Module[]; basis: string; zelf: boolean }) {
  const o = p.moment
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Nu</h3>
        {o && <WeekPil w={o} />}
      </div>
      {o ? (
        <>
          <div className="muted small" style={{ margin: '4px 0 6px' }}>{o.activiteiten.naam} · {bereik(o.activiteiten)}</div>
          <CoachBlok week={o} rollen={p.data.rollen} modules={p.modules} bevoegd={p.bevoegd} traject="trainer" titel={p.zelf ? undefined : 'Begeleider'} />
          {o.focus.map((f) => {
            const m = p.modules.find((x) => x.clusters.some((c) => c.id === f.cluster_id))
            const c = m?.clusters.find((x) => x.id === f.cluster_id)
            return (
              <div className="ind" key={f.id}>
                {m && <Tag code={m.code} klein />}
                <span className="t">
                  {c?.naam}
                  <span className="muted small" style={{ display: 'block' }}>
                    {f.bevestigd_stand ? 'bevestigd: ' + STAND[f.bevestigd_stand] : f.zelf_stand ? 'ter bevestiging bij de begeleider' : 'mee bezig'}
                  </span>
                </span>
              </div>
            )
          })}
          <button className="btn" style={{ marginTop: 10, width: '100%' }} onClick={() => ga(p.basis + '/week/' + o.id)}>Moment openen</button>
        </>
      ) : (
        <p className="muted small">Geen open opleidingsmoment.</p>
      )}
    </div>
  )
}

function Kwalificatie(p: { data: TrajectData; weergave: Weergave; modules: Module[]; laden: () => Promise<void>; cwo: string; behaald: boolean }) {
  const op = p.weergave === 'staf'
  const [venster, setVenster] = useState<Module | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  async function akkoord() {
    if (!venster) return
    setBezig(true)
    const { error } = await supabase!.rpc('sluit_module_af', { p_deelname: p.data.deelname.id, p_module: venster.id, p_toelichting: tekst.trim() || null })
    setBezig(false)
    if (error) return toast(melding(error))
    toast(TRAINER_MODULE[venster.code]?.mijl ?? 'Afgerond')
    setVenster(null)
    setTekst('')
    p.laden()
  }
  return (
    <div className="card">
      <h3>Kwalificatie trainer</h3>
      {p.modules.map((m) => {
        const h = p.data.mijlpalen.find((x) => x.module_id === m.id)
        const info = TRAINER_MODULE[m.code]
        return (
          <div className="ms" key={m.id}>
            <span><Tag code={m.code} /> <span style={{ marginLeft: 6 }}>{info?.mijl ?? m.naam}</span></span>
            <span style={{ flex: 'none', textAlign: 'right' }}>
              {h ? (
                <><span className="pill p-done">✓</span><span className="dt">{dag(h.op)}{h.door_p ? ' · ' + h.door_p.naam : ''}</span></>
              ) : m.code === 'A' ? (
                <span className="muted small">{p.cwo}</span>
              ) : op ? (
                <button className="btn sm ghost" onClick={() => setVenster(m)}>Akkoord</button>
              ) : (
                <span className="muted small">door opleider</span>
              )}
            </span>
          </div>
        )
      })}
      <div className="lock" style={{ marginTop: 10 }}>
        {p.behaald ? (
          <><b style={{ color: 'var(--ok)' }}>Kwalificatie trainer behaald.</b> De beheerder zet de rol om naar trainer.</>
        ) : (
          'Trainer na A, B en D. C hoort bij de inzet binnen Vinea.'
        )}
      </div>
      {venster && (
        <Venster titel={TRAINER_MODULE[venster.code]?.mijl ?? 'Akkoord'} ok="Bevestigen" bezig={bezig} opOk={akkoord} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>
            {venster.code === 'C'
              ? 'Rond module C af voor ' + p.data.deelname.naam + '. Dit is geen onderdeel van de kwalificatie, wel van de inzet binnen Vinea.'
              : 'Geef als opleider akkoord op de afsluiting van module ' + venster.code + ' (' + (TRAINER_MODULE[venster.code]?.afs ?? '') + ').'}
          </p>
          <div className="fld"><span>Toelichting</span><textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} /></div>
        </Venster>
      )}
    </div>
  )
}
