import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { INZET_VELDEN, KADERFUNCTIE, isOpen, isVoorbij, type Ik, type Inzet, type Module, type Stand, type Weergave } from './lib/data'
import { ga } from './lib/route'
import { Balk } from './onderdelen'

type Deelname = {
  id: string
  profiel_id: string
  profielen: { naam: string } | null
  clusterstand: { cluster_id: string; stand: Stand }[]
  mijlpalen: { module_id: string; soort: 'afgerond' | 'go'; ingetrokken_op: string | null }[]
  go_aanvragen: { module_id: string; status: string }[]
  b4_traject: { start_go_op: string | null; b4_stappen: { stap: number }[] } | null
}
type InzetF = Inzet & { focus: { zelf_stand: Stand | null; bevestigd_op: string | null }[] }

type Props = { ik: Ik; weergave: Weergave; modules: Module[]; filter: string }

const FILTERS: [string, string][] = [
  ['alle', 'Alle'],
  ['mij', 'Ik begeleid nu'],
  ['week', 'Nu op kamp'],
  ['wacht', 'Wacht op bevestiging'],
  ['go', 'Go-gesprek gevraagd'],
  ['zc', 'Zeilcoaches'],
  ['sc', 'Schippers'],
]

// Tabbladen bovenaan voor opleiders (HI's en Trainers & CWO V volgen na fase 1)
export function StafTabs({ actief }: { actief: 'kl' | 'plan' }) {
  return (
    <div className="tabs" style={{ marginTop: 0 }}>
      <button className={actief === 'kl' ? 'on' : ''} onClick={() => ga('/')}>Kaderleden</button>
      <button className={actief === 'plan' ? 'on' : ''} onClick={() => ga('/planning')}>Coachplanning</button>
    </div>
  )
}

// Startscherm per rol. Kaderlid: meteen naar het eigen traject.
// Opleider: tellers, filters en alle kaderleden. HI: de kaderleden op de eigen locatie.
export default function Overzicht({ ik, weergave, modules, filter }: Props) {
  const [deelnames, setDeelnames] = useState<Deelname[] | null>(null)
  const [inzet, setInzet] = useState<InzetF[]>([])
  const [fout, setFout] = useState('')

  useEffect(() => {
    const db = supabase
    if (!db || weergave === 'beheer') return
    ;(async () => {
      const [d, w] = await Promise.all([
        db
          .from('deelnames')
          .select('id, profiel_id, profielen(naam), clusterstand(cluster_id, stand), mijlpalen(module_id, soort, ingetrokken_op), go_aanvragen(module_id, status), b4_traject(start_go_op, b4_stappen(stap))')
          .eq('traject_id', 'kader'),
        db.from('inzet').select(INZET_VELDEN + ', focus(zelf_stand, bevestigd_op)').eq('functie', 'kader'),
      ])
      const err = d.error || w.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      const lijst = (d.data ?? []) as unknown as Deelname[]
      if (weergave === 'kaderlid') {
        const eigen = lijst.find((x) => x.profiel_id === ik.id)
        if (eigen) return window.location.replace('#/traject/' + eigen.id)
      }
      setDeelnames(lijst.filter((x) => x.profiel_id !== ik.id).sort((a, b) => (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setInzet((w.data ?? []) as unknown as InzetF[])
    })()
  }, [ik.id, weergave])

  if (weergave === 'beheer')
    return (
      <>
        <h1 style={{ fontSize: 34 }}>Beheer</h1>
        <div className="card" style={{ marginTop: 14 }}>
          <p style={{ margin: 0 }}>Gebruikers, rollen en de inhoud van de trajecten beheer je voorlopig in Supabase (testproject).</p>
          <p className="muted small" style={{ margin: '6px 0 0' }}>Een beheerscherm in de site komt later.</p>
        </div>
      </>
    )

  if (weergave === 'kaderlid')
    return deelnames === null ? (
      fout ? <p className="melding">{fout}</p> : <p className="muted">Laden…</p>
    ) : (
      <div className="card">Je hebt nog geen kadertraject. De opleiders zetten het voor je klaar.</div>
    )

  const hi = weergave === 'hi'
  const open = inzet.filter((x) => isOpen(x.activiteiten))
  const weekVan = (p: string) => open.find((x) => x.persoon_id === p)
  const functieVan = (p: string) => {
    const w = weekVan(p)
    if (w?.kaderfunctie) return w.kaderfunctie
    return [...inzet].filter((x) => x.persoon_id === p && x.kaderfunctie).sort((a, b) => b.activiteiten.start.localeCompare(a.activiteiten.start))[0]?.kaderfunctie ?? null
  }
  const wacht = (p: string) => weekVan(p)?.focus.filter((f) => f.zelf_stand && !f.bevestigd_op).length ?? 0
  const goGevraagd = (d: Deelname) => d.go_aanvragen.filter((g) => g.status === 'open').map((g) => modules.find((m) => m.id === g.module_id)?.code ?? '?')
  const ikBegeleid = (p: string) => weekVan(p)?.coach_id === ik.id

  const alle = deelnames ?? []
  const zonderCoach = inzet.filter((x) => !x.coach_id && !isVoorbij(x.activiteiten))
  const perActiviteit = new Map<string, number>()
  for (const x of zonderCoach) perActiviteit.set(x.activiteiten.naam, (perActiviteit.get(x.activiteiten.naam) ?? 0) + 1)
  const nWacht = alle.reduce((n, d) => n + wacht(d.profiel_id), 0)
  const nGo = alle.filter((d) => goGevraagd(d).length).length
  const nMij = alle.filter((d) => ikBegeleid(d.profiel_id)).length
  const nActief = alle.filter((d) => weekVan(d.profiel_id)).length

  const rijen = alle.filter((d) => {
    const p = d.profiel_id
    switch (filter) {
      case 'mij': return ikBegeleid(p)
      case 'week': return !!weekVan(p)
      case 'wacht': return wacht(p) > 0
      case 'go': return goGevraagd(d).length > 0
      case 'zc': return functieVan(p) === 'zeilcoach'
      case 'sc': return functieVan(p) === 'schipper'
      default: return true
    }
  })

  const kpi = (n: number, k: string, sub: string, doel: string, kleur?: string) => (
    <button className="card kpi kb" onClick={() => ga(doel)}>
      <div className="n" style={kleur && n ? { color: kleur } : undefined}>{n}</div>
      <div className="k">{k}</div>
      {sub && <div className="sub">{sub}</div>}
    </button>
  )

  return (
    <>
      {!hi && <StafTabs actief="kl" />}
      <h1 style={{ fontSize: 34 }}>{hi ? 'Kaderleden op jouw locatie' : 'Kaderleden'}</h1>
      <div className="muted" style={{ marginBottom: hi ? 16 : 0 }}>
        {hi ? 'Deze week op jouw locatie. Bij wie jij coach bent, voer je het eindgesprek.' : 'Traject van een kaderlid'}
      </div>
      {fout && <p className="melding">{fout}</p>}
      {!hi && deelnames && (
        <>
          <div className="kpis">
            {kpi(nMij, 'ik begeleid nu', nMij + ' kaderlid' + (nMij === 1 ? '' : 'en'), '/?filter=mij')}
            {kpi(nActief, 'nu actief', nActief + ' op kamp', '/?filter=week')}
            {kpi(zonderCoach.length, 'zonder coach', [...perActiviteit].slice(0, 2).map(([a, n]) => a + ': ' + n).join(' · '), '/planning', 'var(--w)')}
            {kpi(nWacht, 'wachten op bevestiging', 'eindgesprekken open', '/?filter=wacht', 'var(--w)')}
            {kpi(nGo, 'go-gesprek gevraagd', 'door kaderleden', '/?filter=go', 'var(--teald)')}
          </div>
          <div className="muted small" style={{ margin: '-6px 0 12px' }}>In traject: {alle.length} kaderleden</div>
          <div className="chips">
            {FILTERS.map(([a, b]) => (
              <button key={a} className={filter === a ? 'on' : ''} onClick={() => ga(a === 'alle' ? '/' : '/?filter=' + a)}>
                {b}
              </button>
            ))}
          </div>
        </>
      )}
      {deelnames === null && !fout && <p className="muted">Laden…</p>}
      <div className="rows">
        {rijen.map((d) => {
          const w = weekVan(d.profiel_id)
          const mij = ikBegeleid(d.profiel_id)
          const f = functieVan(d.profiel_id)
          const nw = wacht(d.profiel_id)
          const mp = d.mijlpalen.filter((m) => !m.ingetrokken_op)
          const e = modules.find((m) => m.afsluiting === 'stappen')
          const eKlaar = !!e && mp.some((m) => m.module_id === e.id)
          const b4 = d.b4_traject
          const b4Txt = b4 ? (!b4.start_go_op ? 'wacht op start-go' : b4.b4_stappen.length < 4 ? 'stap ' + (b4.b4_stappen.length + 1) + ' van 4' : 'klaar voor afronding') : ''
          return (
            <button className="row" key={d.id} onClick={() => ga('/traject/' + d.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{d.profielen?.naam ?? 'Onbekend'}</div>
                <div className="muted small">
                  {f ? KADERFUNCTIE[f] : 'Kaderlid'}
                  {mij && <> · <span style={{ color: 'var(--teald)', fontWeight: 600 }}>jij begeleidt</span></>}
                </div>
              </div>
              <div className="mods">
                {modules.map((m) => {
                  let r
                  if (m.afsluiting === 'stappen') {
                    const n = b4?.b4_stappen.length ?? 0
                    r = { d: n, b: b4?.start_go_op && n < 4 ? 1 : 0, n: 4 }
                  } else {
                    const st = d.clusterstand.filter((c) => m.clusters.some((x) => x.id === c.cluster_id))
                    r = { d: st.filter((c) => c.stand === 'beheerst').length, b: st.filter((c) => c.stand === 'mee_bezig').length, n: m.clusters.length }
                  }
                  return (
                    <div key={m.id}>
                      <div className="l">{m.code}</div>
                      <Balk {...r} />
                    </div>
                  )
                })}
              </div>
              <div className="small">
                {w ? (
                  <>
                    {w.activiteiten.naam} · {w.locaties.naam}
                    <div className={mij ? '' : 'muted'} style={mij ? { color: 'var(--teald)', fontWeight: 600 } : undefined}>
                      coach {w.coach?.naam ?? 'nog niet toegewezen'}
                    </div>
                  </>
                ) : (
                  <span className="muted">niet op kamp</span>
                )}
              </div>
              <div>
                {nw > 0 && <><span className="pill p-busy">{nw} ter bevestiging</span> </>}
                {goGevraagd(d).map((c) => <span key={c}><span className="pill p-go">go-gesprek {c} gevraagd</span> </span>)}
                {mp.map((m) => {
                  const mod = modules.find((x) => x.id === m.module_id)
                  return (
                    <span key={m.module_id}>
                      <span className={'pill ' + (m.soort === 'go' ? 'p-go' : 'p-done')}>
                        {m.soort === 'go' ? 'go ' + mod?.code : mod?.code + ' afgerond'}
                      </span>{' '}
                    </span>
                  )
                })}
                {b4 && !eKlaar && <span className="pill p-off">B4: {b4Txt}</span>}
              </div>
            </button>
          )
        })}
        {deelnames && !rijen.length && (
          <div className="card muted">
            {hi ? 'Er staan deze week geen kaderleden op jouw locatie, of de week is gesloten.' : 'Geen kaderleden in deze selectie.'}
          </div>
        )}
      </div>
    </>
  )
}
