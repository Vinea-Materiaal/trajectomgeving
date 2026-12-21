import { useState } from 'react'
import { supabase } from './lib/supabase'
import { dag, geslaagd, goOpen, melding, vandaag, type Module } from './lib/data'
import type { ModuleStatus } from './lib/traject'
import { DatumVeld, Venster, Vraag, fout, naarDb, toast } from './onderdelen'

// Na de go staat de PvB open. Een opleider of OiO zet de uitslag: geslaagd (module afgerond)
// of gezakt (reden verplicht; de go vervalt). Beide zijn terug te draaien. Bij de uitslag hoort een datum.
// Welke knoppen er staan, komt uit de modulestatus.
export function PvbStatus({ m, s, naam, opnieuw }: { m: Module; s: ModuleStatus; naam: string; opnieuw: () => Promise<void> | void }) {
  const [venster, setVenster] = useState<'geslaagd' | 'gezakt' | null>(null)
  const [vraag, setVraag] = useState<'terug' | 'intrekken' | null>(null)
  const [tekst, setTekst] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [bezig, setBezig] = useState(false)
  const a = s.acties

  async function zet() {
    if (!venster) return
    if (venster === 'gezakt' && !tekst.trim()) return toast('Schrijf kort waarom de PvB niet is gehaald')
    setBezig(true)
    const { error } = await supabase!.rpc('geef_pvb_uitslag', { p_mijlpaal: s.mijlpaal_id, p_uitslag: venster, p_toelichting: tekst.trim() || null, p_datum: naarDb(datum) })
    setBezig(false)
    if (error) return fout(melding(error))
    toast(venster === 'geslaagd' ? geslaagd(m) + ': module ' + m.code + ' afgerond' : 'Uitslag gezet: de go is vervallen')
    setVenster(null)
    setTekst('')
    opnieuw()
  }
  async function doeVraag(reden: string) {
    const { error } = vraag === 'terug'
      ? await supabase!.rpc('trek_uitslag_in', { p_mijlpaal: s.mijlpaal_id })
      : await supabase!.rpc('trek_mijlpaal_in', { p_mijlpaal: s.mijlpaal_id, p_toelichting: reden || null })
    if (error) return fout(melding(error))
    toast(vraag === 'terug' ? 'Uitslag teruggedraaid' : 'Go ingetrokken')
    setVraag(null)
    opnieuw()
  }

  return (
    <>
      {s.status === 'pvb_open' ? (
        <>
          <span className="pill p-pvb">{goOpen(m)}</span>
          <span className="dt">go {dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
          {a.includes('uitslag') ? (
            <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              <button className="btn sm ghost" onClick={() => { setTekst(''); setDatum(vandaag()); setVenster('geslaagd') }}>Geslaagd</button>
              <button className="btn sm ghost" onClick={() => { setTekst(''); setDatum(vandaag()); setVenster('gezakt') }}>Gezakt</button>
            </span>
          ) : (
            <span className="muted small">uitslag door een opleider</span>
          )}
          {a.includes('intrekken') && <button className="link small" style={{ padding: 0 }} onClick={() => setVraag('intrekken')}>go intrekken</button>}
        </>
      ) : (
        <>
          <span className="pill p-done">✓ {geslaagd(m)}</span>
          <span className="dt">{dag(s.afgerond_op!)}{s.afgerond_door ? ' · ' + s.afgerond_door : ''}</span>
          {a.includes('uitslag_terug') && <button className="link small" style={{ padding: 0 }} onClick={() => setVraag('terug')}>uitslag terugdraaien</button>}
        </>
      )}
      {venster && (
        <Venster
          titel={(m.pvb ?? 'PvB') + (venster === 'geslaagd' ? ' geslaagd' : ' niet gehaald')}
          ok={venster === 'geslaagd' ? 'Geslaagd' : 'Gezakt'}
          bezig={bezig}
          vuil={!!tekst.trim()}
          okUit={venster === 'gezakt' && !tekst.trim()}
          opOk={zet}
          sluit={() => setVenster(null)}
        >
          <p style={{ marginTop: 0 }}>
            {venster === 'geslaagd'
              ? <>{naam} heeft <b>{m.pvb}</b> gehaald. Module {m.code} ({m.naam}) is daarmee afgerond.</>
              : <>{naam} heeft <b>{m.pvb}</b> niet gehaald. De go vervalt en de stand van module {m.code} gaat weer open. Een opleider kan later opnieuw een go geven.</>}
          </p>
          <div className="fld">
            <span>{venster === 'gezakt' ? 'Waarom niet gehaald? (verplicht, zichtbaar op de tijdlijn)' : 'Toelichting (mag leeg)'}</span>
            <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder={venster === 'gezakt' ? 'Bijv. wat de beoordelaar nog niet zag' : ''} />
          </div>
          <DatumVeld label="Datum van de PvB-uitslag" waarde={datum} zet={setDatum} />
        </Venster>
      )}
      {vraag && (
        <Vraag
          titel={vraag === 'terug' ? 'Uitslag terugdraaien' : 'Go intrekken'}
          ok={vraag === 'terug' ? 'Terugdraaien' : 'Intrekken'}
          reden={vraag === 'intrekken' ? 'mag' : undefined}
          opOk={doeVraag}
          sluit={() => setVraag(null)}
        >
          {vraag === 'terug'
            ? <>De uitslag "geslaagd" voor <b>{m.pvb}</b> vervalt; de PvB staat dan weer open.</>
            : <>De go voor <b>{m.pvb}</b> vervalt. Hij blijft zichtbaar op de tijdlijn, en de stand van de clusters gaat weer open.</>}
        </Vraag>
      )}
    </>
  )
}
