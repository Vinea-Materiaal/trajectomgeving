import { useState } from 'react'
import { supabase } from './lib/supabase'
import { B4_STAPPEN, B4_UITLEG, dag, melding, type Ik, type Module, type Weergave } from './lib/data'
import type { TrajectData } from './lib/traject'
import { Venster, toast } from './onderdelen'

// Korte stand van het B4-traject, zoals in de demo
export function b4Tekst(data: TrajectData, afgerond: boolean): string {
  const b = data.b4
  if (afgerond) return 'afgerond'
  if (!b) return 'niet aangemeld'
  if (!b.start_go_op) return 'wacht op start-go'
  const n = b.stappen.length
  return n < 4 ? 'stap ' + (n + 1) + ' van 4' : 'klaar voor afronding'
}

// Beoordelaar 4 (module E): aanmelden, start-go, vier stappen in vaste volgorde, afronden.
export default function B4(p: { data: TrajectData; ik: Ik; weergave: Weergave; module: Module; modules: Module[]; laden: () => Promise<void> }) {
  const { data } = p
  const b = data.b4
  const zelf = data.deelname.profiel_id === p.ik.id
  const op = p.weergave === 'staf'
  const klaar = data.mijlpalen.find((x) => x.module_id === p.module.id)
  const [venster, setVenster] = useState<'start' | 'af' | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)

  // Leercoach 4: module A én C afgerond of go
  const lc4 = ['A', 'C'].every((c) => data.mijlpalen.some((x) => x.module_id === p.modules.find((m) => m.code === c)?.id))

  async function doe(f: () => PromiseLike<{ error: { message: string; code?: string } | null }>, ok: string) {
    setBezig(true)
    const { error } = await f()
    setBezig(false)
    if (error) return toast(melding(error))
    toast(ok)
    setVenster(null)
    setTekst('')
    p.laden()
  }

  const kop = (
    <div className="lock" style={{ margin: '6px 0 10px' }}>
      Beoordelaar 4 werkt anders dan de andere modules: <b>eerst aanmelden en een start-go van de opleiders</b>, daarna vier stappen in vaste
      volgorde. Geen weekfocus en geen clusters. Voorwaarde voor Beoordelaar 4 (CWO): Leercoach 4. Voor KS Beoordelaar 4: ervaring met coachen.
      Aanmelden vóór het voorseizoen.
      <span style={{ display: 'block', marginTop: 4 }}>
        Leercoach 4: <b>{lc4 ? 'behaald' : 'nog niet behaald'}</b>
      </span>
    </div>
  )

  if (!b)
    return (
      <div className="cls">
        {kop}
        {zelf ? (
          <button className="btn" disabled={bezig} onClick={() => doe(() => supabase!.rpc('meld_aan_b4'), 'Aangemeld, de opleiders beslissen over de start')}>
            Aanmelden voor het B4-traject
          </button>
        ) : (
          <p className="muted small">Nog niet aangemeld.</p>
        )}
      </div>
    )

  const huidig = b.start_go_op ? (b.stappen.length < 4 ? b.stappen.length : -1) : null
  return (
    <div className="cls">
      {kop}
      <div className="stp done">
        <span className="sn">✓</span>
        <div>
          <b>Aangemeld</b>
          <div className="muted small">{dag(b.aangemeld_op)}</div>
        </div>
      </div>
      {!b.start_go_op ? (
        <>
          <div className="stp cur">
            <span className="sn">!</span>
            <div style={{ flex: 1 }}>
              <b>Start-go van de opleiders</b>
              <div className="muted small">De opleiders bepalen of je klaar bent om te beginnen.</div>
            </div>
            {op ? <button className="btn sm" onClick={() => setVenster('start')}>Start-go geven</button> : <span className="pill p-busy">wacht op opleiders</span>}
          </div>
          {B4_STAPPEN.map((t, i) => (
            <div className="stp off" key={i}>
              <span className="sn">{i + 1}</span>
              <div>
                <b>{t}</b>
                <div className="muted small">{B4_UITLEG[i]}</div>
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="stp done">
            <span className="sn">✓</span>
            <div>
              <b>Start-go gegeven</b>
              <div className="muted small">
                {dag(b.start_go_op)}
                {b.start ? ' · ' + b.start.naam : ''} · vanaf nu B4-iO
              </div>
            </div>
          </div>
          {B4_STAPPEN.map((t, i) => {
            const x = b.stappen.find((s) => s.stap === i + 1)
            const st = x ? 'done' : i === huidig ? 'cur' : 'off'
            return (
              <div className={'stp ' + st} key={i}>
                <span className="sn">{x ? '✓' : i + 1}</span>
                <div style={{ flex: 1 }}>
                  <b>{t}</b>
                  <div className="muted small">{B4_UITLEG[i]}</div>
                  {x && (
                    <div className="muted small">
                      afgetekend {dag(x.afgetekend_op)}
                      {x.door ? ' · ' + x.door.naam : ''}
                    </div>
                  )}
                </div>
                {i === huidig &&
                  (op ? (
                    <button className="btn sm ghost" disabled={bezig}
                      onClick={() => doe(() => supabase!.rpc('teken_b4_stap', { p_deelname: data.deelname.id, p_stap: i + 1 }), 'Stap afgetekend')}>
                      Aftekenen
                    </button>
                  ) : (
                    <span className="pill p-busy">bezig</span>
                  ))}
              </div>
            )
          })}
          {huidig === -1 && !klaar && (
            <div className="stp cur">
              <span className="sn">★</span>
              <div style={{ flex: 1 }}>
                <b>Afronden</b>
                <div className="muted small">
                  Portfolio voldoende beoordeeld én positief advies van de eindverantwoordelijke beoordelaar. Daarna PvB 4.7 aanvragen bij het CWO (bij KS
                  Beoordelaar 4 niet).
                </div>
              </div>
              {op ? <button className="btn sm" onClick={() => setVenster('af')}>Afronden</button> : <span className="pill p-go">bij de opleiders</span>}
            </div>
          )}
          {klaar && (
            <div className="stp done">
              <span className="sn">★</span>
              <div>
                <b>B4-traject afgerond</b>
                <div className="muted small">
                  {dag(klaar.op)}
                  {klaar.door_p ? ' · ' + klaar.door_p.naam : ''}
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {venster && (
        <Venster
          titel={venster === 'start' ? 'Start-go B4-traject' : 'B4-traject afronden'}
          ok={venster === 'start' ? 'Start-go geven' : 'Afronden'}
          bezig={bezig}
          sluit={() => setVenster(null)}
          opOk={() =>
            venster === 'start'
              ? doe(() => supabase!.rpc('geef_b4_startgo', { p_deelname: data.deelname.id }), 'Start-go gegeven')
              : doe(() => supabase!.rpc('rond_b4_af', { p_deelname: data.deelname.id, p_toelichting: tekst.trim() || null }), 'B4-traject afgerond')
          }
        >
          {venster === 'start' ? (
            <p style={{ marginTop: 0 }}>
              {data.deelname.naam} mag beginnen aan het traject naar Beoordelaar 4 en is vanaf nu B4-iO.
              {!lc4 && (
                <>
                  {' '}
                  <b>Let op:</b> Leercoach 4 is nog niet behaald. Voor Beoordelaar 4 (CWO) is dat een voorwaarde, voor KS Beoordelaar 4 niet.
                </>
              )}
            </p>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>Alle vier stappen zijn afgetekend. Daarna kan PvB 4.7 worden aangevraagd bij het CWO (bij KS Beoordelaar 4 niet).</p>
              <div className="fld">
                <span>Toelichting</span>
                <textarea rows={2} value={tekst} onChange={(e) => setTekst(e.target.value)} />
              </div>
            </>
          )}
        </Venster>
      )}
    </div>
  )
}
