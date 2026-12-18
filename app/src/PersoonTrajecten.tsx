import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { ga, type Groep, type MijnTraject } from './lib/route'

const NAAM: Record<MijnTraject, string> = { kader: 'Kadertraject', trainer: 'Trainerstraject', cwo: 'CWO C', hi: 'HI-traject' }

// Bij een ander: knoppen naar de andere trajecten van deze persoon die jij mag zien
export function PersoonTrajecten({ profiel, actief }: { profiel: string; actief: MijnTraject }) {
  const [lijst, setLijst] = useState<{ t: MijnTraject; pad: string }[]>([])
  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [d, l] = await Promise.all([
        db.from('deelnames').select('id, traject_id').eq('profiel_id', profiel),
        db.from('cwo5_logboeken').select('id').eq('profiel_id', profiel).maybeSingle(),
      ])
      const uit: { t: MijnTraject; pad: string }[] = []
      const ds = (d.data ?? []) as { id: string; traject_id: 'kader' | 'trainer' | 'hi' }[]
      for (const t of ['kader', 'trainer', 'cwo', 'hi'] as MijnTraject[]) {
        if (t === 'cwo') { if (l.data) uit.push({ t, pad: '/cwo5/' + (l.data as { id: string }).id }); continue }
        const x = ds.find((y) => y.traject_id === t)
        if (x) uit.push({ t, pad: (t === 'hi' ? '/hi/' : '/traject/') + x.id })
      }
      setLijst(uit)
    })()
  }, [profiel])
  if (lijst.length < 2) return null
  return (
    <div className="trajkeuze klein" role="tablist" aria-label="Trajecten van deze persoon">
      {lijst.map((x) => (
        <button key={x.t} role="tab" aria-selected={x.t === actief} className={x.t === actief ? 'on' : ''} onClick={() => ga(x.pad)}>
          {NAAM[x.t]}
        </button>
      ))}
    </div>
  )
}

export function TerugNaarDeelnemers({ groep }: { groep: Groep }) {
  return <button className="link" onClick={() => ga('/deelnemers?groep=' + groep)}>‹ Deelnemers</button>
}
