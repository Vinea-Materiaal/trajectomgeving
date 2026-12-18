import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { ACT_VELDEN, SOORT, bereik, melding, vandaag, type Activiteit } from './lib/data'
import { Venster, toast } from './onderdelen'

type Invoer = { id: string | null; naam: string; soort: string; start: string; eind: string; seizoen: string; vast: boolean }

// De activiteiten van het jaar (alleen opleiders): zomerweken, voor- en naseizoen, trainingsweekenden en de meiopleiding.
// Op basis van de datum krijgt alles wat iemand vastlegt automatisch het label van de activiteit.
// Weghalen kan hier niet: dat doet een beheerder.
export default function Activiteiten() {
  const [acts, setActs] = useState<Activiteit[] | null>(null)
  const [invoer, setInvoer] = useState<Invoer | null>(null)
  const [bezig, setBezig] = useState(false)

  const laden = useCallback(async () => {
    const { data, error } = await supabase!.from('activiteiten').select(ACT_VELDEN).order('start')
    if (error) return toast(melding(error))
    setActs((data ?? []) as Activiteit[])
  }, [])
  useEffect(() => {
    laden()
  }, [laden])

  const seizoen = acts?.filter((a) => a.eind >= vandaag())[0]?.seizoen ?? Number(vandaag().slice(0, 4))
  const nieuw = (): Invoer => ({ id: null, naam: '', soort: 'zomerweek', start: '', eind: '', seizoen: String(seizoen), vast: true })
  const wijzig = (a: Activiteit): Invoer => ({ id: a.id, naam: a.naam, soort: a.soort, start: a.start, eind: a.eind, seizoen: String(a.seizoen), vast: a.vast ?? true })

  async function opslaan() {
    if (!invoer) return
    const i = invoer
    if (!i.naam.trim() || !i.start || !i.eind) return toast('Vul naam, start en eind in')
    if (i.eind < i.start) return toast('Het einde ligt vóór de start')
    setBezig(true)
    const rij = { naam: i.naam.trim(), soort: i.soort, start: i.start, eind: i.eind, seizoen: Number(i.seizoen), vast: i.vast }
    const { error } = i.id ? await supabase!.from('activiteiten').update(rij).eq('id', i.id) : await supabase!.from('activiteiten').insert(rij)
    setBezig(false)
    if (error) return toast(error.code === '23505' ? 'Er is al een activiteit met deze naam in dit seizoen' : melding(error))
    toast(i.id ? 'Activiteit bijgewerkt' : 'Activiteit toegevoegd')
    setInvoer(null)
    laden()
  }

  const zet = (k: keyof Invoer, v: string | boolean) => setInvoer((x) => (x ? { ...x, [k]: v } : x))
  const nu = vandaag()

  return (
    <>
      <h2 style={{ fontSize: 22, margin: "0 0 6px" }}>Activiteiten</h2>
      <div className="lock" style={{ margin: '12px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span>
          Zet vóór het seizoen de activiteiten klaar. Alles wat iemand vastlegt (gesprek, opmerking, voortgang) krijgt op basis van de datum automatisch het
          label van de activiteit. Overlappen twee activiteiten, dan kiest de schrijver er een.
        </span>
        <button className="btn sm" onClick={() => setInvoer(nieuw())}>+ Activiteit</button>
      </div>
      {acts === null && <p className="muted">Laden…</p>}
      <div className="rows">
        {(acts ?? []).map((a) => (
          <div key={a.id} className="row" style={{ gridTemplateColumns: 'minmax(160px,1.2fr) minmax(140px,1fr) minmax(160px,1fr) auto' }}>
            <div>
              <b>{a.naam}</b>
              <div className="muted small">{SOORT[a.soort] ?? a.soort} · {a.seizoen}</div>
            </div>
            <div className="small">{bereik(a)}</div>
            <div>
              {nu >= a.start && nu <= a.eind ? <span className="pill p-go">nu bezig</span> : nu > a.eind ? <span className="pill p-off">voorbij</span> : <span className="pill p-off">later</span>}{' '}
              {a.vast === false && <span className="pill p-busy">nog niet vast</span>}
            </div>
            <div>
              <button className="btn sm ghost" onClick={() => setInvoer(wijzig(a))}>Wijzigen</button>
            </div>
          </div>
        ))}
        {acts && !acts.length && <div className="card muted">Nog geen activiteiten. Voeg de eerste toe.</div>}
      </div>
      {invoer && (
        <Venster titel={invoer.id ? 'Activiteit wijzigen' : 'Activiteit toevoegen'} ok="Opslaan" bezig={bezig} opOk={opslaan} sluit={() => setInvoer(null)}>
          <div className="fld">
            <span>Naam</span>
            <input value={invoer.naam} onChange={(e) => zet('naam', e.target.value)} placeholder="bijv. Zomerweek 3 of Paasweekend" />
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
                setInvoer((x) => (x ? { ...x, start: v, eind: x.eind && x.eind >= v ? x.eind : v, seizoen: x.id ? x.seizoen : v.slice(0, 4) || x.seizoen } : x))
              }} />
            </div>
            <div className="fld">
              <span>Eind</span>
              <input type="date" value={invoer.eind} onChange={(e) => zet('eind', e.target.value)} />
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
