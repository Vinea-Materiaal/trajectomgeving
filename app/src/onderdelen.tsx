import { useEffect, useState, type ReactNode } from 'react'
import { initialen } from './lib/data'

// Kleine bouwstenen die in de demo steeds terugkomen.

// Gekleurd vakje met de modulecode (kleur per module, zoals in het traject-document)
export function Tag({ code, klein }: { code: string; klein?: boolean }) {
  const kleur = ['A', 'B', 'C', 'D', 'E'].includes(code) ? code : 'A'
  return (
    <span
      className="tag"
      aria-hidden="true"
      style={{ background: `var(--${kleur}b)`, borderColor: `var(--${kleur})`, ...(klein ? { width: 24, height: 24, fontSize: 12 } : {}) }}
    >
      {code}
    </span>
  )
}

// Voortgangsbalk: beheerst (donker) en mee bezig (licht) van n
export function Balk({ d, b, n }: { d: number; b: number; n: number }) {
  const p = (x: number) => (n ? (x / n) * 100 : 0) + '%'
  return (
    <div className="bar" role="img" aria-label={`${d} van ${n} beheerst, ${b} mee bezig`}>
      <i className="d" style={{ width: p(d) }} />
      <i className="b" style={{ width: p(b) }} />
    </div>
  )
}

// Rondje met initialen
export function Av({ naam, klein, donker }: { naam: string; klein?: boolean; donker?: boolean }) {
  return <span className={'av' + (klein ? ' s' : '') + (donker ? ' alt' : '')}>{initialen(naam)}</span>
}

// Korte melding onderin het scherm (zoals in de demo)
let zetToast: ((t: string) => void) | null = null
export function toast(t: string) {
  zetToast?.(t)
}
export function Toast() {
  const [tekst, setTekst] = useState('')
  const [aan, setAan] = useState(false)
  useEffect(() => {
    let h: ReturnType<typeof setTimeout>
    zetToast = (t) => {
      setTekst(t)
      setAan(true)
      clearTimeout(h)
      h = setTimeout(() => setAan(false), 2400)
    }
    return () => {
      zetToast = null
      clearTimeout(h)
    }
  }, [])
  return (
    <div className={'toast' + (aan ? ' on' : '')} role="status" aria-live="polite">
      {tekst}
    </div>
  )
}

// Venster met titel, inhoud en knoppen (zoals de dialogen in de demo)
export function Venster(p: {
  titel: string
  children: ReactNode
  ok: string
  bezig?: boolean
  okUit?: boolean
  opOk: () => void
  sluit: () => void
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.sluit()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [p])
  return (
    <div className="ov on" onClick={(e) => e.target === e.currentTarget && p.sluit()}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={p.titel}>
        <div className="hd">
          <h2>{p.titel}</h2>
          <button className="x" onClick={p.sluit} aria-label="Sluiten">
            ×
          </button>
        </div>
        <div className="bd">{p.children}</div>
        <div className="ft">
          <button className="btn ghost" onClick={p.sluit}>
            Annuleren
          </button>
          <button className="btn" onClick={p.opOk} disabled={p.bezig || p.okUit}>
            {p.ok}
          </button>
        </div>
      </div>
    </div>
  )
}

// Bevestiging bij definitief weghalen
export function Weghalen({ wat, opOk, sluit }: { wat: string; opOk: () => void; sluit: () => void }) {
  return (
    <Venster titel={wat + ' verwijderen'} ok="Verwijderen" opOk={opOk} sluit={sluit}>
      <p style={{ marginTop: 0 }}>Weet je zeker dat je dit wilt verwijderen?</p>
      <p style={{ margin: 0 }}><b>Let op:</b> deze actie kan niet ongedaan worden gemaakt.</p>
    </Venster>
  )
}
