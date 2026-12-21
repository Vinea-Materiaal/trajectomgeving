import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { ACT_VELDEN, dag, melding, vandaag, type Activiteit } from './lib/data'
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
      const [r, d, a, dn, lb] = await Promise.all([
        db.from('rollen').select('profiel_id, profielen(naam)').in('rol', ['hi', 'trainer', 'opleider', 'oio']),
        db.from('profielen').select('id, naam').order('naam'),
        db.from('activiteiten').select(ACT_VELDEN).order('start'),
        db.from('deelnames').select('profiel_id'),
        db.from('cwo5_logboeken').select('profiel_id'),
      ])
      // Onder "Voor wie" alleen mensen met een traject of CWO C-logboek
      const metTraject = new Set([...((dn.data ?? []) as { profiel_id: string }[]), ...((lb.data ?? []) as { profiel_id: string }[])].map((x) => x.profiel_id))
      const s = ((r.data ?? []) as unknown as { profiel_id: string; profielen: { naam: string } | null }[]).map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' }))
      setStaf([...new Map(s.map((x) => [x.id, x])).values()].sort((x, y) => x.naam.localeCompare(y.naam)))
      setMensen(((d.data ?? []) as Persoon[]).filter((x) => metTraject.has(x.id)))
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

  // Exporteren als CSV (opent in Excel; puntkomma als scheidingsteken, zoals Excel in het Nederlands verwacht)
  function exporteer() {
    if (!rijen?.length) return
    const cel = (v: string | null | undefined) => '"' + (v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"'
    const kop = ['Datum', 'Activiteit', 'Wie', 'Voor wie', 'Traject', 'Soort', 'Wat']
    const regels = rijen.map((r) => [r.datum, r.activiteit, r.auteur_id === r.persoon_id ? 'zelf' : r.auteur, r.persoon, TRAJECT[r.traject] ?? r.traject, r.soort, r.tekst].map(cel).join(';'))
    const blob = new Blob(['\ufeff' + [kop.map(cel).join(';'), ...regels].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'Terugblik ' + vandaag() + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 34 }}>Terugblik</h1>
          <div className="muted">Alles wat begeleiders hebben vastgelegd. Alleen voor opleiders.</div>
        </div>
        <button className="btn sm ghost" onClick={exporteer} disabled={!rijen?.length}>Exporteren (Excel)</button>
      </div>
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
