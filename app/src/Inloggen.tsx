import { useState, type FormEvent } from 'react'
import { supabase } from './lib/supabase'

// Inloggen met een code van 6 cijfers per e-mail (de site accepteert ook langere codes, tot 10 cijfers,
// als de lengte in Supabase anders staat) (besluit Tobias 18 december 2026).
// Alleen wie is uitgenodigd, krijgt een code: een account aanmaken kan hier niet.
// Code kwijt of uitgelogd? Gewoon opnieuw je e-mailadres invullen. Je blijft ingelogd tot je uitlogt.
// In de testomgeving kan het ook met een wachtwoord (voor de testprofielen). Dat staat NIET aan in de live-versie.
export default function Inloggen({ testomgeving }: { testomgeving: boolean }) {
  const [stap, setStap] = useState<'email' | 'code' | 'wachtwoord'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [wachtwoord, setWachtwoord] = useState('')
  const [melding, setMelding] = useState<{ soort: 'fout' | 'ok'; tekst: string } | null>(null)
  const [bezig, setBezig] = useState(false)
  const adres = email.trim().toLowerCase()

  async function vraagCode(e?: FormEvent) {
    e?.preventDefault()
    if (!supabase || !adres) return
    setBezig(true)
    setMelding(null)
    const { error } = await supabase.auth.signInWithOtp({ email: adres, options: { shouldCreateUser: false } })
    setBezig(false)
    if (error) {
      const wacht = /seconds|rate|frequency/i.test(error.message)
      const nietKlaar = /signups? not allowed|not confirmed/i.test(error.message)
      return setMelding({
        soort: 'fout',
        tekst: wacht
          ? 'Je hebt net al een code gevraagd. Wacht een minuut en probeer het opnieuw.'
          : nietKlaar
            ? 'Je account is nog niet klaar of je bent niet uitgenodigd op dit e-mailadres. Vraag een opleider om je een inlogcode te sturen.'
            : 'Dat lukte niet. Is dit het e-mailadres waarop je bent uitgenodigd? Vraag het anders na bij de opleiders.',
      })
    }
    setCode('')
    setStap('code')
    setMelding({ soort: 'ok', tekst: 'We hebben een code van 6 cijfers gestuurd naar ' + adres + '. Kijk ook even in je spam.' })
  }

  async function controleer(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBezig(true)
    setMelding(null)
    const { error } = await supabase.auth.verifyOtp({ email: adres, token: code.replace(/\D/g, ''), type: 'email' })
    setBezig(false)
    if (error) setMelding({ soort: 'fout', tekst: 'Die code klopt niet of is verlopen (een code is een uur geldig). Vraag een nieuwe aan.' })
  }

  async function metWachtwoord(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBezig(true)
    setMelding(null)
    const { error } = await supabase.auth.signInWithPassword({ email: adres, password: wachtwoord })
    setBezig(false)
    if (error) setMelding({ soort: 'fout', tekst: 'Inloggen lukt niet. Controleer je e-mailadres en wachtwoord.' })
  }

  return (
    <section className="inlog">
      <h1>Inloggen</h1>
      <p className="muted" style={{ margin: 0 }}>De trajectomgeving van Vinea Zeilscholen: zie waar je staat en waar je aan werkt.</p>

      {stap === 'email' && (
        <form className="card" onSubmit={vraagCode}>
          <label>
            E-mailadres
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn" disabled={bezig || !adres}>Stuur mij een code</button>
          <p className="muted small" style={{ margin: 0 }}>Gebruik het e-mailadres waarop je de uitnodiging kreeg. Je krijgt een code van 6 cijfers; een wachtwoord is niet nodig.</p>
          {melding && <p className={melding.soort}>{melding.tekst}</p>}
        </form>
      )}

      {stap === 'code' && (
        <form className="card" onSubmit={controleer}>
          {melding && <p className={melding.soort}>{melding.tekst}</p>}
          <label>
            Code
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={12} required autoFocus
              value={code} onChange={(e) => setCode(e.target.value)} style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center' }} />
          </label>
          <button className="btn" disabled={bezig || code.replace(/\D/g, '').length < 6}>Inloggen</button>
          <div className="muted small" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" className="link small" style={{ padding: 0 }} disabled={bezig} onClick={() => vraagCode()}>Nieuwe code sturen</button>
            <button type="button" className="link small" style={{ padding: 0 }} onClick={() => { setStap('email'); setMelding(null) }}>Ander e-mailadres</button>
          </div>
        </form>
      )}

      {stap === 'wachtwoord' && (
        <form className="card" onSubmit={metWachtwoord}>
          <label>
            E-mailadres
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Wachtwoord
            <input type="password" autoComplete="current-password" required value={wachtwoord} onChange={(e) => setWachtwoord(e.target.value)} />
          </label>
          <button className="btn" disabled={bezig}>Inloggen</button>
          {melding && <p className={melding.soort}>{melding.tekst}</p>}
        </form>
      )}

      <p className="muted small" style={{ marginTop: 10 }}>
        Wat we met je gegevens doen, lees je in de <a href="#/privacy">privacytekst</a>.
      </p>
      {testomgeving && (
        <p className="muted small" style={{ marginTop: 10 }}>
          Testomgeving:{' '}
          <button className="link small" style={{ padding: 0 }} onClick={() => { setStap(stap === 'wachtwoord' ? 'email' : 'wachtwoord'); setMelding(null) }}>
            {stap === 'wachtwoord' ? 'inloggen met een code' : 'inloggen met een wachtwoord (testprofielen)'}
          </button>
          . In de live-versie kan alleen een code.
        </p>
      )}
    </section>
  )
}
