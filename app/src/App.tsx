import { useEffect, useRef, useState } from 'react'
import { UitlegPagina } from './Uitleg'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { MODULE_VELDEN, WAT_KAN_IK, functies, heeftEigenTraject, initialen, isStaf, maakIk, sorteerModules, type Ik, type Module } from './lib/data'
import { ga, onthoud, useRoute, type Route } from './lib/route'
import Inloggen from './Inloggen'
import Deelnemers from './Deelnemers'
import Traject from './Traject'
import Beheer from './Beheer'
import Terugblik from './Terugblik'
import { Cwo5Pagina } from './Cwo5'
import { HiTraject } from './Hi'
import { MijnTrajectPagina } from './Trajectkeuze'
import { Toast } from './onderdelen'
import Privacy from './Privacy'

const omgeving = import.meta.env.VITE_OMGEVING ?? 'lokaal'
const logo = `${import.meta.env.BASE_URL}vinea-logo.svg`

export default function App() {
  const [sessie, setSessie] = useState<Session | null>(null)
  const [klaar, setKlaar] = useState(false)
  const route = useRoute()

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
            {route.scherm === 'privacy'
              ? <Privacy terug={() => ga('/')} />
              : <Inloggen testomgeving={omgeving === 'test' || omgeving === 'lokaal'} />}
          </main>
          <Voet />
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
// Het menu is ingedeeld naar wat je komt doen: je eigen traject, de mensen die je begeleidt,
// terugkijken (opleiders) en beheer. Rechten tellen op; er is geen wisselknop.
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

  // Start: begeleiders naar Deelnemers, anderen naar Mijn traject, een beheerder naar Beheer
  useEffect(() => {
    if (!ik || route.scherm !== 'start') return
    window.location.replace(isStaf(ik) ? '#/deelnemers' : heeftEigenTraject(ik) ? '#/mijn' : '#/beheer')
  }, [ik, route.scherm])

  const kModules = modules.filter((x) => x.traject_id === 'kader')
  const tModules = modules.filter((x) => x.traject_id === 'trainer')
  const hModules = modules.filter((x) => x.traject_id === 'hi')
  const menu = ik ? menuVan(ik) : []
  const op = (r: Route) => {
    if (r.scherm === 'mijn' || r.scherm === 'start' || r.scherm === 'uitleg') return 'mijn'
    if (r.scherm === 'deelnemers') return 'deelnemers'
    if (r.scherm === 'terugblik') return 'terugblik'
    if (r.scherm === 'beheer') return 'beheer'
    return ik && isStaf(ik) ? 'deelnemers' : 'mijn'
  }

  return (
    <>
      <header className="top">
        <img className="logo" src={logo} alt="Vinea" />
        {ik && menu.length > 0 && (
          <nav className="roles" aria-label="Menu">
            {menu.map(([k, naam, pad]) => (
              <button key={k} className={op(route) === k ? 'on' : ''} onClick={() => ga(pad)}>{naam}</button>
            ))}
          </nav>
        )}
        <div className="who">
          {ik && <WatKanIk ik={ik} />}
          <button className="uit" onClick={() => supabase?.auth.signOut().then(() => ga('/'))}>
            Uitloggen
          </button>
        </div>
      </header>
      <main>
        {fout && <p className="melding">{fout}</p>}
        {!ik ? (
          !fout && <p className="muted">Laden…</p>
        ) : route.scherm === 'mijn' ? (
          <MijnTrajectPagina ik={ik} traject={route.traject} tab={route.tab} kModules={kModules} tModules={tModules} hModules={hModules} />
        ) : route.scherm === 'deelnemers' ? (
          isStaf(ik) ? <Deelnemers ik={ik} kModules={kModules} tModules={tModules} hModules={hModules} groep={route.groep} filter={route.filter} />
            : <div className="card">Deelnemers zie je als HI, trainer of opleider.</div>
        ) : route.scherm === 'cwo5' ? (
          route.logboek ? <Cwo5Pagina ik={ik} logboekId={route.logboek} /> : (window.location.replace('#/mijn/cwo'), null)
        ) : route.scherm === 'beheer' ? (
          ik.opleider || ik.beheerder ? <Beheer ik={ik} /> : <div className="card">Beheer is voor opleiders, OiO's en beheerders.</div>
        ) : route.scherm === 'uitleg' ? (
          <UitlegPagina traject={route.traject} kModules={kModules} tModules={tModules} hModules={hModules} />
        ) : route.scherm === 'privacy' ? (
          <Privacy terug={() => window.history.back()} />
        ) : route.scherm === 'terugblik' ? (
          ik.opleider ? <Terugblik /> : <div className="card">De terugblik is alleen voor opleiders.</div>
        ) : route.scherm === 'hi' ? (
          <HiTraject ik={ik} deelnameId={route.deelname} modules={hModules} />
        ) : route.scherm === 'traject' ? (
          <Traject deelname={route.deelname} tab={route.tab} ik={ik} kModules={kModules} tModules={tModules} />
        ) : (
          <p className="muted">Laden…</p>
        )}
      </main>
      <Voet />
      <Toast />
    </>
  )
}

// Onderaan elke pagina: de link naar de privacytekst
function Voet() {
  return (
    <footer className="voet">
      Vinea Zeilscholen · trajectomgeving · <a href="#/privacy">Privacy</a>
    </footer>
  )
}

// Menu: [sleutel, naam, adres]
function menuVan(ik: Ik): [string, string, string][] {
  return [
    ...(heeftEigenTraject(ik) ? [['mijn', 'Mijn traject', '/mijn'] as [string, string, string]] : []),
    ...(isStaf(ik) ? [['deelnemers', 'Deelnemers', '/deelnemers'] as [string, string, string]] : []),
    ...(ik.opleider ? [['terugblik', 'Terugblik', '/terugblik'] as [string, string, string]] : []),
    ...(ik.opleider || ik.beheerder ? [['beheer', '⚙ Beheer', '/beheer'] as [string, string, string]] : []),
  ]
}

// Naam en functies rechtsboven, met een ⓘ: "Wat kan ik?" (de eerste keer gaat het vanzelf open)
function WatKanIk({ ik }: { ik: Ik }) {
  const [open, setOpen] = useState(() => !onthoud('watkanik.' + ik.id))
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    onthoud('watkanik.' + ik.id, '1')
  }, [ik.id])
  useEffect(() => {
    if (!open) return
    const klik = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const toets = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', klik)
    document.addEventListener('keydown', toets)
    return () => {
      document.removeEventListener('mousedown', klik)
      document.removeEventListener('keydown', toets)
    }
  }, [open])
  const f = functies(ik)
  const lijst = WAT_KAN_IK.filter(([k]) => (k === 'opleider' ? ik.opleider : ik.rollen.includes(k)))
  return (
    <div className="watwrap" ref={ref}>
      <button className="watknop" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((x) => !x)}>
        <span className="av">{initialen(ik.naam)}</span>
        <span className="watnaam">
          <span>{ik.naam}</span>
          <span className="muted small">{f.length ? f.join(' · ') : 'geen functie'} <span className="info" aria-hidden="true">i</span></span>
        </span>
      </button>
      {open && (
        <div className="wat" role="dialog" aria-label="Wat kan ik?">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>Wat kan ik?</h3>
            <button className="x" onClick={() => setOpen(false)} aria-label="Sluiten">×</button>
          </div>
          {f.length > 1 && <p className="muted small" style={{ margin: '4px 0 0' }}>Je hebt meer functies; je rechten tellen op.</p>}
          {lijst.map(([k, naam, regels]) => (
            <div key={k} style={{ marginTop: 10 }}>
              <b>{naam === 'Opleider' && !ik.rollen.includes('opleider') ? 'OiO (zelfde rechten als opleider)' : naam}</b>
              <ul>{regels.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </div>
          ))}
          {!lijst.length && <p className="muted small">Je hebt nog geen functie. Een opleider zet die voor je klaar.</p>}
          <p className="muted small" style={{ margin: '8px 0 0' }}>Kun je ergens iets niet? Bij de knop staat kort waarom.</p>
          <button className="btn ghost sm uitlog" onClick={() => supabase?.auth.signOut().then(() => ga('/'))}>Uitloggen</button>
        </div>
      )}
    </div>
  )
}
