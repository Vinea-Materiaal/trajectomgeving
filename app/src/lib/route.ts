import { useEffect, useState } from 'react'

// Eenvoudige adressen met een # ervoor, zodat ze op GitHub Pages werken
// en de terugknop van de browser doet wat je verwacht.
//   #/                                  startscherm van je rol (lijst met kaderleden)
//   #/?filter=wacht                     lijst met een filter
//   #/planning/<zomer|overig|bev|activiteiten>   coachplanning (opleiders)
//   #/trainers                          trainers in opleiding en CWO V (opleiders)
//   #/cwo5[/<logboek>]                  CWO V-logboek (eigen, of van een ander)
//   #/hi, #/hi/collegas, #/hi/p/<id>    traject van een hoofdinstructeur; #/his tabblad HI's (opleiders)
//   #/traject/<deelname>[/weken|/tijdlijn]   traject van een kaderlid
//   #/traject/<deelname>/week/<inzet>   één week
export type Route =
  | { scherm: 'start'; filter: string }
  | { scherm: 'planning'; tab: string }
  | { scherm: 'traject'; deelname: string; tab: string }
  | { scherm: 'week'; deelname: string; inzet: string }
  | { scherm: 'trainers'; filter: string }
  | { scherm: 'cwo5'; logboek: string | null }
  | { scherm: 'hi'; profiel: string | null }
  | { scherm: 'hicollegas' }
  | { scherm: 'his' }

export function leesRoute(hash: string): Route {
  const [pad, query] = hash.replace(/^#\/?/, '').split('?')
  const d = pad.split('/').filter(Boolean)
  if (d[0] === 'traject' && d[1]) {
    if (d[2] === 'week' && d[3]) return { scherm: 'week', deelname: d[1], inzet: d[3] }
    return { scherm: 'traject', deelname: d[1], tab: d[2] ?? 'traject' }
  }
  if (d[0] === 'planning') return { scherm: 'planning', tab: d[1] ?? 'zomer' }
  if (d[0] === 'trainers') return { scherm: 'trainers', filter: new URLSearchParams(query ?? '').get('filter') ?? 'alle' }
  if (d[0] === 'cwo5') return { scherm: 'cwo5', logboek: d[1] ?? null }
  if (d[0] === 'hi') return d[1] === 'collegas' ? { scherm: 'hicollegas' } : { scherm: 'hi', profiel: d[1] === 'p' ? d[2] ?? null : null }
  if (d[0] === 'his') return { scherm: 'his' }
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
