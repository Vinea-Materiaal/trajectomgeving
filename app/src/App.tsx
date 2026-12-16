import { supabaseConfigured } from './lib/supabase'

const omgeving = import.meta.env.VITE_OMGEVING ?? 'lokaal'

export default function App() {
  return (
    <main className="wrap">
      <img className="logo" src={`${import.meta.env.BASE_URL}vinea-logo.svg`} alt="Vinea" />
      <h1>Trajectomgeving</h1>
      <p className="lead">
        De online omgeving voor de trajecten van kaderleden, hoofdinstructeurs en trainers van Vinea Zeilscholen.
        Deze site is in opbouw.
      </p>
      <ul className="status">
        <li>
          Omgeving: <b>{omgeving}</b>
        </li>
        <li>
          Database: <b>{supabaseConfigured ? 'gekoppeld' : 'nog niet gekoppeld'}</b>
        </li>
      </ul>
    </main>
  )
}
