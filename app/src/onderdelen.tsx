import { useEffect, useState, type ReactNode } from 'react'
import { initialen, vandaag } from './lib/data'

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

// Korte melding onderin het scherm. Een melding dat iets gelukt is, blijft 4 seconden staan (met "Ongedaan maken"
// 10 seconden). Een foutmelding blijft staan tot je hem wegklikt.
type Melding = { tekst: string; fout: boolean; ongedaan?: () => void | Promise<void> }
let zetToast: ((m: Melding) => void) | null = null
export function toast(tekst: string, opties?: { ongedaan?: () => void | Promise<void> }) {
  zetToast?.({ tekst, fout: false, ongedaan: opties?.ongedaan })
}
export function fout(tekst: string) {
  zetToast?.({ tekst, fout: true })
}
export function Toast() {
  const [m, setM] = useState<Melding | null>(null)
  const [aan, setAan] = useState(false)
  const [bezig, setBezig] = useState(false)
  useEffect(() => {
    let h: ReturnType<typeof setTimeout>
    zetToast = (x) => {
      setM(x)
      setAan(true)
      setBezig(false)
      clearTimeout(h)
      if (!x.fout) h = setTimeout(() => setAan(false), x.ongedaan ? 10000 : 4000)
    }
    return () => {
      zetToast = null
      clearTimeout(h)
    }
  }, [])
  const weg = () => setAan(false)
  return (
    <div className={'toast' + (aan ? ' on' : '') + (m?.fout ? ' fout' : '')} role={m?.fout ? 'alert' : 'status'} aria-live={m?.fout ? 'assertive' : 'polite'}>
      <span>{m?.tekst}</span>
      {m?.ongedaan && (
        <button className="toastknop" disabled={bezig} onClick={async () => { setBezig(true); await m.ongedaan!(); weg() }}>Ongedaan maken</button>
      )}
      {m?.fout && <button className="toastknop" onClick={weg} aria-label="Melding sluiten">Sluiten</button>}
    </div>
  )
}

// Venster met titel, inhoud en knoppen (zoals de dialogen in de demo).
// Met "vuil" (er is tekst getypt) sluit het venster niet bij een klik ernaast, en vraagt het eerst of je tekst weg mag.
export function Venster(p: {
  titel: string
  children: ReactNode
  ok: string
  bezig?: boolean
  okUit?: boolean
  vuil?: boolean
  gevaar?: boolean
  opOk: () => void
  sluit: () => void
}) {
  const [vraag, setVraag] = useState(false)
  const probeer = () => (p.bezig ? undefined : p.vuil ? setVraag(true) : p.sluit())
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && probeer()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  })
  return (
    <div className="ov on" onClick={(e) => e.target === e.currentTarget && !p.vuil && !p.bezig && p.sluit()}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={p.titel}>
        <div className="hd">
          <h2>{p.titel}</h2>
          <button className="x" onClick={probeer} aria-label="Sluiten" disabled={p.bezig}>
            ×
          </button>
        </div>
        <div className="bd">{p.children}</div>
        {vraag ? (
          <div className="ft vraag">
            <span>Je tekst gaat verloren. Toch sluiten?</span>
            <button className="btn ghost" onClick={() => setVraag(false)}>Verder schrijven</button>
            <button className="btn" onClick={p.sluit}>Toch sluiten</button>
          </div>
        ) : (
          <div className="ft">
            <button className="btn ghost" onClick={probeer} disabled={p.bezig}>
              Annuleren
            </button>
            <button className={'btn' + (p.gevaar ? ' rood' : '')} onClick={p.opOk} disabled={p.bezig || p.okUit}>
              {p.ok}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// Een vraag vóór een ingrijpende actie (in plaats van het standaardvenster van de browser).
// Met "reden" kun je kort toelichten waarom (mag leeg, tenzij verplicht).
export function Vraag(p: {
  titel: string
  children: ReactNode
  ok: string
  reden?: 'mag' | 'moet'
  redenLabel?: string
  gevaar?: boolean
  opOk: (reden: string) => Promise<unknown> | void
  sluit: () => void
}) {
  const [reden, setReden] = useState('')
  const [bezig, setBezig] = useState(false)
  return (
    <Venster titel={p.titel} ok={p.ok} bezig={bezig} vuil={!!reden.trim()} gevaar={p.gevaar}
      okUit={p.reden === 'moet' && !reden.trim()}
      opOk={async () => { setBezig(true); await p.opOk(reden.trim()); setBezig(false) }} sluit={p.sluit}>
      <div style={{ marginTop: 0 }}>{p.children}</div>
      {p.reden && (
        <div className="fld" style={{ marginTop: 10 }}>
          <span>{p.redenLabel ?? (p.reden === 'moet' ? 'Waarom? (verplicht)' : 'Waarom? (mag leeg)')}</span>
          <textarea rows={2} value={reden} onChange={(e) => setReden(e.target.value)} />
        </div>
      )}
    </Venster>
  )
}

// Datum bij een mijlpaal of registratie: standaard vandaag, niet in de toekomst
export function DatumVeld({ waarde, zet, label = 'Datum', uitleg }: { waarde: string; zet: (d: string) => void; label?: string; uitleg?: string }) {
  return (
    <div className="fld" style={{ maxWidth: 240 }}>
      <span>{label}</span>
      <input type="date" max={vandaag()} value={waarde} onChange={(e) => zet(e.target.value)} />
      {uitleg && <span className="muted small" style={{ fontWeight: 400 }}>{uitleg}</span>}
    </div>
  )
}

// Datum voor de database: vandaag = null (dan wordt het tijdstip "nu")
export const naarDb = (d: string) => (!d || d === vandaag() ? null : d)

// Bevestiging bij definitief weghalen
export function Weghalen({ wat, opOk, sluit, extra }: { wat: string; opOk: () => void; sluit: () => void; extra?: ReactNode }) {
  return (
    <Venster titel={wat + ' verwijderen'} ok="Verwijderen" gevaar opOk={opOk} sluit={sluit}>
      <p style={{ marginTop: 0 }}>Weet je zeker dat je dit wilt verwijderen?</p>
      {extra}
      <p style={{ margin: 0 }}><b>Let op:</b> deze actie kan niet ongedaan worden gemaakt.</p>
    </Venster>
  )
}
