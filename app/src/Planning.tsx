import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'
import { KADERFUNCTIE, bereik, datum, isOpen, isVoorbij, kortNaam, melding, opsomming, type Activiteit, type Kaderfunctie, type Module } from './lib/data'
import { ga } from './lib/route'
import { StafTabs } from './Overzicht'
import RoosterInladen from './Rooster'
import { toast } from './onderdelen'

type Regel = {
  id: string
  activiteit_id: string
  locatie_id: string
  persoon_id: string
  functie: string
  kaderfunctie: Kaderfunctie | null
  coach_id: string | null
  persoon: { naam: string } | null
  locaties: { naam: string }
}
type Persoon = { id: string; naam: string; rol: string }

// Coachplanning voor het hele jaar, zoals in demo v0.9:
// zomer (week 1–8), voor- en naseizoen, en de bevoegdheden van HI's per seizoen.
export default function Planning({ tab, modules }: { tab: string; modules: Module[] }) {
  const [seizoen, setSeizoen] = useState<number | null>(null)
  const [seizoenen, setSeizoenen] = useState<number[]>([])
  const [acts, setActs] = useState<Activiteit[]>([])
  const [regels, setRegels] = useState<Regel[]>([])
  const [coaches, setCoaches] = useState<Persoon[]>([])
  const [bev, setBev] = useState<{ profiel_id: string; module_id: string }[]>([])
  const [fout, setFout] = useState('')
  const [inladen, setInladen] = useState(false)

  const laden = useCallback(async () => {
    const db = supabase!
    const a = await db.from('activiteiten').select('id, naam, soort, start, eind, open_tot, seizoen').order('start')
    if (a.error) return setFout(a.error.message)
    const alle = (a.data ?? []) as Activiteit[]
    const jaren = [...new Set(alle.map((x) => x.seizoen))].sort()
    setSeizoenen(jaren)
    const nu = new Date().getFullYear()
    const sz = seizoen ?? (jaren.find((j) => j >= nu) ?? jaren[jaren.length - 1] ?? nu)
    if (seizoen === null) setSeizoen(sz)
    const deze = alle.filter((x) => x.seizoen === sz)
    setActs(deze)
    const ids = deze.map((x) => x.id)
    const [r, c, b] = await Promise.all([
      ids.length
        ? db.from('inzet').select('id, activiteit_id, locatie_id, persoon_id, functie, kaderfunctie, coach_id, persoon:profielen!inzet_persoon_id_fkey(naam), locaties(naam)').in('activiteit_id', ids)
        : Promise.resolve({ data: [], error: null }),
      db.from('rollen').select('profiel_id, rol, profielen(naam)').in('rol', ['opleider', 'oio', 'hi']),
      db.from('hi_bevoegdheden').select('profiel_id, module_id').eq('seizoen', sz),
    ])
    const err = r.error || c.error || b.error
    if (err) return setFout(err.message)
    setFout('')
    setRegels((r.data ?? []) as unknown as Regel[])
    setCoaches(
      ((c.data ?? []) as unknown as { profiel_id: string; rol: string; profielen: { naam: string } | null }[])
        .map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend', rol: x.rol }))
        .sort((x, y) => x.naam.localeCompare(y.naam)),
    )
    setBev((b.data ?? []) as { profiel_id: string; module_id: string }[])
  }, [seizoen])

  useEffect(() => {
    laden()
  }, [laden])

  const opleiders = coaches.filter((c) => c.rol === 'opleider' || c.rol === 'oio')
  const his = [...new Map(coaches.filter((c) => c.rol === 'hi').map((c) => [c.id, c])).values()]
  const rolVan = (id: string) => {
    const r = coaches.filter((c) => c.id === id).map((c) => c.rol)
    return r.includes('opleider') ? 'opleider' : r.includes('oio') ? 'OiO' : r.includes('hi') ? 'HI' : ''
  }
  const naamVan = (id: string) => coaches.find((c) => c.id === id)?.naam ?? regels.find((r) => r.persoon_id === id)?.persoon?.naam ?? 'Onbekend'
  const extraVan = (hiId: string) => modules.filter((m) => m.afsluiting === 'go' && bev.some((b) => b.profiel_id === hiId && b.module_id === m.id)).map((m) => m.code)
  const hiTekst = (id: string) => {
    const x = extraVan(id)
    return 'HI · begeleidt ' + opsomming(['A', 'B', ...x.map((c) => c + (c === 'C' ? ' (start gespreksvoering)' : c === 'D' ? ' (kampmanagement)' : ''))]) + (x.length ? ' · afronding van ' + x.join(' en ') + ' door een opleider' : '')
  }

  async function kiesCoach(r: Regel, coach: string, act: Activiteit) {
    const { error } = await supabase!.from('inzet').update({ coach_id: coach || null }).eq('id', r.id)
    if (error) return toast(melding(error))
    const naam = coaches.find((c) => c.id === coach)?.naam
    toast('Coach voor ' + (r.persoon?.naam ?? 'kaderlid') + ' (' + act.naam + '): ' + (naam ? naam + ' · ' + rolVan(coach) : 'geen coach'))
    laden()
  }

  const keuzes = (r: Regel) => {
    const hiHier = regels.filter((x) => x.functie === 'hi' && x.activiteit_id === r.activiteit_id && x.locatie_id === r.locatie_id)
    const lijst: [string, string][] = [
      ...hiHier.map((h) => [h.persoon_id, (h.persoon?.naam ?? 'HI') + ' (HI)'] as [string, string]),
      ...opleiders.filter((o) => !hiHier.some((h) => h.persoon_id === o.id)).map((o) => [o.id, kortNaam(o.naam) + (o.rol === 'oio' ? ' (OiO)' : ' (opl.)')] as [string, string]),
    ]
    // Een eerder gekozen coach die niet (meer) in de lijst staat, toch tonen
    if (r.coach_id && !lijst.some(([id]) => id === r.coach_id)) lijst.push([r.coach_id, (coaches.find((c) => c.id === r.coach_id)?.naam ?? 'onbekend') + ' (eerder gekozen)'])
    return lijst.filter(([id]) => id !== r.persoon_id)
  }

  const tabs = (
    <div className="chips" style={{ margin: '0 0 14px' }}>
      {[['zomer', 'Zomer · week 1–8'], ['overig', 'Voor- en naseizoen'], ['bev', "Bevoegdheden HI's " + (seizoen ?? '')]].map(([a, b]) => (
        <button key={a} className={tab === a ? 'on' : ''} onClick={() => ga('/planning/' + a)}>
          {b}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <StafTabs actief="plan" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 34 }}>Coachplanning {seizoen ?? ''}</h1>
          <div className="muted">Eén coach per kaderlid per activiteit, vooraf vastgesteld door de opleiders.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {seizoenen.length > 1 && (
            <select value={seizoen ?? ''} onChange={(e) => setSeizoen(Number(e.target.value))} aria-label="Seizoen" style={{ width: 'auto' }}>
              {seizoenen.map((j) => <option key={j} value={j}>{j}</option>)}
            </select>
          )}
          <button className="btn ghost" onClick={() => setInladen(true)}>Rooster inladen (CSV)</button>
        </div>
      </div>
      {fout && <p className="melding">{fout}</p>}
      <div style={{ marginTop: 14 }}>
        {tabs}
        {tab === 'bev' ? (
          <Bevoegdheden his={his} modules={modules} seizoen={seizoen} bev={bev} hiTekst={hiTekst} laden={laden} />
        ) : tab === 'overig' ? (
          <Overig acts={acts.filter((a) => a.soort === 'voorseizoen' || a.soort === 'naseizoen')} regels={regels} keuzes={keuzes} kiesCoach={kiesCoach} rolVan={rolVan} hiTekst={hiTekst} />
        ) : (
          <Zomer acts={acts.filter((a) => a.soort === 'zomerweek')} regels={regels} keuzes={keuzes} kiesCoach={kiesCoach} rolVan={rolVan} naamVan={naamVan} />
        )}
      </div>
      {inladen && seizoen !== null && <RoosterInladen seizoen={seizoen} acts={acts} sluit={() => setInladen(false)} klaar={laden} />}
    </>
  )
}

type Gedeeld = {
  regels: Regel[]
  keuzes: (r: Regel) => [string, string][]
  kiesCoach: (r: Regel, coach: string, a: Activiteit) => void
  rolVan: (id: string) => string
}

function Zomer({ acts, regels, keuzes, kiesCoach, rolVan, naamVan }: Gedeeld & { acts: Activiteit[]; naamVan: (id: string) => string }) {
  const kader = regels.filter((r) => r.functie === 'kader' && acts.some((a) => a.id === r.activiteit_id))
  const mensen = useMemo(() => {
    const m = new Map<string, { naam: string; functie: Kaderfunctie | null }>()
    for (const r of kader) if (!m.has(r.persoon_id) || r.kaderfunctie) m.set(r.persoon_id, { naam: r.persoon?.naam ?? 'Onbekend', functie: r.kaderfunctie ?? m.get(r.persoon_id)?.functie ?? null })
    return [...m].sort((a, b) => a[1].naam.localeCompare(b[1].naam))
  }, [kader])
  const missend = kader.filter((r) => !r.coach_id && !isVoorbij(acts.find((a) => a.id === r.activiteit_id)!)).length
  const kort = (n: string) => n.replace(/^Week\s*/i, 'W')

  const last = new Map<string, Map<string, number>>()
  for (const r of kader)
    if (r.coach_id) {
      const x = last.get(r.coach_id) ?? new Map()
      x.set(r.activiteit_id, (x.get(r.activiteit_id) ?? 0) + 1)
      last.set(r.coach_id, x)
    }

  if (!acts.length) return <div className="card muted">Nog geen zomerweken voor dit seizoen. Ze komen erin via de database (activiteiten).</div>
  return (
    <>
      <div className="lock" style={{ margin: '0 0 12px' }}>
        Wie op kamp is, volgt uit het zomerrooster. De opleiders kiezen per vakje alleen de coach. Een HI kan alleen coach zijn op de eigen locatie en
        begeleidt de organisatiefase (A/B), plus de extra bevoegdheden van dit seizoen.{' '}
        {missend > 0 && <b style={{ color: 'var(--w)' }}>{missend}× nog geen coach.</b>}
      </div>
      <div className="scroll">
        <table className="mx">
          <tbody>
            <tr>
              <th>Kaderlid</th>
              {acts.map((a) => (
                <th key={a.id} className={isOpen(a) ? 'now' : ''}>
                  {kort(a.naam)}
                  <span>{datum(a.start)}</span>
                </th>
              ))}
            </tr>
            {mensen.map(([id, p]) => (
              <tr key={id}>
                <td className="nm">
                  <b>{p.naam}</b>
                  <div className="muted small">{p.functie ? KADERFUNCTIE[p.functie] : 'Kaderlid'}</div>
                </td>
                {acts.map((a) => {
                  const r = kader.find((x) => x.persoon_id === id && x.activiteit_id === a.id)
                  if (!r) return <td key={a.id} className={isOpen(a) ? 'now' : ''}><span className="muted">–</span></td>
                  return (
                    <td key={a.id} className={(isOpen(a) ? 'now ' : '') + (r.coach_id ? '' : 'miss')}>
                      <select value={r.coach_id ?? ''} disabled={isVoorbij(a)} onChange={(e) => kiesCoach(r, e.target.value, a)} aria-label={'Coach ' + p.naam + ' ' + a.naam}>
                        <option value="">– geen coach –</option>
                        {keuzes(r).map(([cid, l]) => <option key={cid} value={cid}>{l}</option>)}
                      </select>
                      <div className="loc">
                        {r.locaties.naam}
                        {r.kaderfunctie ? ' · ' + (r.kaderfunctie === 'zeilcoach' ? 'ZC' : 'SC') : ''}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
            {!mensen.length && (
              <tr>
                <td className="muted" colSpan={acts.length + 1}>Nog geen kader in het rooster. Laad het rooster in via "Rooster inladen (CSV)".</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <h3 style={{ margin: '22px 0 8px', fontSize: 17 }}>Belasting per coach</h3>
      <div className="scroll">
        <table className="mx ld">
          <tbody>
            <tr>
              <th>Coach</th>
              {acts.map((a) => <th key={a.id} className={isOpen(a) ? 'now' : ''}>{kort(a.naam)}</th>)}
            </tr>
            {[...last].map(([c, per]) => (
              <tr key={c}>
                <td className="nm">
                  {naamVan(c)} <span className="muted small">· {rolVan(c)}</span>
                </td>
                {acts.map((a) => {
                  const n = per.get(a.id) ?? 0
                  return <td key={a.id} className={(n >= 3 ? 'hot ' : '') + (isOpen(a) ? 'now' : '')}>{n || ''}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Oranje: drie of meer kaderleden in één week bij dezelfde coach.</p>
    </>
  )
}

function Overig({ acts, regels, keuzes, kiesCoach, rolVan, hiTekst }: Gedeeld & { acts: Activiteit[]; hiTekst: (id: string) => string }) {
  const [gekozen, setGekozen] = useState<string>('')
  const cur = acts.find((a) => a.id === gekozen) ?? acts.find((a) => !isVoorbij(a)) ?? acts[0]
  if (!cur) return <div className="card muted">Nog geen cursistenweken in het voor- of naseizoen voor dit seizoen.</div>
  const rows = regels.filter((r) => r.functie === 'kader' && r.activiteit_id === cur.id)
  const hiVan = (r: Regel) => regels.find((x) => x.functie === 'hi' && x.activiteit_id === r.activiteit_id && x.locatie_id === r.locatie_id)
  return (
    <>
      <div className="fld" style={{ maxWidth: 520 }}>
        <span>Activiteit</span>
        <select value={cur.id} onChange={(e) => setGekozen(e.target.value)}>
          <optgroup label="Kader · cursistenweken voor- en naseizoen">
            {acts.map((a) => <option key={a.id} value={a.id}>{a.naam} · cursistenweek</option>)}
          </optgroup>
        </select>
      </div>
      <div className="muted small" style={{ margin: '-4px 0 10px' }}>
        {bereik(cur)} · {cur.soort === 'voorseizoen' ? 'voorseizoen' : 'naseizoen'} · kader dat draait volgens het rooster
      </div>
      <div className="rows">
        {rows.map((r) => {
          const h = hiVan(r)
          return (
            <div key={r.id} className="row" style={{ gridTemplateColumns: 'minmax(150px,1fr) minmax(140px,.8fr) minmax(200px,1.2fr) minmax(150px,1fr)' }}>
              <div>
                <b>{r.persoon?.naam ?? 'Onbekend'}</b>
                <div className="muted small">{r.kaderfunctie ? KADERFUNCTIE[r.kaderfunctie] : 'Kaderlid'}</div>
              </div>
              <div className="small">
                {r.locaties.naam}
                <div className="muted">{h ? 'HI ' + (h.persoon?.naam ?? '') : 'geen HI ingeroosterd'}</div>
              </div>
              <div>
                <select value={r.coach_id ?? ''} disabled={isVoorbij(cur)} onChange={(e) => kiesCoach(r, e.target.value, cur)}>
                  <option value="">– geen coach –</option>
                  {keuzes(r).map(([cid, l]) => <option key={cid} value={cid}>{l}</option>)}
                </select>
              </div>
              <div className="small">
                {!r.coach_id ? (
                  <span className="pill p-busy">coach nodig</span>
                ) : rolVan(r.coach_id) === 'HI' ? (
                  <span className="muted">{hiTekst(r.coach_id).replace(/^HI · /, '')}</span>
                ) : (
                  <span className="muted">A tot en met D</span>
                )}
              </div>
            </div>
          )
        })}
        {!rows.length && <div className="card muted">Geen kader ingeroosterd.</div>}
      </div>
      <p className="muted small">Trainingsweekenden en de meiopleiding (trainers) komen erbij in fase 2.</p>
    </>
  )
}

function Bevoegdheden(p: {
  his: Persoon[]; modules: Module[]; seizoen: number | null; bev: { profiel_id: string; module_id: string }[]
  hiTekst: (id: string) => string; laden: () => Promise<void>
}) {
  const extra = p.modules.filter((m) => m.afsluiting === 'go')
  const label: Record<string, string> = { C: 'C · start gespreksvoering', D: 'D · kampmanagement' }
  async function wissel(hi: Persoon, m: Module) {
    if (p.seizoen === null) return
    const heeft = p.bev.some((b) => b.profiel_id === hi.id && b.module_id === m.id)
    const { error } = heeft
      ? await supabase!.from('hi_bevoegdheden').delete().eq('profiel_id', hi.id).eq('module_id', m.id).eq('seizoen', p.seizoen)
      : await supabase!.from('hi_bevoegdheden').insert({ profiel_id: hi.id, module_id: m.id, seizoen: p.seizoen })
    if (error) return toast(melding(error))
    toast(hi.naam + ': ' + (heeft ? m.code + ' weggehaald' : m.code + ' toegevoegd'))
    p.laden()
  }
  return (
    <>
      <div className="lock" style={{ margin: '0 0 12px' }}>
        Standaard begeleidt een HI als coach de organisatiefase (A en B). De opleiders kunnen een HI per seizoen extra toevertrouwen, bijvoorbeeld de start
        van gespreksvoering. <b>De afronding van C en D en de go blijven altijd bij de opleiders.</b> Beoordelaar 4 (E) begeleiden HI's niet. Wat een HI
        mag, staat bij elke week bij het kaderlid.
      </div>
      <div className="rows">
        {p.his.map((h) => (
          <div key={h.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <b>{h.naam}</b>
              <div className="muted small">{p.hiTekst(h.id)}</div>
            </div>
            <div className="chips" style={{ margin: 0 }}>
              <button className="on" disabled>A</button>
              <button className="on" disabled>B</button>
              {extra.map((m) => (
                <button key={m.id} className={p.bev.some((b) => b.profiel_id === h.id && b.module_id === m.id) ? 'on' : ''} onClick={() => wissel(h, m)}>
                  {label[m.code] ?? m.code}
                </button>
              ))}
            </div>
          </div>
        ))}
        {!p.his.length && <div className="card muted">Nog geen HI's met een account.</div>}
      </div>
    </>
  )
}
