// Edge Function "uitnodigen" (accounts, besluiten Tobias 18 december 2026).
//
// Acties (POST, JSON):
//   { actie: 'uitnodigen', naam, email }  → nieuw account + uitnodigingsmail met een knop naar de site.
//                                           Bestaat het e-mailadres al: { bestaat: true, id }.
//   { actie: 'email', id, email }         → e-mailadres van een account wijzigen.
//   { actie: 'klaarzetten', id, email }   → account bevestigen, zodat inloggen met een code werkt
//                                           (voor uitnodigingen van vóór 19 december 2026).
//
// Een uitgenodigd account wordt meteen bevestigd (19 december 2026). Inloggen gaat altijd met een
// code; de knop in de uitnodiging is alleen een link naar de site en verloopt dus niet.
//
// Alleen voor opleiders, OiO's en beheerders: dat controleert de database (mag_accounts_beheren) met
// het account van wie de functie aanroept. Functies zet de app daarna zelf, met de gewone regels
// voor de tabel rollen. De geheime sleutel (service role) blijft hier; de site ziet hem nooit.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const antwoord = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Sleutels: de oude namen (SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY) of de nieuwe sleutels
// (SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS: JSON met een "default").
function sleutel(oud: string, nieuw: string): string {
  const v = Deno.env.get(oud)
  if (v) return v
  const j = Deno.env.get(nieuw) ?? ''
  try {
    const o = JSON.parse(j) as Record<string, string>
    return o.default ?? Object.values(o)[0] ?? ''
  } catch {
    return j
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return antwoord(405, { fout: 'Alleen POST' })

  const url = Deno.env.get('SUPABASE_URL')!
  const publiek = sleutel('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')
  const geheim = sleutel('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
  if (!url || !publiek || !geheim) return antwoord(500, { fout: 'De functie mist de sleutels van het project' })
  const site = Deno.env.get('SITE_URL') ?? 'https://vinea-materiaal.github.io/trajectomgeving/'

  // 1. Wie roept aan, en mag die accounts beheren?
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return antwoord(401, { fout: 'Niet ingelogd' })
  const alsGebruiker = createClient(url, publiek, { global: { headers: { Authorization: auth } } })
  const { data: wie, error: wieFout } = await alsGebruiker.auth.getUser(auth.slice(7))
  if (wieFout || !wie.user) return antwoord(401, { fout: 'Niet ingelogd' })
  const { data: mag, error: magFout } = await alsGebruiker.rpc('mag_accounts_beheren')
  if (magFout) return antwoord(500, { fout: magFout.message })
  if (!mag) return antwoord(403, { fout: "Uitnodigen doen alleen opleiders, OiO's en beheerders" })

  let body: { actie?: string; naam?: string; email?: string; id?: string }
  try {
    body = await req.json()
  } catch {
    return antwoord(400, { fout: 'Ongeldige aanvraag' })
  }
  const email = (body.email ?? '').trim().toLowerCase()
  if (!EMAIL.test(email)) return antwoord(400, { fout: 'Vul een geldig e-mailadres in' })

  const beheer = createClient(url, geheim, { auth: { autoRefreshToken: false, persistSession: false } })

  // Bestaat er al een account met dit adres? (via de database, met de rechten van de aanroeper)
  const { data: bestaand, error: zoekFout } = await alsGebruiker.rpc('account_bij_email', { p_email: email })
  if (zoekFout) return antwoord(500, { fout: zoekFout.message })

  if (body.actie === 'uitnodigen') {
    const naam = (body.naam ?? '').trim()
    if (!naam) return antwoord(400, { fout: 'Vul een naam in' })
    if (bestaand) return antwoord(200, { bestaat: true, id: bestaand })
    const { data, error } = await beheer.auth.admin.inviteUserByEmail(email, {
      data: { naam, uitgenodigd_door: wie.user.id },
      redirectTo: site,
    })
    if (error) return antwoord(400, { fout: 'Uitnodigen lukte niet: ' + error.message })
    // Meteen bevestigen: anders weigert Supabase later een inlogcode ("Signups not allowed for otp").
    const { error: bevFout } = await beheer.auth.admin.updateUserById(data.user.id, { email_confirm: true })
    if (bevFout) return antwoord(400, { fout: 'Uitgenodigd, maar klaarzetten lukte niet: ' + bevFout.message })
    return antwoord(200, { bestaat: false, id: data.user.id })
  }

  if (body.actie === 'email') {
    if (!body.id) return antwoord(400, { fout: 'Welk account?' })
    if (bestaand && bestaand !== body.id) return antwoord(400, { fout: 'Er is al een ander account met dit e-mailadres' })
    const { error } = await beheer.auth.admin.updateUserById(body.id, { email, email_confirm: true })
    if (error) return antwoord(400, { fout: 'E-mailadres wijzigen lukte niet: ' + error.message })
    return antwoord(200, { ok: true })
  }

  if (body.actie === 'klaarzetten') {
    if (!body.id || bestaand !== body.id) return antwoord(400, { fout: 'Dit e-mailadres hoort niet bij dit account' })
    const { error } = await beheer.auth.admin.updateUserById(body.id, { email_confirm: true })
    if (error) return antwoord(400, { fout: 'Klaarzetten lukte niet: ' + error.message })
    return antwoord(200, { ok: true })
  }

  return antwoord(400, { fout: 'Onbekende actie' })
})
