import { TRAINER_MODULE, coachRol, dag, opsomming, type Module } from './lib/data'
import type { Week } from './lib/traject'
import { Av } from './onderdelen'

const EXTRA: Record<string, string> = { C: ' (start gespreksvoering)', D: ' (kampmanagement)' }

// "HI · begeleidt A, B en C (start gespreksvoering) · afronding van C door een opleider"
export function coachTekst(rol: string, modules: Module[], bevoegd: Set<string> | null, traject = 'kader'): string {
  if (traject === 'trainer') {
    const mag = modules.filter((m) => bevoegd?.has(m.id))
    if (!rol) return ''
    if (mag.length >= 4 || rol === 'opleider' || rol === 'OiO') return rol + ' · kan alle modules begeleiden'
    return rol + ' · begeleidt ' + opsomming(mag.map((m) => TRAINER_MODULE[m.code]?.kort + ' (' + m.code + ')'))
  }
  if (rol === 'HI') {
    const extra = modules.filter((m) => m.afsluiting === 'go' && bevoegd?.has(m.id)).map((m) => m.code)
    const basis = modules.filter((m) => m.afsluiting === 'coach').map((m) => m.code)
    return (
      'HI · begeleidt ' +
      opsomming(basis.concat(extra.map((c) => c + (EXTRA[c] ?? '')))) +
      (extra.length ? ' · afronding van ' + extra.join(' en ') + ' door een opleider' : '')
    )
  }
  if (rol) return rol + ' · kan A tot en met D begeleiden'
  return ''
}

// "Joris Bakker · HI" of "nog niet toegewezen"
export function coachRegel(w: Week, rollen: Map<string, string[]>, traject = 'kader'): string {
  if (!w.coach_id) return 'nog niet toegewezen'
  const r = coachRol(rollen.get(w.coach_id), traject)
  return (w.coach?.naam ?? 'Onbekend') + (r ? ' · ' + r : '')
}

// Het blok "Jouw coach deze week" uit de demo
export function CoachBlok(p: { week: Week; rollen: Map<string, string[]>; modules: Module[]; bevoegd: Set<string> | null; titel?: string; traject?: string }) {
  const w = p.week
  const tr = p.traject === 'trainer'
  if (!w.coach_id)
    return (
      <div className="coach">
        <div className="lbl">{p.titel ?? (tr ? 'Jouw begeleider' : 'Jouw coach deze week')}</div>
        <div className="small">
          {tr ? 'Nog geen begeleider toegewezen. De opleiders kiezen de begeleider in de coachplanning.' : 'Nog geen coach toegewezen. De opleiders kiezen de coach in de coachplanning.'}
        </div>
      </div>
    )
  const rol = coachRol(p.rollen.get(w.coach_id), p.traject)
  const hi = rol === 'HI' && !tr
  const naam = w.coach?.naam ?? 'Onbekend'
  return (
    <div className="coach">
      <div className="lbl">{p.titel ?? (tr ? 'Jouw begeleider' : 'Jouw coach deze week')}</div>
      <div className="cg">
        <div>
          <Av naam={naam} klein donker={!hi} />
          <div>
            <b>{naam}</b>
            <div className="muted small">{coachTekst(rol, p.modules, p.bevoegd, p.traject)}</div>
          </div>
        </div>
      </div>
      <div className="muted small" style={{ marginTop: 8 }}>
        Vooraf vastgesteld door de opleiders.{!hi && !tr && w.hi ? ` HI deze week: ${w.hi.naam} (leest mee).` : ''}
      </div>
    </div>
  )
}

export function WeekPil({ w }: { w: Week }) {
  if (w.afgesloten) return <span className="pill p-off">afgesloten</span>
  if (w.open) return <span className="pill p-go">open t/m {dag(w.activiteiten.open_tot)}</span>
  if (w.activiteiten.start > new Date().toISOString().slice(0, 10)) return <span className="pill p-off">later</span>
  return <span className="pill p-off">gesloten</span>
}
