import { useState } from 'react'
import { supabase } from './lib/supabase'
import { SOORT, bereik, dag, isOpen, isVoorbij, melding, type Activiteit } from './lib/data'
import { Venster, toast } from './onderdelen'

type Invoer = { id: string | null; naam: string; soort: string; start: string; eind: string; open_tot: string; seizoen: string; vast: boolean }

const plus = (d: string, n: number) => {
  if (!d) return ''
  const x = new Date(d + 'T12:00:00')
  x.setDate(x.getDate() + n)
  return x.toISOString().slice(0, 10)
}

// Weken, weekenden en de meiopleiding aanmaken en wijzigen (alleen opleiders).
// Weghalen kan hier niet: een activiteit met ingeroosterde mensen verwijdert alleen een beheerder.
export default function Activiteiten({ acts, seizoen, laden }: { acts: Activiteit[]; seizoen: number | null; laden: () => Promise<void> }) {
  const [invoer, setInvoer] = useState<Invoer | null>(null)
  const [bezig, setBezig] = useState(false)

  const nieuw = (): Invoer => ({ id: null, naam: '', soort: 'zomerweek', start: '', eind: '', open_tot: '', seizoen: String(seizoen ?? new Date().getFullYear()), vast: true })
  const wijzig = (a: Activiteit): Invoer => ({ id: a.id, naam: a.naam, soort: a.soort, start: a.start, eind: a.eind, open_tot: a.open_tot, seizoen: String(a.seizoen), vast: a.vast ?? true })

  async function opslaan() {
    if (!invoer) return
    const i = invoer
    if (!i.naam.trim() || !i.start || !i.eind || !i.open_tot) return toast('Vul naam, start, eind en open tot in')
    if (i.eind < i.start) return toast('Het einde ligt vóór de start')
    if (i.open_tot < i.eind) return toast('"Open tot" ligt vóór het einde')
    setBezig(true)
    const rij = { naam: i.naam.trim(), soort: i.soort, start: i.start, eind: i.eind, open_tot: i.open_tot, seizoen: Number(i.seizoen), vast: i.vast }
    const { error } = i.id ? await supabase!.from('activiteiten').update(rij).eq('id', i.id) : await supabase!.from('activiteiten').insert(rij)
    setBezig(false)
    if (error) return toast(error.code === '23505' ? 'Er is al een activiteit met deze naam in dit seizoen' : melding(error))
    toast(i.id ? 'Activiteit bijgewerkt' : 'Activiteit toegevoegd')
    setInvoer(null)
    laden()
  }

  const zet = (k: keyof Invoer, v: string | boolean) => setInvoer((x) => (x ? { ...x, [k]: v } : x))

  return (
    <>
      <div className="lock" style={{ margin: '0 0 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span>
          Alle activiteiten van dit seizoen: zomerweken, cursistenweken in het voor- en naseizoen, trainingsweekenden en de meiopleiding. Een week staat
          open tot en met de dag bij "open tot", meestal de maandag na het wisselweekend. De naam gebruik je ook in het rooster (CSV).
        </span>
        <button className="btn sm" onClick={() => setInvoer(nieuw())}>+ Activiteit</button>
      </div>
      <div className="rows">
        {acts.map((a) => (
          <div key={a.id} className="row" style={{ gridTemplateColumns: 'minmax(160px,1.2fr) minmax(140px,1fr) minmax(160px,1fr) auto' }}>
            <div>
              <b>{a.naam}</b>
              <div className="muted small">{SOORT[a.soort] ?? a.soort}</div>
            </div>
            <div className="small">
              {bereik(a)}
              <div className="muted">open t/m {dag(a.open_tot)}</div>
            </div>
            <div>
              {isOpen(a) ? <span className="pill p-go">nu open</span> : isVoorbij(a) ? <span className="pill p-off">voorbij</span> : <span className="pill p-off">later</span>}{' '}
              {a.vast === false && <span className="pill p-busy">nog niet vast</span>}
            </div>
            <div>
              <button className="btn sm ghost" onClick={() => setInvoer(wijzig(a))}>Wijzigen</button>
            </div>
          </div>
        ))}
        {!acts.length && <div className="card muted">Nog geen activiteiten in dit seizoen. Voeg de eerste toe.</div>}
      </div>
      {invoer && (
        <Venster titel={invoer.id ? 'Activiteit wijzigen' : 'Activiteit toevoegen'} ok="Opslaan" bezig={bezig} opOk={opslaan} sluit={() => setInvoer(null)}>
          <div className="fld">
            <span>Naam</span>
            <input value={invoer.naam} onChange={(e) => zet('naam', e.target.value)} placeholder="bijv. Week 1 of Paasweekend" />
          </div>
          <div className="fld">
            <span>Soort</span>
            <select value={invoer.soort} onChange={(e) => zet('soort', e.target.value)}>
              {Object.entries(SOORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
            <div className="fld">
              <span>Start</span>
              <input type="date" value={invoer.start} onChange={(e) => {
                const v = e.target.value
                setInvoer((x) => (x ? { ...x, start: v, seizoen: x.id ? x.seizoen : v.slice(0, 4) || x.seizoen } : x))
              }} />
            </div>
            <div className="fld">
              <span>Eind</span>
              <input type="date" value={invoer.eind} onChange={(e) => {
                const v = e.target.value
                setInvoer((x) => (x ? { ...x, eind: v, open_tot: x.open_tot && x.open_tot >= v ? x.open_tot : plus(v, 2) } : x))
              }} />
            </div>
            <div className="fld">
              <span>Open tot en met</span>
              <input type="date" value={invoer.open_tot} onChange={(e) => zet('open_tot', e.target.value)} />
            </div>
            <div className="fld">
              <span>Seizoen</span>
              <input type="number" value={invoer.seizoen} onChange={(e) => zet('seizoen', e.target.value)} />
            </div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input type="checkbox" checked={invoer.vast} onChange={(e) => zet('vast', e.target.checked)} style={{ width: 18, height: 18 }} />
            De datum staat vast
          </label>
        </Venster>
      )}
    </>
  )
}
