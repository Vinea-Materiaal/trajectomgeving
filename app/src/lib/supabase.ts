import { createClient } from '@supabase/supabase-js'

// Alleen de publieke gegevens van het project horen hier: de URL en de anon-sleutel.
// De service_role-sleutel komt NOOIT in de frontend of in de repository.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && anonKey)

export const supabase = supabaseConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true, detectSessionInUrl: true } })
  : null
