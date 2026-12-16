import { useEffect, useState } from 'react'

// Eenvoudige adressen met een # ervoor, zodat ze op GitHub Pages werken
// en de terugknop van de browser doet wat je verwacht.
//   #/                              overzicht (of meteen je eigen traject als je geen begeleider bent)
//   #/?filter=wacht                 overzicht met een filter
//   #/traject/<deelname>[/tijdlijn|/cwo]   traject van een kaderlid of TiO
//   #/cwo5[/<logboek>]              CWO C-logboek (eigen, of van een ander)
//   #/activiteiten                  activiteiten van het jaar (opleiders)
//   #/begeleiding                   begeleidingsoverzicht (opleiders)
//   #/his                           alle HI's (HI's en opleiders)
//   #/hi/<deelname>                 HI-traject van één HI
export type Route =
  | { scherm: 'start'; filter: string }
  | { scherm: 'traject'; deelname: string; tab: string }
  | { scherm: 'cwo5'; logboek: string | null }
  | { scherm: 'activiteiten' }
  | { scherm: 'begeleiding' }
  | { scherm: 'his' }
  | { scherm: 'hi'; deelname: string }

export function leesRoute(hash: string): Route {
  const [pad, query] = hash.replace(/^#\/?/, '').split('?')
  const d = pad.split('/').filter(Boolean)
  if (d[0] === 'traject' && d[1]) return { scherm: 'traject', deelname: d[1], tab: d[2] ?? 'traject' }
  if (d[0] === 'cwo5') return { scherm: 'cwo5', logboek: d[1] ?? null }
  if (d[0] === 'activiteiten') return { scherm: 'activiteiten' }
  if (d[0] === 'begeleiding') return { scherm: 'begeleiding' }
  if (d[0] === 'his') return { scherm: 'his' }
  if (d[0] === 'hi' && d[1]) return { scherm: 'hi', deelname: d[1] }
  return { scherm: 'start', filter: new URLSearchParams(query ?? '').get('filter') ?? 'alle' }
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
        // Alleen naar boven scrollen bij een ander scherm, niet bij een ander filter of tabblad
        if (oud.scherm !== nieuw.scherm || ('deelname' in oud && 'deelname' in nieuw && oud.deelname !== nieuw.deelname)) window.scrollTo(0, 0)
        return nieuw
      })
    }
    window.addEventListener('hashchange', bij)
    return () => window.removeEventListener('hashchange', bij)
  }, [])
  return route
}
