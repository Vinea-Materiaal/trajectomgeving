import { useEffect, useState } from 'react'

// Eenvoudige adressen met een # ervoor, zodat ze op GitHub Pages werken
// en de terugknop van de browser doet wat je verwacht.
//   #/                                   start: Deelnemers (staf) of Mijn traject
//   #/mijn[/kader|trainer|cwo|hi][/tijdlijn]   je eigen trajecten, met een knoppenrij per traject
//   #/deelnemers[?groep=kader|tio|cwo|hi&filter=…]   iedereen die je begeleidt, per groep
//   #/traject/<deelname>[/tijdlijn]      kadertraject of trainerstraject van een ander
//   #/cwo5[/<logboek>]                   CWO C-logboek van een ander (eigen: #/mijn/cwo)
//   #/hi/<deelname>                      HI-traject van een andere HI
//   #/terugblik                          terugblik: wat begeleiders vastlegden (opleiders)
//   #/beheer                             beheer: mensen en activiteiten (opleiders, beheerders)
//   #/uitleg/<kader|trainer|hi>          uitleg over een traject ("Over dit traject")
//   #/privacy                            privacytekst (ook zonder in te loggen)
// Oude adressen (#/begeleiding, #/activiteiten, #/his, #/?filter=…) werken nog.
export type MijnTraject = 'kader' | 'trainer' | 'cwo' | 'hi'
export type Groep = 'kader' | 'tio' | 'cwo' | 'hi'

export type Route =
  | { scherm: 'start' }
  | { scherm: 'mijn'; traject: MijnTraject | null; tab: string }
  | { scherm: 'deelnemers'; groep: Groep | null; filter: string }
  | { scherm: 'traject'; deelname: string; tab: string }
  | { scherm: 'cwo5'; logboek: string | null }
  | { scherm: 'hi'; deelname: string }
  | { scherm: 'terugblik' }
  | { scherm: 'beheer' }
  | { scherm: 'uitleg'; traject: 'kader' | 'trainer' | 'hi' }
  | { scherm: 'privacy' }

const MIJN: MijnTraject[] = ['kader', 'trainer', 'cwo', 'hi']
const GROEP: Groep[] = ['kader', 'tio', 'cwo', 'hi']

export function leesRoute(hash: string): Route {
  const [pad, query] = hash.replace(/^#\/?/, '').split('?')
  const d = pad.split('/').filter(Boolean)
  const q = new URLSearchParams(query ?? '')
  if (d[0] === 'mijn') {
    const t = MIJN.includes(d[1] as MijnTraject) ? (d[1] as MijnTraject) : null
    return { scherm: 'mijn', traject: t, tab: d[2] ?? 'traject' }
  }
  if (d[0] === 'deelnemers') {
    const g = q.get('groep')
    return { scherm: 'deelnemers', groep: GROEP.includes(g as Groep) ? (g as Groep) : null, filter: q.get('filter') ?? 'alle' }
  }
  if (d[0] === 'traject' && d[1]) return { scherm: 'traject', deelname: d[1], tab: d[2] ?? 'traject' }
  if (d[0] === 'cwo5') return { scherm: 'cwo5', logboek: d[1] ?? null }
  if (d[0] === 'hi' && d[1]) return { scherm: 'hi', deelname: d[1] }
  if (d[0] === 'terugblik' || d[0] === 'begeleiding') return { scherm: 'terugblik' }
  if (d[0] === 'beheer' || d[0] === 'activiteiten') return { scherm: 'beheer' }
  if (d[0] === 'uitleg') return { scherm: 'uitleg', traject: d[1] === 'trainer' || d[1] === 'hi' ? d[1] : 'kader' }
  if (d[0] === 'privacy') return { scherm: 'privacy' }
  if (d[0] === 'his') return { scherm: 'deelnemers', groep: 'hi', filter: 'alle' }
  // Oud: #/?filter=… was het overzicht
  const f = q.get('filter')
  if (f) {
    const groep = f === 'kader' ? 'kader' : f === 'tio' ? 'tio' : f === 'cwo' || f === 'aftekenen' ? 'cwo' : null
    return { scherm: 'deelnemers', groep, filter: groep && f !== 'aftekenen' ? 'alle' : f }
  }
  return { scherm: 'start' }
}

export function ga(pad: string) {
  window.location.hash = pad.startsWith('#') ? pad : '#' + pad
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => leesRoute(window.location.hash))
  useEffect(() => {
    const bij = () => {
      const nieuw = leesRoute(window.location.hash)
      setRoute((oud) => {
        // Alleen naar boven scrollen bij een ander scherm of een andere persoon, niet bij een ander filter of tabblad
        const ander = oud.scherm !== nieuw.scherm
          || ('deelname' in oud && 'deelname' in nieuw && oud.deelname !== nieuw.deelname)
          || (oud.scherm === 'mijn' && nieuw.scherm === 'mijn' && oud.traject !== nieuw.traject)
        if (ander) window.scrollTo(0, 0)
        return nieuw
      })
    }
    window.addEventListener('hashchange', bij)
    return () => window.removeEventListener('hashchange', bij)
  }, [])
  return route
}

// Laatste keuze onthouden (alleen een gemak; mag ontbreken)
export function onthoud(sleutel: string, waarde?: string): string | null {
  try {
    if (waarde !== undefined) localStorage.setItem('vinea.' + sleutel, waarde)
    return localStorage.getItem('vinea.' + sleutel)
  } catch {
    return null
  }
}
