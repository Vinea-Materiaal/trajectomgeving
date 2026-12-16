import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

type Stand = 'nog_niet' | 'mee_bezig' | 'beheerst'
type Module = { id: string; code: string; naam: string; clusters: { id: string; naam: string; volgorde: number }[] }
type Deelname = {
  id: string
  profiel_id: string
  profielen: { naam: string } | null
  clusterstand: { cluster_id: string; stand: Stand }[]
}

const ROLNAAM: Record<string, string> = {
  kaderlid: 'kaderlid', hi: 'HI', opleider: 'opleider', oio: 'OiO', trainer: 'trainer', tio: 'TiO', beheerder: 'beheerder',
}
const STAND: Record<Stand, string> = { nog_niet: 'nog niet', mee_bezig: 'mee bezig', beheerst: 'beheerst' }

// Eerste scherm: wie ben ik, en welke trajecten mag ik zien.
// Wat je hier ziet, bepaalt de database (RLS), niet de app.
export default function Overzicht({ sessie }: { sessie: Session }) {
  const [naam, setNaam] = useState('')
  const [rollen, setRollen] = useState<string[]>([])
  const [modules, setModules] = useState<Module[]>([])
  const [deelnames, setDeelnames] = useState<Deelname[]>([])
  const [fout, setFout] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const ik = sessie.user.id

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [p, r, m, d] = await Promise.all([
        db.from('profielen').select('naam').eq('id', ik).single(),
        db.from('rollen').select('rol').eq('profiel_id', ik),
        db.from('modules').select('id, code, naam, clusters(id, naam, volgorde)').eq('traject_id', 'kader').order('volgorde'),
        db.from('deelnames').select('id, profiel_id, profielen(naam), clusterstand(cluster_id, stand)').eq('traject_id', 'kader'),
      ])
      const err = p.error || r.error || m.error || d.error
      if (err) {
        setFout('Gegevens ophalen lukte niet: ' + err.message)
        return
      }
      setNaam(p.data.naam)
      setRollen((r.data ?? []).map((x) => x.rol as string))
      setModules(((m.data ?? []) as Module[]).map((x) => ({ ...x, clusters: [...x.clusters].sort((a, b) => a.volgorde - b.volgorde) })))
      const lijst = (d.data ?? []) as unknown as Deelname[]
      lijst.sort((a, b) => (a.profiel_id === ik ? -1 : b.profiel_id === ik ? 1 : (a.profielen?.naam ?? '').localeCompare(b.profielen?.naam ?? '')))
      setDeelnames(lijst)
      if (lijst.length === 1) setOpen(lijst[0].id)
    })()
  }, [ik])

  return (
    <section>
      <div className="balk">
        <div>
          <h1>Hoi {naam || '…'}</h1>
          <p className="muted">{rollen.length ? 'Ingelogd als ' + rollen.map((r) => ROLNAAM[r] ?? r).join(', ') : 'Nog geen rol toegekend'}</p>
        </div>
        <button className="knop licht" onClick={() => supabase?.auth.signOut()}>
          Uitloggen
        </button>
      </div>

      {fout && <p className="fout">{fout}</p>}

      <h2>{deelnames.some((x) => x.profiel_id === ik) && deelnames.length === 1 ? 'Mijn traject' : 'Trajecten die je mag zien'}</h2>
      {!deelnames.length && <div className="kaart muted">Je ziet nu geen kadertrajecten. Een coach of HI ziet een traject alleen zolang de week open is.</div>}

      {deelnames.map((d) => {
        const stand = new Map(d.clusterstand.map((c) => [c.cluster_id, c.stand]))
        const isOpen = open === d.id
        return (
          <div className="kaart" key={d.id}>
            <button className="rij" onClick={() => setOpen(isOpen ? null : d.id)} aria-expanded={isOpen}>
              <b>{d.profiel_id === ik ? 'Mijn kadertraject' : d.profielen?.naam ?? 'Onbekend'}</b>
              <span className="muted">
                {d.clusterstand.filter((c) => c.stand === 'beheerst').length} van {modules.reduce((n, m) => n + m.clusters.length, 0)} clusters beheerst {isOpen ? '▴' : '▾'}
              </span>
            </button>
            {isOpen &&
              modules.map((m) => (
                <div className="module" key={m.id}>
                  <div className="modkop">
                    <span className="code">{m.code}</span> {m.naam}
                  </div>
                  <ul>
                    {m.clusters.map((c) => {
                      const s = stand.get(c.id) ?? 'nog_niet'
                      return (
                        <li key={c.id}>
                          <span>{c.naam}</span>
                          <span className={'stand ' + s}>{STAND[s]}</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
          </div>
        )
      })}
      <p className="muted klein">Eerste versie. Weekfocus, logboek en afronden volgen in de volgende stappen.</p>
    </section>
  )
}
