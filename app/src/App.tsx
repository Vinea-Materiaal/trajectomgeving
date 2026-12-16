import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Inloggen from './Inloggen'
import Overzicht from './Overzicht'

const omgeving = import.meta.env.VITE_OMGEVING ?? 'lokaal'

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
    <main className="wrap">
      <header className="kop">
        <img className="logo" src={`${import.meta.env.BASE_URL}vinea-logo.svg`} alt="Vinea" />
        {omgeving !== 'live' && <span className="omgeving">{omgeving}omgeving</span>}
      </header>
      {!supabase ? (
        <p className="lead">De database is nog niet gekoppeld.</p>
      ) : !klaar ? (
        <p className="muted">Laden…</p>
      ) : sessie ? (
        <Overzicht sessie={sessie} />
      ) : (
        <Inloggen testomgeving={omgeving === 'test' || omgeving === 'lokaal'} />
      )}
    </main>
  )
}
