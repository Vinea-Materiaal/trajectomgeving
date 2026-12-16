import { useState, type FormEvent } from 'react'
import { supabase } from './lib/supabase'

// Echte gebruikers loggen in met een inloglink per mail.
// In de testomgeving kan het ook met een wachtwoord, zodat we per rol kunnen testen
// zonder maildienst (besluit 16 december 2026). Dit staat NIET aan in de live-versie.
export default function Inloggen({ testomgeving }: { testomgeving: boolean }) {
  const [email, setEmail] = useState('')
  const [wachtwoord, setWachtwoord] = useState('')
  const [melding, setMelding] = useState<{ soort: 'fout' | 'ok'; tekst: string } | null>(null)
  const [bezig, setBezig] = useState(false)

  async function metWachtwoord(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBezig(true)
    setMelding(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: wachtwoord })
    setBezig(false)
    if (error) setMelding({ soort: 'fout', tekst: 'Inloggen lukt niet. Controleer je e-mailadres en wachtwoord. (Melding van Supabase: ' + error.message + ')' })
  }

  async function metLink(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBezig(true)
    setMelding(null)
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
    })
    setBezig(false)
    setMelding(
      error
        ? { soort: 'fout', tekst: 'Dat lukte niet. Heb je al een uitnodiging gekregen? Vraag het anders na bij de opleiders.' }
        : { soort: 'ok', tekst: 'Check je mail: we hebben je een inloglink gestuurd.' },
    )
  }

  return (
    <section className="inlog">
      <h1>Inloggen</h1>
      <p className="muted" style={{ margin: 0 }}>De trajectomgeving van Vinea Zeilscholen: zie waar je staat, wie je coach is en waar je aan werkt.</p>
      <form className="card" onSubmit={testomgeving ? metWachtwoord : metLink}>
        <label>
          E-mailadres
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {testomgeving && (
          <label>
            Wachtwoord
            <input
              type="password"
              autoComplete="current-password"
              required
              value={wachtwoord}
              onChange={(e) => setWachtwoord(e.target.value)}
            />
          </label>
        )}
        <button className="btn" disabled={bezig}>
          {testomgeving ? 'Inloggen' : 'Stuur mij een inloglink'}
        </button>
        {testomgeving && <p className="muted small" style={{ margin: 0 }}>Testomgeving: inloggen met wachtwoord. Straks krijgen gebruikers een inloglink per mail.</p>}
        {melding && <p className={melding.soort === 'fout' ? 'fout' : 'ok'}>{melding.tekst}</p>}
      </form>
    </section>
  )
}
