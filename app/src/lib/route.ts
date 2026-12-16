import { useEffect, useState } from 'react'

// Eenvoudige adressen met een # ervoor, zodat ze op GitHub Pages werken
// en de terugknop van de browser doet wat je verwacht.
//   #/                          startscherm van je rol
//   #/traject/<deelname>        traject van een kaderlid
//   #/traject/<deelname>/week/<inzet>   één week
export type Route =
  | { scherm: 'start' }
  | { scherm: 'traject'; deelname: string; tab: string }
  | { scherm: 'week'; deelname: string; inzet: string }

export function leesRoute(hash: string): Route {
  const d = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (d[0] === 'traject' && d[1]) {
    if (d[2] === 'week' && d[3]) return { scherm: 'week', deelname: d[1], inzet: d[3] }
    return { scherm: 'traject', deelname: d[1], tab: d[2] ?? 'traject' }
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
      setRoute(leesRoute(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', bij)
    return () => window.removeEventListener('hashchange', bij)
  }, [])
  return route
}
