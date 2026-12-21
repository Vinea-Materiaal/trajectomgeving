import { useState } from 'react'
import { supabase } from './lib/supabase'
import { B4_STAPPEN, B4_UITLEG, dag, melding, vandaag, type Module } from './lib/data'
import type { ModuleStatus, TrajectData } from './lib/traject'
import { DatumVeld, Venster, Vraag, fout, naarDb, toast } from './onderdelen'
import { PvbStatus } from './Pvb'

// Korte stand van module E (Beoordelaar 4)
export function b4Tekst(data: TrajectData, s: ModuleStatus | undefined): string {
  const b = data.b4
  if (s?.status === 'afgerond') return s.mijlpaal_soort === 'go' ? 'PvB 4.7 geslaagd' : 'afgerond'
  if (s?.status === 'pvb_open') return 'Go PvB 4.7 open'
  if (!b) return 'nog niet vrijgegeven'
  const n = b.stappen.length
  return n < 4 ? 'stap ' + (n + 1) + ' van 4' : 'klaar voor de go'
}

// Module E: een opleider geeft hem vrij, daarna vier stappen in vaste volgorde, de go voor PvB 4.7 en de uitslag.
// Alles is terug te draaien door een opleider. Welke knoppen je ziet, komt uit de modulestatus.
export default function B4(p: { data: TrajectData; status: ModuleStatus | undefined; modules: Module[]; opnieuw: () => Promise<void> }) {
  const { data } = p
  const b = data.b4
  const a = p.status?.acties ?? []
  const klaar = p.status?.status === 'afgerond' || p.status?.status === 'pvb_open'
  const module = p.modules.find((m) => m.afsluiting === 'stappen')
  const [venster, setVenster] = useState<'vrij' | 'af' | 'stap' | null>(null)
  const [vraag, setVraag] = useState<'vrijgave' | 'stap' | null>(null)
  const [tekst, setTekst] = useState('')
  const [datum, setDatum] = useState(vandaag())
  const [bezig, setBezig] = useState(false)

  // Leercoach 4: module A én C afgerond of go
  const lc4 = ['A', 'C'].every((c) => data.status.get(p.modules.find((m) => m.code === c)?.id ?? '')?.status === 'afgerond')

  async function doe(f: () => PromiseLike<{ error: { message: string; code?: string } | null }>, ok: string, ongedaan?: () => Promise<void>) {
    setBezig(true)
    const { error } = await f()
    setBezig(false)
    if (error) return fout(melding(error))
    toast(ok, ongedaan ? { ongedaan } : undefined)
    setVenster(null)
    setVraag(null)
    setTekst('')
    p.opnieuw()
  }
  const id = data.deelname.id
  const open = (v: 'vrij' | 'af' | 'stap') => { setTekst(''); setDatum(vandaag()); setVenster(v) }
  const stapTerug = async () => {
    const { error } = await supabase!.rpc('trek_b4_stap_in', { p_deelname: id })
    if (error) return fout(melding(error))
    toast('Stap teruggedraaid')
    await p.opnieuw()
  }

  return (
    <div className="cls">
      <div className="lock" style={{ margin: '6px 0 10px' }}>
        Beoordelaar 4 werkt anders dan de andere modules: <b>een opleider geeft de module vrij</b>, daarna volgen vier stappen in vaste volgorde. Geen
        clusters. Voorwaarde voor Beoordelaar 4 (CWO): Leercoach 4. Voor KS Beoordelaar 4: ervaring met coachen.
        <span style={{ display: 'block', marginTop: 4 }}>Leercoach 4: <b>{lc4 ? 'behaald' : 'nog niet behaald'}</b></span>
      </div>
      {!b ? (
        <div className="stp cur">
          <span className="sn">!</span>
          <div style={{ flex: 1 }}>
            <b>Vrijgave door een opleider</b>
            <div className="muted small">Een opleider bepaalt of je klaar bent om aan module E te beginnen. Wil je beginnen? Bespreek het met een opleider.</div>
          </div>
          {a.includes('vrijgeven') ? <button className="btn sm" onClick={() => open('vrij')}>Vrijgeven</button> : <span className="pill p-off">nog niet vrijgegeven</span>}
        </div>
      ) : (
        <div className="stp done">
          <span className="sn">✓</span>
          <div style={{ flex: 1 }}>
            <b>Vrijgegeven</b>
            <div className="muted small">{dag(b.vrijgegeven_op)}{b.vrij ? ' · ' + b.vrij.naam : ''} · vanaf nu B4-iO</div>
          </div>
          {a.includes('vrijgave_intrekken') && (
            <button className="link small" disabled={bezig} onClick={() => setVraag('vrijgave')}>intrekken</button>
          )}
        </div>
      )}
      {B4_STAPPEN.map((t, i) => {
        const x = b?.stappen.find((s) => s.stap === i + 1)
        const huidig = !!b && !x && (b.stappen.length === i)
        const laatste = !!x && b!.stappen.length === i + 1
        return (
          <div className={'stp ' + (x ? 'done' : huidig ? 'cur' : 'off')} key={i}>
            <span className="sn">{x ? '✓' : i + 1}</span>
            <div style={{ flex: 1 }}>
              <b>{t}</b>
              <div className="muted small">{B4_UITLEG[i]}</div>
              {x && <div className="muted small">afgetekend {dag(x.afgetekend_op)}{x.door ? ' · ' + x.door.naam : ''}</div>}
            </div>
            {huidig && (a.includes('stap_aftekenen')
              ? <button className="btn sm ghost" disabled={bezig} onClick={() => open('stap')}>Aftekenen</button>
              : <span className="pill p-busy">bezig</span>)}
            {laatste && a.includes('stap_terug') && (
              <button className="link small" disabled={bezig} onClick={() => setVraag('stap')}>terugdraaien</button>
            )}
          </div>
        )
      })}
      {b && b.stappen.length === 4 && !klaar && (
        <div className="stp cur">
          <span className="sn">★</span>
          <div style={{ flex: 1 }}>
            <b>Go voor PvB 4.7</b>
            <div className="muted small">Portfolio voldoende beoordeeld én positief advies van de eindverantwoordelijke beoordelaar. Een opleider geeft de go; daarna PvB 4.7 aanvragen bij het CWO (bij KS Beoordelaar 4 niet) en zet een opleider de uitslag.</div>
          </div>
          {a.includes('b4_afronden') ? <button className="btn sm" onClick={() => open('af')}>Go geven</button> : <span className="pill p-go">bij de opleiders</span>}
        </div>
      )}
      {klaar && module && p.status!.mijlpaal_soort === 'go' && (
        <div className={'stp ' + (p.status!.status === 'afgerond' ? 'done' : 'cur')}>
          <span className="sn">★</span>
          <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <PvbStatus m={module} s={p.status!} naam={data.deelname.naam} opnieuw={p.opnieuw} />
          </div>
        </div>
      )}
      {klaar && p.status!.mijlpaal_soort !== 'go' && (
        <div className="stp done">
          <span className="sn">★</span>
          <div><b>Module E afgerond</b><div className="muted small">{dag(p.status!.afgerond_op!)}{p.status!.afgerond_door ? ' · ' + p.status!.afgerond_door : ''}</div></div>
        </div>
      )}
      {venster && (
        <Venster
          titel={venster === 'vrij' ? 'Module E vrijgeven' : venster === 'stap' ? 'Stap ' + ((b?.stappen.length ?? 0) + 1) + ' aftekenen' : 'Go geven voor PvB 4.7'}
          ok={venster === 'vrij' ? 'Vrijgeven' : venster === 'stap' ? 'Aftekenen' : 'Go geven'}
          bezig={bezig}
          vuil={!!tekst.trim()}
          sluit={() => setVenster(null)}
          opOk={() =>
            venster === 'vrij'
              ? doe(() => supabase!.rpc('geef_b4_vrij', { p_deelname: id, p_datum: naarDb(datum) }), 'Module E vrijgegeven')
              : venster === 'stap'
                ? doe(() => supabase!.rpc('teken_b4_stap', { p_deelname: id, p_stap: (b?.stappen.length ?? 0) + 1, p_datum: naarDb(datum) }), 'Stap afgetekend', stapTerug)
                : doe(() => supabase!.rpc('rond_b4_af', { p_deelname: id, p_toelichting: tekst.trim() || null, p_datum: naarDb(datum) }), 'Go gegeven: Go PvB 4.7 open')
          }
        >
          {venster === 'vrij' ? (
            <p style={{ marginTop: 0 }}>
              {data.deelname.naam} mag beginnen aan het traject naar Beoordelaar 4 en is vanaf nu B4-iO.
              {!lc4 && <> <b>Let op:</b> Leercoach 4 is nog niet behaald. Voor Beoordelaar 4 (CWO) is dat een voorwaarde, voor KS Beoordelaar 4 niet.</>}
            </p>
          ) : venster === 'stap' ? (
            <p style={{ marginTop: 0 }}><b>{B4_STAPPEN[b?.stappen.length ?? 0]}</b>: {B4_UITLEG[b?.stappen.length ?? 0]}</p>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>Alle vier stappen zijn afgetekend. Met de go kan PvB 4.7 worden aangevraagd bij het CWO (bij KS Beoordelaar 4 niet). Daarna zet een opleider de uitslag.</p>
              <div className="fld"><span>Toelichting</span><textarea rows={2} value={tekst} onChange={(e) => setTekst(e.target.value)} /></div>
            </>
          )}
          <DatumVeld waarde={datum} zet={setDatum} uitleg="Later ingevuld? Kies de dag waarop het gebeurde." />
        </Venster>
      )}
      {vraag && (
        <Vraag
          titel={vraag === 'vrijgave' ? 'Vrijgave van module E intrekken' : 'Stap terugdraaien'}
          ok={vraag === 'vrijgave' ? 'Intrekken' : 'Terugdraaien'}
          opOk={() => vraag === 'vrijgave'
            ? doe(() => supabase!.rpc('trek_b4_vrijgave_in', { p_deelname: id }), 'Vrijgave ingetrokken')
            : doe(() => supabase!.rpc('trek_b4_stap_in', { p_deelname: id }), 'Stap teruggedraaid')}
          sluit={() => setVraag(null)}
        >
          {vraag === 'vrijgave' ? <>Module E is dan niet meer vrijgegeven voor {data.deelname.naam}.</> : <>De laatst afgetekende stap vervalt.</>}
        </Vraag>
      )}
    </div>
  )
}
