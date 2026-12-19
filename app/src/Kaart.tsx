import { useState } from 'react'
import { geslaagd, goOpen, type Module } from './lib/data'
import { onthoud } from './lib/route'
import { KAART, type Rij } from './lib/kwalificaties'
import type { ModuleStatus } from './lib/traject'

// Trajectkaart: welke modules tot welke kwalificatie leiden (figuur uit het trajectdocument).
// Met een status per module toont hij waar iemand staat; zonder status (uitlegpagina) is het alleen de figuur.
// Een kwalificatie staat pas op "behaald" als alle modules afgerond zijn; bij C, D en E betekent afgerond: PvB geslaagd.
// Is er iets nodig dat de site niet bijhoudt (PvB 4.5), dan nooit "behaald".

type Props = {
  traject: 'kader' | 'trainer'
  modules: Module[]
  status?: Map<string, ModuleStatus>
  opKies?: (code: string) => void
  inklapbaar?: boolean
  zonderKop?: boolean
}

type St = ModuleStatus['status'] | null

export default function Trajectkaart({ traject, modules, status, opKies, inklapbaar, zonderKop }: Props) {
  const [dicht, setDicht] = useState(() => !!inklapbaar && onthoud('kaart') === 'dicht')
  const kaart = KAART[traject]
  const mod = (c: string) => modules.find((m) => m.code === c)
  const st = (c: string): St => {
    const m = mod(c)
    return status && m ? status.get(m.id)?.status ?? 'niet_gestart' : null
  }
  const metStand = !!status

  function wissel() {
    const nu = !dicht
    setDicht(nu)
    onthoud('kaart', nu ? 'dicht' : 'open')
  }

  const rij = (r: Rij, i: number) => (
    <div className="krij" key={i}>
      <div className="kmods">
        {r.modules.map((c, j) => (
          <span key={c} style={{ display: 'contents' }}>
            {j > 0 && <span className="kplus" aria-hidden="true">+</span>}
            <Chip m={mod(c)} code={c} s={st(c)} s2={status && mod(c) ? status.get(mod(c)!.id) : undefined} opKies={opKies} />
          </span>
        ))}
      </div>
      <span className="kpijl" aria-hidden="true">→</span>
      <Kwal r={r} st={r.modules.map(st)} metStand={metStand} />
      {r.verbreding ? (
        <>
          <span className="kpijl" aria-hidden="true">→</span>
          <Verbreding r={r} st={r.modules.map(st)} e={st(r.verbreding.module)} m={mod(r.verbreding.module)} metStand={metStand} />
        </>
      ) : (
        <><span className="kleeg" /><span className="kleeg" /></>
      )}
    </div>
  )

  return (
    <div className="kaart" aria-label="Trajectkaart">
      {!zonderKop && <div className="kkop">
        <h3>{traject === 'kader' ? 'Van modules naar kwalificaties' : 'Van modules naar de kwalificatie trainer'}</h3>
        <a className="small" href={'#/uitleg/' + traject}>ⓘ Over dit traject</a>
        {inklapbaar && <button className="link small" style={{ marginLeft: 'auto' }} aria-expanded={!dicht} onClick={wissel}>{dicht ? 'Toon kaart' : 'Verberg kaart'}</button>}
      </div>}
      {!dicht && (
        <>
          <div className="kassen" aria-hidden="true"><span>Modules</span><span /><span>Kwalificatie</span><span /><span>{traject === 'kader' ? 'Verbreding' : ''}</span></div>
          {kaart.groep ? (
            <>
              <div className="kgroep">
                {kaart.groep.rijen.map((i) => rij(kaart.rijen[i], i))}
                <div className="kgroepnaam"><b>{kaart.groep.naam}</b> <span className="muted">{kaart.groep.tekst}</span></div>
              </div>
              {kaart.rijen.map((r, i) => (kaart.groep!.rijen.includes(i) ? null : rij(r, i)))}
            </>
          ) : (
            kaart.rijen.map(rij)
          )}
          {metStand && opKies && <p className="muted small" style={{ margin: '8px 0 0' }}>Klik op een module om ernaartoe te gaan.</p>}
        </>
      )}
    </div>
  )
}

const STAT: Record<ModuleStatus['status'], string> = {
  afgerond: 'afgerond',
  pvb_open: 'PvB open',
  bezig: 'mee bezig',
  niet_gestart: 'nog niet gestart',
  niet_vrijgegeven: 'nog niet vrijgegeven',
}

function statusTekst(m: Module | undefined, s: ModuleStatus | undefined): string {
  if (!s) return ''
  if (s.status === 'afgerond') return m?.pvb && m.afsluiting !== 'coach' ? '✓ ' + geslaagd(m) : '✓ afgerond'
  if (s.status === 'pvb_open') return m ? goOpen(m) : STAT.pvb_open
  if (s.status === 'bezig') return 'mee bezig · ' + s.procent + '%'
  return STAT[s.status]
}

function Chip({ m, code, s, s2, opKies }: { m: Module | undefined; code: string; s: St; s2: ModuleStatus | undefined; opKies?: (c: string) => void }) {
  const kl = 'kchip' + (s ? ' ks-' + s : '')
  const inhoud = (
    <>
      <span className="kcode">Module {code}</span>
      <span className="knaam">{m?.naam ?? code}</span>
      {s && <span className="kstat">{statusTekst(m, s2)}</span>}
    </>
  )
  const stijl = { borderLeftColor: `var(--${code})`, background: `var(--${code}b)` }
  return opKies ? (
    <button className={kl} style={stijl} onClick={() => opKies(code)}>{inhoud}</button>
  ) : (
    <span className={kl} style={stijl}>{inhoud}</span>
  )
}

function Kwal({ r, st, metStand }: { r: Rij; st: St[]; metStand: boolean }) {
  if (r.geenKwalificatie)
    return <div className="kkwal k-los"><span>{r.kwalificatie}</span><small>{r.geenKwalificatie}</small></div>
  if (!metStand)
    return <div className="kkwal"><span>{r.kwalificatie}</span>{r.ookNodig && <small>ook {r.ookNodig}</small>}</div>
  const n = st.length
  const af = st.filter((x) => x === 'afgerond').length
  const gestart = st.filter((x) => x && x !== 'niet_gestart' && x !== 'niet_vrijgegeven').length
  let kl = 'k-niet'
  let tekst = 'nog niet gestart'
  let titel: string | undefined
  if (af === n && r.ookNodig) {
    kl = 'k-klaar'
    tekst = 'modules klaar · ook ' + r.ookNodig + ' nodig'
    titel = r.ookNodig + ' staat nog niet in de site.'
  } else if (af === n) {
    kl = 'k-behaald'
    tekst = '✓ behaald'
  } else if (af === n - 1 && st.includes('pvb_open')) {
    kl = 'k-weg'
    tekst = 'go gegeven · PvB open'
  } else if (gestart > 0) {
    kl = 'k-weg'
    tekst = 'op weg · ' + af + ' van ' + n + ' afgerond'
  }
  return <div className={'kkwal ' + kl} title={titel}><span>{r.kwalificatie}</span><small>{tekst}</small></div>
}

function Verbreding({ r, st, e, m, metStand }: { r: Rij; st: St[]; e: St; m: Module | undefined; metStand: boolean }) {
  const v = r.verbreding!
  const basis = 'module ' + v.module + ' · ' + v.vereist
  if (!metStand) return <div className="kverb"><span>{v.naam}</span><small>{basis}</small></div>
  const lcKlaar = st.every((x) => x === 'afgerond')
  // Module E is dezelfde route voor Beoordelaar 4 en KS Beoordelaar 4; welke lijn het is, volgt uit de leercoachkwalificatie.
  let kl = 'k-niet'
  let tekst = basis
  if (e === 'afgerond' && lcKlaar) {
    kl = 'k-behaald'
    tekst = '✓ ' + (m?.pvb ? geslaagd(m) : 'behaald')
  } else if (e && e !== 'afgerond' && e !== 'niet_vrijgegeven' && e !== 'niet_gestart' && lcKlaar) {
    kl = 'k-weg'
    tekst = e === 'pvb_open' && m ? goOpen(m) : 'module ' + v.module + ' mee bezig'
  }
  return <div className={'kverb ' + kl}><span>{v.naam}</span><small>{tekst}</small></div>
}
