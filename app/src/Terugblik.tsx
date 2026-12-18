import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { ACT_VELDEN, dag, melding, type Activiteit } from './lib/data'
import { ga } from './lib/route'

type Rij = {
  op: string
  datum: string
  auteur_id: string
  auteur: string | null
  persoon_id: string
  persoon: string | null
  traject: string
  deelname_id: string | null
  logboek_id: string | null
  activiteit: string | null
  categorie: 'registratie' | 'voortgang' | 'mijlpaal' | 'dagdeel'
  soort: string
  tekst: string
}
type Persoon = { id: string; naam: string }

const TRAJECT: Record<string, string> = { kader: 'kadertraject', trainer: 'trainerstraject', hi: 'HI-traject', cwo: 'CWO C' }
const SOORT: [string, string][] = [
  ['', 'Alles'], ['registratie', 'Gesprekken en opmerkingen'], ['voortgang', 'Clusterstand'], ['mijlpaal', 'Mijlpalen'], ['dagdeel', 'Dagdelen'],
]
// Telling bovenaan, in deze volgorde
const TELLING: [string, string][] = [
  ['go aangevraagd', 'go aangevraagd'], ['go gegeven', 'go gegeven'], ['geslaagd', 'geslaagd'], ['gezakt', 'gezakt'],
  ['afgerond', 'afgerond'], ['akkoord', 'akkoord'], ['dagdeel afgetekend', 'dagdelen afgetekend'],
]

// Alleen voor opleiders: achteraf terugkijken. Wie heeft iets vastgelegd, voor wie, wanneer, bij welke activiteit en wat er staat.
// Met de filters Activiteit en Mijlpalen zie je per week wat er is aangevraagd, gegeven en afgerond.
export default function Terugblik() {
  const [f, setF] = useState({ van: '', tot: '', auteur: '', persoon: '', traject: '', activiteit: '', soort: '' })
  const [rijen, setRijen] = useState<Rij[] | null>(null)
  const [fout, setFout] = useState('')
  const [staf, setStaf] = useState<Persoon[]>([])
  const [mensen, setMensen] = useState<Persoon[]>([])
  const [acts, setActs] = useState<Activiteit[]>([])

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [r, d, a] = await Promise.all([
        db.from('rollen').select('profiel_id, profielen(naam)').in('rol', ['hi', 'trainer', 'opleider', 'oio']),
        db.from('profielen').select('id, naam').order('naam'),
        db.from('activiteiten').select(ACT_VELDEN).order('start'),
      ])
      const s = ((r.data ?? []) as unknown as { profiel_id: string; profielen: { naam: string } | null }[]).map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' }))
      setStaf([...new Map(s.map((x) => [x.id, x])).values()].sort((x, y) => x.naam.localeCompare(y.naam)))
      setMensen((d.data ?? []) as Persoon[])
      setActs((a.data ?? []) as Activiteit[])
    })()
  }, [])

  useEffect(() => {
    let weg = false
    supabase
      ?.rpc('begeleidingsoverzicht', {
        p_van: f.van || null, p_tot: f.tot || null, p_auteur: f.auteur || null,
        p_persoon: f.persoon || null, p_traject: f.traject || null, p_activiteit: f.activiteit || null, p_soort: f.soort || null,
      })
      .then(({ data, error }) => {
        if (weg) return
        if (error) return setFout(melding(error))
        setFout('')
        setRijen((data ?? []) as Rij[])
      })
    return () => {
      weg = true
    }
  }, [f.van, f.tot, f.auteur, f.persoon, f.traject, f.activiteit, f.soort])

  const zet = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const perAuteur = new Map<string, { naam: string; n: number; voor: Set<string> }>()
  const telling = new Map<string, number>()
  for (const r of rijen ?? []) telling.set(r.soort, (telling.get(r.soort) ?? 0) + 1)
  const act = acts.find((a) => a.id === f.activiteit)
  for (const r of rijen ?? []) {
    if (r.auteur_id === r.persoon_id) continue // een go-aanvraag doet het kaderlid zelf
    const x = perAuteur.get(r.auteur_id) ?? { naam: r.auteur ?? 'Onbekend', n: 0, voor: new Set<string>() }
    x.n++
    x.voor.add(r.persoon_id)
    perAuteur.set(r.auteur_id, x)
  }

  return (
    <>
      <h1 style={{ fontSize: 34 }}>Terugblik</h1>
      <div className="muted">Alles wat begeleiders hebben vastgelegd, plus de go-aanvragen, in één lijst. Kies een activiteit en "Mijlpalen" voor het beeld van een week. Alleen zichtbaar voor opleiders.</div>
      <div className="chips" style={{ marginTop: 14 }}>
        {SOORT.map(([k, v]) => (
          <button key={k} className={f.soort === k ? 'on' : ''} onClick={() => zet('soort', k)}>{v}</button>
        ))}
      </div>
      <div className="inl" style={{ flexWrap: 'wrap', gap: 8, margin: '0 0 14px' }}>
        <select value={f.auteur} onChange={(e) => zet('auteur', e.target.value)} aria-label="Wie" style={{ flex: '1 1 180px' }}>
          <option value="">Alle begeleiders</option>
          {staf.map((s) => <option key={s.id} value={s.id}>{s.naam}</option>)}
        </select>
        <select value={f.persoon} onChange={(e) => zet('persoon', e.target.value)} aria-label="Voor wie" style={{ flex: '1 1 180px' }}>
          <option value="">Voor iedereen</option>
          {mensen.map((s) => <option key={s.id} value={s.id}>{s.naam}</option>)}
        </select>
        <select value={f.traject} onChange={(e) => zet('traject', e.target.value)} aria-label="Traject" style={{ flex: '1 1 160px' }}>
          <option value="">Alle trajecten</option>
          {Object.entries(TRAJECT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={f.activiteit} onChange={(e) => zet('activiteit', e.target.value)} aria-label="Activiteit" style={{ flex: '1 1 180px' }}>
          <option value="">Alle activiteiten</option>
          {acts.map((a) => <option key={a.id} value={a.id}>{a.naam}</option>)}
        </select>
        <input type="date" value={f.van} onChange={(e) => zet('van', e.target.value)} aria-label="Vanaf" style={{ flex: '0 1 160px' }} />
        <input type="date" value={f.tot} onChange={(e) => zet('tot', e.target.value)} aria-label="Tot en met" style={{ flex: '0 1 160px' }} />
      </div>
      {fout && <p className="melding">{fout}</p>}
      {rijen === null && !fout && <p className="muted">Laden…</p>}
      {rijen && rijen.length > 0 && TELLING.some(([k]) => telling.get(k)) && (
        <div className="lock" style={{ margin: '0 0 12px' }}>
          <b>{act ? act.naam : 'Deze selectie'}:</b>{' '}
          {TELLING.filter(([k]) => telling.get(k)).map(([k, v]) => telling.get(k) + ' ' + v).join(' · ')}
        </div>
      )}
      {perAuteur.size > 0 && (
        <div className="chips">
          {[...perAuteur.entries()].sort((a, b) => b[1].n - a[1].n).map(([id, x]) => (
            <button key={id} className={f.auteur === id ? 'on' : ''} onClick={() => zet('auteur', f.auteur === id ? '' : id)}>
              {x.naam}: {x.n}× bij {x.voor.size} {x.voor.size === 1 ? 'persoon' : 'personen'}
            </button>
          ))}
        </div>
      )}
      {rijen && (
        <div style={{ overflowX: 'auto' }}>
          <table className="lb">
            <thead>
              <tr><th>Datum</th><th>Activiteit</th><th>Wie</th><th>Voor wie</th><th>Wat</th></tr>
            </thead>
            <tbody>
              {rijen.map((r, i) => (
                <tr key={i}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dag(r.datum)}</td>
                  <td className="small">{r.activiteit ?? '–'}</td>
                  <td>{r.auteur_id === r.persoon_id ? <span className="muted">zelf</span> : r.auteur ?? 'Onbekend'}</td>
                  <td>
                    {r.deelname_id || r.logboek_id
                      ? <button className="link" style={{ padding: 0 }} onClick={() => ga(r.logboek_id ? '/cwo5/' + r.logboek_id : (r.traject === 'hi' ? '/hi/' : '/traject/') + r.deelname_id)}>{r.persoon}</button>
                      : r.persoon}
                    <div className="muted small">{TRAJECT[r.traject] ?? r.traject}</div>
                  </td>
                  <td>
                    <span className={'small ' + (r.soort === 'gezakt' ? '' : 'muted')} style={r.soort === 'gezakt' ? { color: 'var(--w)', fontWeight: 600 } : undefined}>{r.soort}</span>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{r.tekst}</div>
                  </td>
                </tr>
              ))}
              {!rijen.length && <tr><td colSpan={5} className="muted">Niets gevonden met deze filters.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {rijen && rijen.length === 500 && <p className="muted small">Je ziet de nieuwste 500. Gebruik de filters om verder terug te kijken.</p>}
    </>
  )
}
