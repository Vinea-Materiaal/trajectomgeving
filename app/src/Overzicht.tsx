import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { ROLNAAM, type Ik, type Module, type Stand } from './lib/data'
import Traject from './Traject'

type Deelname = {
  id: string
  profiel_id: string
  profielen: { naam: string } | null
  clusterstand: { cluster_id: string; stand: Stand }[]
}

// Startscherm: wie ben ik, en welke kadertrajecten mag ik zien.
export default function Overzicht({ sessie }: { sessie: Session }) {
  const [ik, setIk] = useState<Ik | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [deelnames, setDeelnames] = useState<Deelname[]>([])
  const [fout, setFout] = useState('')
  const [gekozen, setGekozen] = useState<string | null>(null)
  const [versie, setVersie] = useState(0)
  const id = sessie.user.id

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [p, r, m, d] = await Promise.all([
        db.from('profielen').select('naam').eq('id', id).single(),
        db.from('rollen').select('rol').eq('profiel_id', id),
        db.from('modules').select('id, code, naam, afsluiting, clusters(id, naam, volgorde)').eq('traject_id', 'kader').order('volgorde'),
        db.from('deelnames').select('id, profiel_id, profielen(naam), clusterstand(cluster_id, stand)').eq('traject_id', 'kader'),
      ])
      const err = p.error || r.error || m.error || d.error
      if (err) {
        setFout('Gegevens ophalen lukte niet: ' + err.message)
        return
      }
      const rollen = (r.data ?? []).map((x) => x.rol as string)
      setIk({ id, naam: p.data.naam, rollen, opleider: rollen.includes('opleider') || rollen.includes('oio') })
      setModules(((m.data ?? []) as Module[]).map((x) => ({ ...x, clusters: [...x.clusters].sort((a, b) => a.volgorde - b.volgorde) })))
      const lijst = (d.data ?? []) as unknown as Deelname[]
      lijst.sort((a, b) => (a.profiel_id === id ? -1 : b.profiel_id === id ? 1 : (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setDeelnames(lijst)
      // Een kaderlid met alleen het eigen traject gaat er meteen naartoe
      if (lijst.length === 1 && lijst[0].profiel_id === id) setGekozen((g) => g ?? lijst[0].id)
    })()
  }, [id, versie])

  const totaal = modules.reduce((n, m) => n + m.clusters.length, 0)
  const keuze = deelnames.find((d) => d.id === gekozen)

  return (
    <section>
      <div className="balk">
        <div>
          <h1>Hoi {ik?.naam ?? '…'}</h1>
          <p className="muted">{ik ? (ik.rollen.length ? 'Ingelogd als ' + ik.rollen.map((r) => ROLNAAM[r] ?? r).join(', ') : 'Nog geen rol toegekend') : ''}</p>
        </div>
        <button className="knop licht" onClick={() => supabase?.auth.signOut()}>
          Uitloggen
        </button>
      </div>
      {fout && <p className="fout">{fout}</p>}

      {ik && keuze ? (
        <Traject
          deelname={{ id: keuze.id, profiel_id: keuze.profiel_id, naam: keuze.profielen?.naam ?? 'Onbekend' }}
          ik={ik}
          modules={modules}
          terug={deelnames.length > 1 || keuze.profiel_id !== id ? () => { setGekozen(null); setVersie((v) => v + 1) } : undefined}
        />
      ) : (
        <>
          <h2>Kadertrajecten die je mag zien</h2>
          {!deelnames.length && <div className="kaart muted">Je ziet nu geen kadertrajecten. Een coach of HI ziet een traject alleen zolang de week open is.</div>}
          {deelnames.map((d) => (
            <button className="kaart rij klikbaar" key={d.id} onClick={() => setGekozen(d.id)}>
              <b>{d.profiel_id === id ? 'Mijn kadertraject' : d.profielen?.naam ?? 'Onbekend'}</b>
              <span className="muted">
                {d.clusterstand.filter((c) => c.stand === 'beheerst').length} van {totaal} clusters beheerst ›
              </span>
            </button>
          ))}
        </>
      )}
    </section>
  )
}
