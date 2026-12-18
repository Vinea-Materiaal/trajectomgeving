import { useState } from 'react'
import { supabase } from './lib/supabase'
import { dag, geslaagd, goOpen, melding, type Module } from './lib/data'
import type { ModuleStatus } from './lib/traject'
import { Venster, toast } from './onderdelen'

// Na de go staat de PvB open. Een opleider of OiO zet de uitslag: geslaagd (module afgerond)
// of gezakt (reden verplicht; daarna kan er opnieuw een go-gesprek worden aangevraagd).
// Welke knoppen er staan, komt uit de modulestatus.
export function PvbStatus({ m, s, naam, opnieuw }: { m: Module; s: ModuleStatus; naam: string; opnieuw: () => Promise<void> | void }) {
  const [venster, setVenster] = useState<'geslaagd' | 'gezakt' | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const a = s.acties

  async function zet() {
    if (!venster) return
    if (venster === 'gezakt' && !tekst.trim()) return toast('Schrijf kort waarom de PvB niet is gehaald')
    setBezig(true)
    const { error } = await supabase!.rpc('geef_pvb_uitslag', { p_mijlpaal: s.mijlpaal_id, p_uitslag: venster, p_toelichting: tekst.trim() || null })
    setBezig(false)
    if (error) return toast(melding(error))
    toast(venster === 'geslaagd' ? geslaagd(m) + ': module ' + m.code + ' afgerond' : 'Uitslag gezet: er kan opnieuw een go-gesprek worden aangevraagd')
    setVenster(null)
    setTekst('')
    opnieuw()
  }
  async function terug() {
    if (!window.confirm('De uitslag "geslaagd" terugdraaien? De PvB staat dan weer open.')) return
    const { error } = await supabase!.rpc('trek_uitslag_in', { p_mijlpaal: s.mijlpaal_id })
    if (error) return toast(melding(error))
    toast('Uitslag teruggedraaid')
    opnieuw()
  }
  async function intrekken() {
    if (!window.confirm('De go intrekken? Hij blijft zichtbaar op de tijdlijn.')) return
    const { error } = await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: s.mijlpaal_id })
    if (error) return toast(melding(error))
    toast('Go ingetrokken')
    opnieuw()
  }

  return (
    <>
      {s.status === 'pvb_open' ? (
        <>
          <span className="pill p-go">{goOpen(m)}</span>
          <span className="dt">go {dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
          {a.includes('uitslag') ? (
            <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              <button className="btn sm" onClick={() => { setTekst(''); setVenster('geslaagd') }}>Geslaagd</button>
              <button className="btn sm ghost" onClick={() => { setTekst(''); setVenster('gezakt') }}>Gezakt</button>
            </span>
          ) : (
            <span className="muted small">uitslag door een opleider</span>
          )}
          {a.includes('intrekken') && <button className="link small" style={{ padding: 0 }} onClick={intrekken}>go intrekken</button>}
        </>
      ) : (
        <>
          <span className="pill p-done">✓ {geslaagd(m)}</span>
          <span className="dt">{dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
          {a.includes('uitslag_terug') && <button className="link small" style={{ padding: 0 }} onClick={terug}>uitslag terugdraaien</button>}
        </>
      )}
      {venster && (
        <Venster
          titel={(m.pvb ?? 'PvB') + (venster === 'geslaagd' ? ' geslaagd' : ' niet gehaald')}
          ok={venster === 'geslaagd' ? 'Geslaagd' : 'Gezakt'}
          bezig={bezig}
          okUit={venster === 'gezakt' && !tekst.trim()}
          opOk={zet}
          sluit={() => setVenster(null)}
        >
          <p style={{ marginTop: 0 }}>
            {venster === 'geslaagd'
              ? <>{naam} heeft <b>{m.pvb}</b> gehaald. Module {m.code} ({m.naam}) is daarmee afgerond.</>
              : <>{naam} heeft <b>{m.pvb}</b> niet gehaald. De go vervalt en module {m.code} staat weer op "mee bezig". Daarna kan er opnieuw een go-gesprek worden aangevraagd.</>}
          </p>
          <div className="fld">
            <span>{venster === 'gezakt' ? 'Waarom niet gehaald? (verplicht, zichtbaar op de tijdlijn)' : 'Toelichting (mag leeg)'}</span>
            <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder={venster === 'gezakt' ? 'Bijv. wat de beoordelaar nog niet zag' : ''} />
          </div>
        </Venster>
      )}
    </>
  )
}
