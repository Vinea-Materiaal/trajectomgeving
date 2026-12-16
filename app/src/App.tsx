import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { MODULE_VELDEN, ROLNAAM, WEERGAVE, initialen, sorteerModules, weergavenVan, type Ik, type Module, type Weergave } from './lib/data'
import { ga, useRoute } from './lib/route'
import Inloggen from './Inloggen'
import Overzicht from './Overzicht'
import Traject from './Traject'
import Planning from './Planning'
import { Trainers } from './Trainers'
import { Cwo5Pagina } from './Cwo5'
import { HiKaarten, HiScherm } from './Hi'
import { StafTabs } from './Overzicht'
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

const BEWAAR = 'trajectomgeving.weergave'

// Ingelogd: haalt naam, rollen en de trajectinhoud op en toont het scherm dat bij het adres hoort.
function Omgeving({ sessie }: { sessie: Session }) {
  const [ik, setIk] = useState<Ik | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [tModules, setTModules] = useState<Module[]>([])
  const [hModules, setHModules] = useState<Module[]>([])
  const [fout, setFout] = useState('')
  const [weergave, setWeergave] = useState<Weergave | null>(null)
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
      const rollen = (r.data ?? []).map((x) => x.rol as string)
      setIk({ id, naam: p.data.naam, rollen, opleider: rollen.includes('opleider') || rollen.includes('oio') })
      const alle = sorteerModules((m.data ?? []) as unknown as Module[])
      setModules(alle.filter((x) => x.traject_id === 'kader'))
      setTModules(alle.filter((x) => x.traject_id === 'trainer'))
      setHModules(alle.filter((x) => x.traject_id === 'hi'))
      const mogelijk = weergavenVan(rollen)
      let bewaard: string | null = null
      try {
        bewaard = localStorage.getItem(BEWAAR)
      } catch {
        /* geen opslag beschikbaar: dan de eerste weergave */
      }
      setWeergave(mogelijk.find((w) => w === bewaard) ?? mogelijk[0] ?? null)
    })()
  }, [id])

  function kies(w: Weergave) {
    setWeergave(w)
    try {
      localStorage.setItem(BEWAAR, w)
    } catch {
      /* niet erg */
    }
    ga('/')
  }

  const mogelijk = ik ? weergavenVan(ik.rollen) : []

  return (
    <>
      <header className="top">
        <img className="logo" src={logo} alt="Vinea" />
        {mogelijk.length > 1 && (
          <div className="roles" role="group" aria-label="Kies je rol">
            <span className="muted small lbl">Je rol</span>
            {mogelijk.map((w) => (
              <button key={w} className={w === weergave ? 'on' : ''} onClick={() => kies(w)}>
                {WEERGAVE[w].naam}
              </button>
            ))}
          </div>
        )}
        <div className="who">
          {ik && weergave !== 'staf' && weergave !== 'beheer' && (
            <button className="uit" onClick={() => ga('/cwo5')}>CWO V-logboek</button>
          )}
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
      {weergave && <div className="rights" dangerouslySetInnerHTML={{ __html: WEERGAVE[weergave].uitleg }} />}
      <main>
        {fout && <p className="melding">{fout}</p>}
        {!ik ? (
          !fout && <p className="muted">Laden…</p>
        ) : route.scherm === 'cwo5' ? (
          <Cwo5Pagina ik={ik} weergave={weergave} logboekId={route.logboek} />
        ) : !weergave && !ik.rollen.length ? (
          <Cwo5Pagina ik={ik} weergave={null} logboekId={null} />
        ) : !weergave ? (
          <div className="card">
            <h1 style={{ fontSize: 26, marginBottom: 6 }}>Hoi {ik.naam}</h1>
            <p className="muted" style={{ margin: 0 }}>
              {ik.rollen.length
                ? 'Je rol (' + ik.rollen.map((r) => ROLNAAM[r] ?? r).join(', ') + ') heeft nog geen eigen scherm.'
                : 'Je account heeft nog geen rol. Volg je het CWO V-traject (doortrainen niveau V)? Dan kun je hier je logboek openen.'}
            </p>
            <button className="btn" style={{ marginTop: 12 }} onClick={() => ga('/cwo5')}>Naar mijn CWO V-logboek</button>
          </div>
        ) : route.scherm === 'start' ? (
          <Overzicht ik={ik} weergave={weergave} modules={modules} filter={route.filter} />
        ) : route.scherm === 'planning' ? (
          weergave === 'staf' ? <Planning tab={route.tab} modules={modules} /> : <div className="card">De coachplanning is alleen voor opleiders.</div>
        ) : route.scherm === 'hi' ? (
          route.profiel && weergave === 'staf' ? <HiScherm key={route.profiel} ik={ik} weergave={weergave} profielId={route.profiel} modules={hModules} />
            : ik.rollen.includes('hi') ? <HiScherm key="ik" ik={ik} weergave={weergave} profielId={ik.id} modules={hModules} /> : <div className="card">Het HI-traject is voor hoofdinstructeurs.</div>
        ) : route.scherm === 'hicollegas' ? (
          ik.rollen.includes('hi') ? <HiKaarten ik={ik} weergave={'hi'} modules={hModules} /> : <div className="card">Alleen voor hoofdinstructeurs.</div>
        ) : route.scherm === 'his' ? (
          weergave === 'staf' ? <><StafTabs actief="his" /><HiKaarten ik={ik} weergave={weergave} modules={hModules} /></> : <div className="card">Dit overzicht is alleen voor opleiders.</div>
        ) : route.scherm === 'trainers' ? (
          weergave === 'staf' ? <Trainers modules={tModules} filter={route.filter} /> : <div className="card">Dit overzicht is alleen voor opleiders.</div>
        ) : (
          <Traject route={route} ik={ik} weergave={weergave} modules={modules} tModules={tModules} />
        )}
      </main>
      <Toast />
    </>
  )
}
