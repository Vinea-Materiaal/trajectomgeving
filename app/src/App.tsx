import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { MODULE_VELDEN, UITLEG, initialen, isStaf, maakIk, sorteerModules, type Ik, type Module } from './lib/data'
import { ga, useRoute } from './lib/route'
import Inloggen from './Inloggen'
import Overzicht from './Overzicht'
import Traject from './Traject'
import Activiteiten from './Activiteiten'
import Begeleiding from './Begeleiding'
import { Cwo5Pagina } from './Cwo5'
import { HiOverzicht, HiTraject } from './Hi'
import { Toast } from './onderdelen'

const omgeving = import.meta.env.VITE_OMGEVING ?? 'lokaal'
const logo = `${import.meta.env.BASE_URL}vinea-logo.svg`

export default function App() {
  const [sessie, setSessie] = useState<Session | null>(null)
  const [klaar, setKlaar] = useState(false)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSessie(data.session)
      setKlaar(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessie(s))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <>
      {omgeving !== 'live' && (
        <div className="demo">{omgeving === 'test' ? 'Testomgeving' : 'Lokale omgeving'} · alleen testaccounts en verzonnen namen</div>
      )}
      {!supabase ? (
        <Kaal tekst="De database is nog niet gekoppeld." />
      ) : !klaar ? (
        <Kaal tekst="Laden…" />
      ) : sessie ? (
        <Omgeving sessie={sessie} />
      ) : (
        <>
          <header className="top">
            <img className="logo" src={logo} alt="Vinea" />
          </header>
          <main>
            <Inloggen testomgeving={omgeving === 'test' || omgeving === 'lokaal'} />
          </main>
        </>
      )}
    </>
  )
}

function Kaal({ tekst }: { tekst: string }) {
  return (
    <>
      <header className="top">
        <img className="logo" src={logo} alt="Vinea" />
      </header>
      <main>
        <p className="muted">{tekst}</p>
      </main>
    </>
  )
}

// Ingelogd: haalt naam, functies en de trajectinhoud op en toont het scherm dat bij het adres hoort.
// Iemand met meer functies ziet alles wat bij die functies hoort, zonder te wisselen.
function Omgeving({ sessie }: { sessie: Session }) {
  const [ik, setIk] = useState<Ik | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [fout, setFout] = useState('')
  const route = useRoute()
  const id = sessie.user.id

  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [p, r, m] = await Promise.all([
        db.from('profielen').select('naam').eq('id', id).single(),
        db.from('rollen').select('rol').eq('profiel_id', id),
        db.from('modules').select(MODULE_VELDEN).in('traject_id', ['kader', 'trainer', 'hi']).order('volgorde'),
      ])
      const err = p.error || r.error || m.error
      if (err) return setFout('Gegevens ophalen lukte niet: ' + err.message)
      setIk(maakIk(id, p.data.naam, (r.data ?? []).map((x) => x.rol as string)))
      setModules(sorteerModules((m.data ?? []) as unknown as Module[]))
    })()
  }, [id])

  const kModules = modules.filter((x) => x.traject_id === 'kader')
  const tModules = modules.filter((x) => x.traject_id === 'trainer')
  const hModules = modules.filter((x) => x.traject_id === 'hi')
  const uitleg = ik ? UITLEG.filter(([k]) => (k === 'opleider' ? ik.opleider : ik.rollen.includes(k))).map(([, t]) => t) : []

  return (
    <>
      <header className="top">
        <img className="logo" src={logo} alt="Vinea" />
        {ik && (
          <nav className="roles" aria-label="Menu">
            {(isStaf(ik) || ik.rollen.includes('kaderlid') || ik.rollen.includes('tio')) && (
              <button className={route.scherm === 'start' || route.scherm === 'traject' ? 'on' : ''} onClick={() => ga('/')}>
                {isStaf(ik) ? 'Overzicht' : 'Mijn traject'}
              </button>
            )}
            {(ik.hi || ik.opleider) && (
              <button className={route.scherm === 'his' || route.scherm === 'hi' ? 'on' : ''} onClick={() => ga('/his')}>HI's</button>
            )}
            <button className={route.scherm === 'cwo5' ? 'on' : ''} onClick={() => ga('/cwo5')}>CWO C-logboek</button>
            {ik.opleider && (
              <>
                <button className={route.scherm === 'begeleiding' ? 'on' : ''} onClick={() => ga('/begeleiding')}>Begeleiding</button>
                <button className={route.scherm === 'activiteiten' ? 'on' : ''} onClick={() => ga('/activiteiten')}>Activiteiten</button>
              </>
            )}
          </nav>
        )}
        <div className="who">
          {ik && (
            <>
              <span>{ik.naam}</span>
              <span className="av">{initialen(ik.naam)}</span>
            </>
          )}
          <button className="uit" onClick={() => supabase?.auth.signOut().then(() => ga('/'))}>
            Uitloggen
          </button>
        </div>
      </header>
      {uitleg.length > 0 && <div className="rights" dangerouslySetInnerHTML={{ __html: uitleg.join(' ') }} />}
      <main>
        {fout && <p className="melding">{fout}</p>}
        {!ik ? (
          !fout && <p className="muted">Laden…</p>
        ) : route.scherm === 'cwo5' ? (
          <Cwo5Pagina ik={ik} logboekId={route.logboek} />
        ) : route.scherm === 'activiteiten' ? (
          ik.opleider ? <Activiteiten /> : <div className="card">De activiteiten beheren de opleiders.</div>
        ) : route.scherm === 'begeleiding' ? (
          ik.opleider ? <Begeleiding /> : <div className="card">Dit overzicht is alleen voor opleiders.</div>
        ) : route.scherm === 'his' ? (
          ik.hi || ik.opleider ? <HiOverzicht ik={ik} modules={hModules} /> : <div className="card">Dit overzicht is voor HI's en opleiders.</div>
        ) : route.scherm === 'hi' ? (
          <HiTraject ik={ik} deelnameId={route.deelname} modules={hModules} />
        ) : route.scherm === 'traject' ? (
          <Traject route={route} ik={ik} kModules={kModules} tModules={tModules} />
        ) : (
          <Overzicht ik={ik} kModules={kModules} tModules={tModules} filter={route.filter} />
        )}
      </main>
      <Toast />
    </>
  )
}
