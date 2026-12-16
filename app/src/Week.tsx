import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { STAND, clusterVan, datum, isOpen, type Ik, type Inzet, type Module, type Stand } from './lib/data'

type Focus = {
  id: string
  cluster_id: string
  zelf_stand: Stand | null
  zelf_toelichting: string | null
  bevestigd_stand: Stand | null
  bevestigd_toelichting: string | null
  bevestigd_op: string | null
}
type Log = { id: string; datum: string; tekst: string; cluster_id: string | null; auteur_id: string; bewerkt_op: string | null; profielen: { naam: string } | null }

type Props = { inzet: Inzet; deelnaam: string; zelfVan: boolean; ik: Ik; modules: Module[]; terug: () => void }

// Eén week: focus kiezen, dagelijks logboek, eindgesprek (zelfbeoordeling + bevestiging).
export default function Week({ inzet, deelnaam, zelfVan, ik, modules, terug }: Props) {
  const [focus, setFocus] = useState<Focus[]>([])
  const [logs, setLogs] = useState<Log[]>([])
  const [bevoegd, setBevoegd] = useState<Set<string>>(new Set())
  const [fout, setFout] = useState('')

  const a = inzet.activiteiten
  const open = isOpen(a)
  const zelf = inzet.persoon_id === ik.id
  const coach = inzet.coach_id === ik.id
  const magWerken = ik.opleider || (open && (zelf || coach))
  const afgesloten = focus.length > 0 && focus.every((f) => f.bevestigd_op)

  const laden = useCallback(async () => {
    const db = supabase
    if (!db) return
    const [f, l, b] = await Promise.all([
      db.from('focus').select('id, cluster_id, zelf_stand, zelf_toelichting, bevestigd_stand, bevestigd_toelichting, bevestigd_op').eq('inzet_id', inzet.id).order('aangemaakt_op'),
      db.from('logboek').select('id, datum, tekst, cluster_id, auteur_id, bewerkt_op, profielen(naam)').eq('inzet_id', inzet.id).order('aangemaakt_op', { ascending: false }),
      db.rpc('bevoegde_modules', { p_inzet: inzet.id }),
    ])
    const err = f.error || l.error || b.error
    if (err) return setFout('Ophalen lukte niet: ' + err.message)
    setFocus((f.data ?? []) as Focus[])
    setLogs((l.data ?? []) as unknown as Log[])
    setBevoegd(new Set(((b.data ?? []) as string[])))
  }, [inzet.id])

  useEffect(() => {
    laden()
  }, [laden])

  // Voert een actie uit en toont de melding van de database als die weigert
  async function doe(actie: () => PromiseLike<{ error: { message: string } | null }>) {
    setFout('')
    const { error } = await actie()
    if (error) setFout(error.message)
    await laden()
    return !error
  }

  return (
    <div>
      <button className="link" onClick={terug}>
        ‹ Terug naar het traject
      </button>
      <div className="balk">
        <div>
          <h2 className="titel">
            {a.naam} · {inzet.locaties.naam}
          </h2>
          <p className="muted">
            {zelfVan ? '' : deelnaam + ' · '}
            {datum(a.start)} – {datum(a.eind)} · coach {inzet.coach?.naam ?? 'nog niet gekozen'}
          </p>
        </div>
        <span className={'pil ' + (open && !afgesloten ? 'open' : 'dicht')}>
          {afgesloten ? 'afgesloten' : open ? 'open t/m ' + datum(a.open_tot, true) : 'gesloten'}
        </span>
      </div>
      {fout && <p className="fout melding">{fout}</p>}

      <FocusKiezen focus={focus} modules={modules} bevoegd={bevoegd} mag={magWerken} isCoachHI={!!inzet.coach_id && bevoegd.size <= 2}
        toevoegen={(c) => doe(() => supabase!.rpc('voeg_focus_toe', { p_inzet: inzet.id, p_cluster: c }))}
        weghalen={(f) => doe(() => supabase!.rpc('verwijder_focus', { p_focus: f }))} />

      <Logboek logs={logs} focus={focus} modules={modules} ik={ik} mag={magWerken}
        schrijven={(tekst, cluster) => doe(() => supabase!.from('logboek').insert({ inzet_id: inzet.id, tekst, cluster_id: cluster || null }))}
        bewerken={(id, tekst) => doe(() => supabase!.from('logboek').update({ tekst }).eq('id', id))} />

      <Eindgesprek focus={focus} modules={modules} open={open} zelf={zelf} coach={coach} opleider={ik.opleider}
        zelfbeoordeling={(f, s, t) => doe(() => supabase!.rpc('zelfbeoordeling', { p_focus: f, p_stand: s, p_toelichting: t }))}
        bevestigen={(f, s, t) => doe(() => supabase!.rpc('bevestig_focus', { p_focus: f, p_stand: s, p_toelichting: t || null }))} />
    </div>
  )
}

function FocusKiezen(p: {
  focus: Focus[]; modules: Module[]; bevoegd: Set<string>; mag: boolean; isCoachHI: boolean
  toevoegen: (cluster: string) => Promise<boolean>; weghalen: (focus: string) => Promise<boolean>
}) {
  const [keuze, setKeuze] = useState('')
  const gekozen = new Set(p.focus.map((f) => f.cluster_id))
  const kan = p.modules.filter((m) => p.bevoegd.has(m.id))
  return (
    <div className="kaart">
      <h3 className="kaartkop">1. Focus van deze week</h3>
      <p className="muted klein">Kies aan het begin van de week samen met je coach één tot drie clusters.</p>
      {!p.focus.length && <p className="muted">Nog geen focus gekozen.</p>}
      <ul className="lijst">
        {p.focus.map((f) => {
          const c = clusterVan(p.modules, f.cluster_id)
          return (
            <li key={f.id}>
              <span>
                <span className="code">{c?.module.code}</span> {c?.cluster.naam}
              </span>
              {p.mag && !f.bevestigd_op && (
                <button className="link klein" onClick={() => p.weghalen(f.id)}>
                  weghalen
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {p.mag && p.focus.length < 3 && (
        <div className="regel">
          <select value={keuze} onChange={(e) => setKeuze(e.target.value)} aria-label="Cluster kiezen">
            <option value="">Kies een cluster…</option>
            {kan.map((m) => (
              <optgroup key={m.id} label={`${m.code} · ${m.naam}`}>
                {m.clusters.filter((c) => !gekozen.has(c.id)).map((c) => (
                  <option key={c.id} value={c.id}>{c.naam}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <button className="knop" disabled={!keuze} onClick={async () => { if (await p.toevoegen(keuze)) setKeuze('') }}>
            Toevoegen
          </button>
        </div>
      )}
      {p.mag && p.isCoachHI && <p className="muted klein">De coach begeleidt deze week module A en B. Andere modules kennen de opleiders per seizoen toe.</p>}
    </div>
  )
}

function Logboek(p: {
  logs: Log[]; focus: Focus[]; modules: Module[]; ik: Ik; mag: boolean
  schrijven: (tekst: string, cluster: string) => Promise<boolean>; bewerken: (id: string, tekst: string) => Promise<boolean>
}) {
  const [tekst, setTekst] = useState('')
  const [cluster, setCluster] = useState('')
  const [bewerk, setBewerk] = useState<{ id: string; tekst: string } | null>(null)
  return (
    <div className="kaart">
      <h3 className="kaartkop">2. Dagelijks gesprek</h3>
      <p className="muted klein">Kort vastleggen wat je besprak en wat je morgen doet.</p>
      {p.mag && (
        <div className="schrijf">
          <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Wat ging goed, wat pak je morgen op?" />
          <div className="regel">
            <select value={cluster} onChange={(e) => setCluster(e.target.value)} aria-label="Bij welk cluster">
              <option value="">Algemeen</option>
              {p.focus.map((f) => {
                const c = clusterVan(p.modules, f.cluster_id)
                return <option key={f.id} value={f.cluster_id}>{c?.module.code} · {c?.cluster.naam}</option>
              })}
            </select>
            <button className="knop" disabled={!tekst.trim()} onClick={async () => { if (await p.schrijven(tekst.trim(), cluster)) setTekst('') }}>
              Opslaan
            </button>
          </div>
        </div>
      )}
      {!p.logs.length && <p className="muted">Nog niets vastgelegd.</p>}
      {p.logs.map((l) => {
        const c = clusterVan(p.modules, l.cluster_id)
        return (
          <div className="log" key={l.id}>
            <div className="muted klein">
              {datum(l.datum, true)} · {l.profielen?.naam ?? 'onbekend'}
              {c && <> · <span className="code">{c.module.code}</span> {c.cluster.naam}</>}
              {l.bewerkt_op && <> · bewerkt</>}
              {l.auteur_id === p.ik.id && bewerk?.id !== l.id && (
                <> · <button className="link klein" onClick={() => setBewerk({ id: l.id, tekst: l.tekst })}>bewerk</button></>
              )}
            </div>
            {bewerk?.id === l.id ? (
              <div className="schrijf">
                <textarea rows={3} value={bewerk.tekst} onChange={(e) => setBewerk({ id: l.id, tekst: e.target.value })} />
                <div className="regel">
                  <button className="knop" onClick={async () => { if (await p.bewerken(l.id, bewerk.tekst.trim())) setBewerk(null) }}>Opslaan</button>
                  <button className="link" onClick={() => setBewerk(null)}>annuleren</button>
                </div>
              </div>
            ) : (
              <p className="logtekst">{l.tekst}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Eindgesprek(p: {
  focus: Focus[]; modules: Module[]; open: boolean; zelf: boolean; coach: boolean; opleider: boolean
  zelfbeoordeling: (focus: string, stand: Stand, toelichting: string) => Promise<boolean>
  bevestigen: (focus: string, stand: Stand, toelichting: string) => Promise<boolean>
}) {
  return (
    <div className="kaart">
      <h3 className="kaartkop">3. Eindgesprek</h3>
      <p className="muted klein">
        <b>Stap 1:</b> het kaderlid vult per focuscluster in of het beheerst is of nog bezig. <b>Stap 2:</b> de coach bevestigt of past aan. Zijn alle clusters bevestigd, dan is de week afgesloten.
      </p>
      {!p.focus.length && <p className="muted">Eerst een focus kiezen.</p>}
      {p.focus.map((f) => (
        <EindCluster key={f.id} f={f} {...p} />
      ))}
    </div>
  )
}

function EindCluster(p: {
  f: Focus; modules: Module[]; open: boolean; zelf: boolean; coach: boolean; opleider: boolean
  zelfbeoordeling: (focus: string, stand: Stand, toelichting: string) => Promise<boolean>
  bevestigen: (focus: string, stand: Stand, toelichting: string) => Promise<boolean>
}) {
  const { f } = p
  const c = clusterVan(p.modules, f.cluster_id)
  const [zs, setZs] = useState<Stand>(f.zelf_stand ?? 'mee_bezig')
  const [zt, setZt] = useState(f.zelf_toelichting ?? '')
  const [bt, setBt] = useState('')
  const magZelf = p.zelf && p.open && !f.bevestigd_op
  const magBevestigen = (p.opleider || (p.coach && p.open)) && !!f.zelf_stand && !f.bevestigd_op
  const ander: Stand = f.zelf_stand === 'beheerst' ? 'mee_bezig' : 'beheerst'

  return (
    <div className="eind">
      <div className="rij">
        <b><span className="code">{c?.module.code}</span> {c?.cluster.naam}</b>
        {f.bevestigd_stand ? <span className={'stand ' + f.bevestigd_stand}>bevestigd: {STAND[f.bevestigd_stand]}</span> : f.zelf_stand ? <span className="pil dicht">wacht op coach</span> : null}
      </div>

      {f.zelf_stand && !magZelf && (
        <p className="klein">
          <span className="muted">Zelfbeoordeling:</span> {STAND[f.zelf_stand]}
          {f.zelf_toelichting && <> — {f.zelf_toelichting}</>}
        </p>
      )}
      {f.bevestigd_toelichting && <p className="klein"><span className="muted">Coach:</span> {f.bevestigd_toelichting}</p>}

      {magZelf && (
        <div className="schrijf">
          <div className="keuzes" role="radiogroup" aria-label="Zelfbeoordeling">
            {(['mee_bezig', 'beheerst'] as Stand[]).map((s) => (
              <label key={s}><input type="radio" checked={zs === s} onChange={() => setZs(s)} /> {STAND[s]}</label>
            ))}
          </div>
          <textarea rows={2} value={zt} onChange={(e) => setZt(e.target.value)} placeholder="Korte toelichting: waaraan zie je dat?" />
          <div className="regel">
            <button className="knop" onClick={() => p.zelfbeoordeling(f.id, zs, zt.trim())}>{f.zelf_stand ? 'Bijwerken' : 'Opslaan'}</button>
          </div>
        </div>
      )}

      {magBevestigen && (
        <div className="schrijf">
          <textarea rows={2} value={bt} onChange={(e) => setBt(e.target.value)} placeholder="Toelichting van de coach (optioneel)" />
          <div className="regel">
            <button className="knop" onClick={() => p.bevestigen(f.id, f.zelf_stand!, bt.trim())}>Eens: {STAND[f.zelf_stand!]}</button>
            <button className="knop licht" onClick={() => p.bevestigen(f.id, ander, bt.trim())}>Aanpassen naar {STAND[ander]}</button>
          </div>
        </div>
      )}
    </div>
  )
}
