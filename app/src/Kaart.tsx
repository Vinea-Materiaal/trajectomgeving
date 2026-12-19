import { useState, type CSSProperties, type ReactNode } from 'react'
import type { Module } from './lib/data'
import { onthoud } from './lib/route'
import { KAART, type Rij } from './lib/kwalificaties'
import type { ModuleStatus } from './lib/traject'

// Trajectkaart: welke modules tot welke kwalificatie leiden (figuur uit het trajectdocument).
// De modules tonen geen voortgang (die staat bij de modules zelf). Een kwalificatie staat op
// "nog niet gestart", "op weg" of "behaald". Behaald: alle modules afgerond (bij C, D en E: PvB geslaagd).
// Is er iets nodig dat de site niet bijhoudt (PvB 4.5 voor Leercoach 4), dan nooit "behaald".
// Zonder status (uitlegpagina) is het alleen de figuur.

type Props = {
  traject: 'kader' | 'trainer'
  modules: Module[]
  status?: Map<string, ModuleStatus>
  opKies?: (code: string) => void
  // Met een kop die de kaart in- en uitklapt; standaard dicht
  inklapbaar?: boolean
}

type St = ModuleStatus['status'] | null
type Stand = 'niet' | 'weg' | 'behaald'
const STAND: Record<Stand, string> = { niet: 'nog niet gestart', weg: 'op weg', behaald: '✓ behaald' }
const gestart = (x: St) => !!x && x !== 'niet_gestart' && x !== 'niet_vrijgegeven'

export default function Trajectkaart({ traject, modules, status, opKies, inklapbaar }: Props) {
  const [open, setOpen] = useState(() => !inklapbaar || onthoud('kaart') === 'open')
  const kaart = KAART[traject]
  const titel = traject === 'kader' ? 'Van modules naar kwalificaties' : 'Van modules naar de kwalificatie trainer'
  const mod = (c: string) => modules.find((m) => m.code === c)
  const st = (c: string): St => {
    const m = mod(c)
    return status && m ? status.get(m.id)?.status ?? 'niet_gestart' : null
  }
  const metStand = !!status

  function wissel() {
    setOpen(!open)
    onthoud('kaart', open ? 'dicht' : 'open')
  }

  // Alles in één raster, zodat de kolommen netjes onder elkaar staan en het HI-kader alleen
  // modules en kwalificaties omvat (de verbreding staat erbuiten, met een pijl vanuit Leercoach 4).
  const cel = (rij: number, kol: string, inhoud: ReactNode, key: string, eind = false, extra?: CSSProperties) => (
    <div key={key} className={'kcel' + (eind ? ' keind' : '')} style={{ gridRow: rij, gridColumn: kol, ...extra }}>{inhoud}</div>
  )
  const items: ReactNode[] = []
  let r = 2 // rij 1 zijn de kopjes
  const g = kaart.groep
  let kaderVan = 0
  kaart.rijen.forEach((rij, i) => {
    if (g && i === g.rijen[0]) kaderVan = r
    items.push(cel(r, '1', <Mods r={rij} mod={mod} opKies={opKies} />, 'm' + i, !rij.kwalificatie))
    if (rij.kwalificatie) {
      items.push(cel(r, '2', <span className="kpijl" aria-hidden="true">→</span>, 'p' + i))
      items.push(cel(r, '3', <Kwal r={rij} st={rij.modules.map(st)} metStand={metStand} />, 'k' + i, !rij.verbreding))
    }
    if (rij.verbreding) {
      items.push(cel(r, '4', <span className="kpijl" aria-hidden="true">→</span>, 'q' + i))
      items.push(cel(r, '5', <Verbreding r={rij} st={rij.modules.map(st)} e={st(rij.verbreding.module)} metStand={metStand} />, 'v' + i, true))
    }
    r++
    if (g && i === g.rijen[g.rijen.length - 1]) {
      items.push(cel(r, '1 / 4', <div className="kgroepnaam"><b>{g.naam}</b> <span>{g.tekst}</span></div>, 'gn'))
      items.push(<div key="kader" className="kframe" aria-hidden="true" style={{ gridRow: kaderVan + ' / ' + (r + 1), gridColumn: '1 / 4' }} />)
      r++
    }
  })

  const raster = (
    <div className={'kgrid' + (kaart.verbreding ? '' : ' k3')}>
      <div className="kas" style={{ gridRow: 1, gridColumn: '1' }}>Modules</div>
      <div className="kas" style={{ gridRow: 1, gridColumn: '3' }}>Kwalificatie</div>
      {kaart.verbreding && <div className="kas" style={{ gridRow: 1, gridColumn: '5' }}>Verbreding</div>}
      {items}
    </div>
  )

  if (!inklapbaar) return <div className="kaart">{raster}</div>
  return (
    <div className="kaart">
      <button className="kkop" aria-expanded={open} onClick={wissel}>
        <span className="kplusknop" aria-hidden="true">{open ? '−' : '+'}</span>
        <h3>{titel}</h3>
      </button>
      {open && (
        <>
          {raster}
          {metStand && opKies && <p className="muted small" style={{ margin: '10px 0 0' }}>Klik op een module om ernaartoe te gaan.</p>}
        </>
      )}
    </div>
  )
}

function Mods({ r, mod, opKies }: { r: Rij; mod: (c: string) => Module | undefined; opKies?: (c: string) => void }) {
  return (
    <div className="kmods">
      {r.modules.map((c, j) => (
        <span key={c} style={{ display: 'contents' }}>
          {j > 0 && <span className="kplus" aria-hidden="true">+</span>}
          <Chip m={mod(c)} code={c} opKies={opKies} />
        </span>
      ))}
    </div>
  )
}

function Chip({ m, code, opKies }: { m: Module | undefined; code: string; opKies?: (c: string) => void }) {
  const inhoud = (
    <>
      <span className="kcode">Module {code}</span>
      <span className="knaam">{m?.naam ?? code}</span>
    </>
  )
  const stijl = { borderLeftColor: `var(--${code})`, background: `var(--${code}b)` }
  return opKies ? (
    <button className="kchip" style={stijl} onClick={() => opKies(code)}>{inhoud}</button>
  ) : (
    <span className="kchip" style={stijl}>{inhoud}</span>
  )
}

function Kwal({ r, st, metStand }: { r: Rij; st: St[]; metStand: boolean }) {
  if (!metStand) return <div className="kkwal"><span>{r.kwalificatie}</span></div>
  const s: Stand = st.every((x) => x === 'afgerond') && !r.ookNodig ? 'behaald' : st.some(gestart) ? 'weg' : 'niet'
  const titel = r.ookNodig ? 'Voor ' + r.kwalificatie + ' is ook ' + r.ookNodig + ' nodig; die staat niet in de site.' : undefined
  return <div className={'kkwal k-' + s} title={titel}><span>{r.kwalificatie}</span><small>{STAND[s]}</small></div>
}

function Verbreding({ r, st, e, metStand }: { r: Rij; st: St[]; e: St; metStand: boolean }) {
  const v = r.verbreding!
  if (!metStand) return <div className="kverb"><span>{v.naam}</span><small>module {v.module} · {v.vereist}</small></div>
  // Module E is dezelfde route voor Beoordelaar 4 en KS Beoordelaar 4; hij telt bij de lijn waarvan de leercoachmodules af zijn.
  const lijn = st.every((x) => x === 'afgerond')
  const s: Stand = lijn && e === 'afgerond' ? 'behaald' : lijn && gestart(e) ? 'weg' : 'niet'
  return <div className={'kverb k-' + s} title={'Module ' + v.module + ' · ' + v.vereist}><span>{v.naam}</span><small>{STAND[s]}</small></div>
}
