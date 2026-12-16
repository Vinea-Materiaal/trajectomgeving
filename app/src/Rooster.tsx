import { useState } from 'react'
import { supabase } from './lib/supabase'
import { melding, type Activiteit } from './lib/data'
import { Venster, toast } from './onderdelen'

type Rij = { email: string; activiteit: string; locatie: string; functie: string }
type Uitkomst = { nieuw: number; bijgewerkt: number; niet_ingeladen: { regel: number; email?: string; reden: string }[] }

// Kolomnamen die we herkennen (hoofdletters en streepjes maken niet uit)
const KOLOM: Record<string, keyof Rij> = {
  email: 'email', 'e-mail': 'email', emailadres: 'email', 'e-mailadres': 'email', mail: 'email',
  activiteit: 'activiteit', week: 'activiteit',
  locatie: 'locatie', kamp: 'locatie',
  functie: 'functie', rol: 'functie',
}

// Eenvoudige CSV-lezer: komma of puntkomma, aanhalingstekens toegestaan.
export function leesCsv(tekst: string): { rijen: Rij[]; fout: string } {
  const regels = tekst.replace(/\r/g, '').split('\n').filter((r) => r.trim())
  if (!regels.length) return { rijen: [], fout: 'Het bestand is leeg.' }
  const sep = (regels[0].match(/;/g)?.length ?? 0) > (regels[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const splits = (r: string) => {
    const uit: string[] = []
    let veld = '', q = false
    for (let i = 0; i < r.length; i++) {
      const c = r[i]
      if (c === '"') {
        if (q && r[i + 1] === '"') { veld += '"'; i++ } else q = !q
      } else if (c === sep && !q) { uit.push(veld); veld = '' } else veld += c
    }
    uit.push(veld)
    return uit.map((v) => v.trim())
  }
  const kop = splits(regels[0]).map((k) => KOLOM[k.toLowerCase().replace(/\s+/g, '')])
  if (!kop.includes('email') || !kop.includes('activiteit') || !kop.includes('locatie'))
    return { rijen: [], fout: 'De eerste regel moet de kolommen e-mail, activiteit, locatie en functie bevatten.' }
  const rijen = regels.slice(1).map((r) => {
    const v = splits(r)
    const rij: Rij = { email: '', activiteit: '', locatie: '', functie: '' }
    kop.forEach((k, i) => { if (k) rij[k] = v[i] ?? '' })
    return rij
  })
  return { rijen, fout: '' }
}

// Rooster inladen als CSV (keuze A). De database zoekt mensen op e-mailadres en meldt
// regels terug die niet passen. Een al gekozen coach blijft staan.
export default function RoosterInladen(p: { seizoen: number; acts: Activiteit[]; sluit: () => void; klaar: () => Promise<void> }) {
  const [tekst, setTekst] = useState('')
  const [uitkomst, setUitkomst] = useState<Uitkomst | null>(null)
  const [bezig, setBezig] = useState(false)
  const { rijen, fout } = tekst.trim() ? leesCsv(tekst) : { rijen: [], fout: '' }

  async function bestand(f: File | undefined) {
    if (!f) return
    setTekst(await f.text())
    setUitkomst(null)
  }
  async function inladen() {
    if (uitkomst) return p.sluit()
    setBezig(true)
    const { data, error } = await supabase!.rpc('importeer_rooster', { p_seizoen: p.seizoen, p_rijen: rijen })
    setBezig(false)
    if (error) return toast(melding(error))
    setUitkomst(data as Uitkomst)
    p.klaar()
  }

  return (
    <Venster titel={'Rooster inladen · seizoen ' + p.seizoen} ok={uitkomst ? 'Sluiten' : 'Inladen'} bezig={bezig} okUit={!uitkomst && (!rijen.length || !!fout)} opOk={inladen} sluit={p.sluit}>
      {uitkomst ? (
        <>
          <p style={{ marginTop: 0 }}>
            <b>{uitkomst.nieuw}</b> nieuw, <b>{uitkomst.bijgewerkt}</b> bijgewerkt, <b>{uitkomst.niet_ingeladen.length}</b> niet ingeladen.
          </p>
          {uitkomst.niet_ingeladen.length > 0 && (
            <table className="lb">
              <tbody>
                <tr><th>Regel</th><th>E-mail</th><th>Reden</th></tr>
                {uitkomst.niet_ingeladen.map((x) => (
                  <tr key={x.regel}><td>{x.regel + 1}</td><td>{x.email ?? ''}</td><td>{x.reden}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted small">Kies nu per vakje de coach. Mensen die nog geen account hebben, nodigt de beheerder eerst uit.</p>
        </>
      ) : (
        <>
          <p className="muted small" style={{ marginTop: 0 }}>
            Een CSV met de kolommen <b>e-mail, activiteit, locatie, functie</b>. Functie is <i>zeilcoach</i> (zc), <i>schipper</i> (sc), <i>kader</i> of{' '}
            <i>HI</i>. De activiteit moet precies zo heten als in de planning
            {p.acts.length ? <> (bijv. {p.acts.slice(0, 3).map((a) => '"' + a.naam + '"').join(', ')})</> : null}.
          </p>
          <div className="fld">
            <span>Bestand</span>
            <input type="file" accept=".csv,text/csv" onChange={(e) => bestand(e.target.files?.[0])} />
          </div>
          <div className="fld">
            <span>Of plak de inhoud</span>
            <textarea rows={6} value={tekst} onChange={(e) => { setTekst(e.target.value); setUitkomst(null) }} placeholder={'e-mail;activiteit;locatie;functie\nnaam@voorbeeld.nl;Week 1;De Viking;zeilcoach'} />
          </div>
          {fout ? <p className="fout small">{fout}</p> : rijen.length > 0 && <p className="small">{rijen.length} regels gevonden.</p>}
        </>
      )}
    </Venster>
  )
}
