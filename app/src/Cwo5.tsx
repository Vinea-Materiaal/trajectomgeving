import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './lib/supabase'
import { dag, initialen, isStaf, melding, vandaag, type Ik } from './lib/data'
import { afgetekend, externOk, status, useLogboek, type Dagdeel, type Logboek } from './lib/cwo5'
import { ga } from './lib/route'
import { DatumVeld, Venster, Vraag, Weghalen, fout, naarDb, toast } from './onderdelen'
import { PersoonTrajecten, TerugNaarDeelnemers } from './PersoonTrajecten'

// CWO C-logboek (voorheen CWO V). Een eigen traject: ook wie geen TiO is, kan eraan beginnen.
// De zeiler kiest per dagdeel de trainer die het gaf; die trainer (of een opleider) tekent af.

// Balk met 12 dagdelen intern en 4 blokken extern, zoals in de demo
export function Ubar({ l }: { l: Logboek }) {
  const a = afgetekend(l)
  const w = l.dagdelen.length - a
  const ex = externOk(l)
  return (
    <>
      <div className="ubar" aria-label={`${a * 3} van 36 uur intern afgetekend`}>
        {Array.from({ length: 12 }, (_, i) => <i key={i} className={i < a ? 'd' : i < a + w ? 'w' : ''} />)}
        <i className="gap" />
        {Array.from({ length: 4 }, (_, i) => <i key={'e' + i} className={ex ? 'e' : l.intern_akkoord_op ? 'ex' : ''} />)}
      </div>
      <div className="muted small" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Intern · 36 uur (12 dagdelen)</span>
        <span>Extern · 12 uur</span>
      </div>
    </>
  )
}

type Persoon = { id: string; naam: string }

// Trainers en opleiders die een dagdeel gegeven kunnen hebben
function useTrainers(zonder: string) {
  const [lijst, setLijst] = useState<Persoon[]>([])
  useEffect(() => {
    supabase
      ?.from('rollen')
      .select('profiel_id, profielen(naam, actief)')
      .in('rol', ['trainer', 'opleider', 'oio'])
      .then(({ data }) => {
        const l = ((data ?? []) as unknown as { profiel_id: string; profielen: { naam: string; actief: boolean } | null }[])
          .filter((x) => x.profiel_id !== zonder && x.profielen?.actief !== false)
          .map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' }))
        setLijst([...new Map(l.map((x) => [x.id, x])).values()].sort((a, b) => a.naam.localeCompare(b.naam)))
      })
  }, [zonder])
  return lijst
}

// Losse pagina: #/cwo5 (eigen logboek) of #/cwo5/<id>
export function Cwo5Pagina({ ik, logboekId }: { ik: Ik; logboekId: string | null }) {
  const sleutel = logboekId ? { id: logboekId } : { profiel: ik.id }
  const { logboek, fout, laden } = useLogboek(sleutel)
  const [tab, setTab] = useState<'cwo' | 'tl'>('cwo')
  const terug = isStaf(ik) && logboekId ? <TerugNaarDeelnemers groep="cwo" /> : null
  if (fout) return <>{terug}<p className="melding">{fout}</p></>
  if (logboek === undefined) return <p className="muted">Laden…</p>
  if (logboek === null)
    return (
      <>
        {terug}
        {logboekId ? (
          <div className="card">Dit logboek kun je niet inzien.</div>
        ) : (
          <Openen ik={ik} voor={null} klaar={laden} />
        )}
      </>
    )
  const zelf = logboek.profiel_id === ik.id
  const naam = logboek.eigenaar?.naam ?? 'Onbekend'
  return (
    <>
      {terug}
      {!zelf && <PersoonTrajecten profiel={logboek.profiel_id} actief="cwo" />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
        <span className="av alt" style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(naam)}</span>
        <div>
          <h1 style={{ fontSize: 30 }}>{zelf ? 'Mijn CWO C-logboek' : naam}</h1>
          <div className="muted small">CWO C-traject (voorheen CWO V) · los van het traject van een trainer</div>
        </div>
        <span style={{ marginLeft: 'auto' }}><span className="pill prof-t">Profiel: CWO C</span></span>
      </div>
      <div className="lock" style={{ margin: '12px 0 0' }}>
        Iedereen kan aan CWO C beginnen, ook wie geen trainer in opleiding is. Wordt {zelf ? 'je' : naam.split(' ')[0]} later TiO, dan telt dit logboek mee
        voor module A (eigen vaardigheid).
      </div>
      <div className="tabs">
        <button className={tab === 'cwo' ? 'on' : ''} onClick={() => setTab('cwo')}>CWO C-logboek</button>
        <button className={tab === 'tl' ? 'on' : ''} onClick={() => setTab('tl')}>Tijdlijn</button>
      </div>
      {tab === 'cwo' ? <LogboekScherm l={logboek} ik={ik} laden={laden} /> : <Cwo5Tijdlijn logboekId={logboek.id} />}
    </>
  )
}

type CwoRegel = { op: string; wie: string; tekst: string; mijlpaal: boolean }

export function Cwo5Tijdlijn({ logboekId }: { logboekId: string }) {
  const [regels, setRegels] = useState<CwoRegel[] | null>(null)
  useEffect(() => {
    supabase?.rpc('cwo5_tijdlijn', { p_logboek: logboekId }).then(({ data }) => setRegels((data ?? []) as CwoRegel[]))
  }, [logboekId])
  if (!regels) return <p className="muted">Laden…</p>
  if (!regels.length) return <p className="muted">Nog niets op de tijdlijn.</p>
  return (
    <div className="tl">
      {regels.map((e, i) => (
        <div className={'tli' + (e.mijlpaal ? ' m' : '')} key={i}>
          <div className="muted small">{dag(e.op)} · {e.wie}</div>
          <div>{e.tekst}</div>
        </div>
      ))}
    </div>
  )
}

// Logboek openen: voor jezelf, of (trainer of opleider) voor een zeiler.
// Een verantwoordelijk opleider kies je pas bij de afronding (akkoord op de 36 uur intern).
// Een trainer (I4) heeft CWO C al: voor hem gaat het om doortrainen in een nieuwe sectie.
export function Openen({ ik, voor, klaar, naOpenen }: { ik: Ik; voor: Persoon | null; klaar: () => Promise<void>; naOpenen?: (id: string) => void }) {
  const [bezig, setBezig] = useState(false)
  const nieuweSectie = !voor && (ik.trainer || ik.opleider)
  async function open() {
    setBezig(true)
    const { data, error } = await supabase!.rpc('open_cwo5_logboek', { p_profiel: voor?.id ?? null })
    setBezig(false)
    if (error) return fout(melding(error))
    toast('CWO C-logboek geopend')
    await klaar()
    naOpenen?.(data as string)
  }
  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <h3>{voor ? 'CWO C-logboek openen voor ' + voor.naam : nieuweSectie ? 'CWO C-traject openen voor een nieuwe sectie' : 'CWO C-logboek openen'}</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        {nieuweSectie
          ? 'Als trainer (I4) heb je CWO C al. Ga je doortrainen in een nieuwe sectie, open dan hier je logboek. Je volgt één CWO C-traject tegelijk. '
          : ''}
        Het logboek doortrainen: 36 uur intern in 12 dagdelen van 3 uur, daarna 12 uur externe training. Per dagdeel vul je de leervraag in en kies je de
        trainer die het gaf; die tekent af. De verantwoordelijk opleider komt pas bij de afronding.
      </p>
      <button className="btn" disabled={bezig} onClick={open}>{nieuweSectie ? 'Logboek openen voor een nieuwe sectie' : 'Logboek openen'}</button>
    </div>
  )
}

// Trainer of opleider: een logboek openen voor iemand die er nog geen heeft
export function OpenenVoor({ ik }: { ik: Ik }) {
  const [mensen, setMensen] = useState<Persoon[]>([])
  const [keuze, setKeuze] = useState('')
  useEffect(() => {
    const db = supabase
    if (!db) return
    ;(async () => {
      const [p, l] = await Promise.all([
        ik.opleider ? db.from('profielen').select('id, naam').eq('actief', true) : db.from('deelnames').select('id:profiel_id, profielen!inner(naam, actief)').eq('traject_id', 'trainer').eq('profielen.actief', true),
        db.from('cwo5_logboeken').select('profiel_id'),
      ])
      const met = new Set(((l.data ?? []) as { profiel_id: string }[]).map((x) => x.profiel_id))
      const rijen = ((p.data ?? []) as unknown as { id: string; naam?: string; profielen?: { naam: string } | null }[])
        .map((x) => ({ id: x.id, naam: x.naam ?? x.profielen?.naam ?? 'Onbekend' }))
        .filter((x) => x.id !== ik.id && !met.has(x.id))
      setMensen(rijen.sort((a, b) => a.naam.localeCompare(b.naam)))
    })()
  }, [ik.id, ik.opleider])
  const gekozen = mensen.find((m) => m.id === keuze) ?? null
  if (!mensen.length) return null
  return (
    <div style={{ marginTop: 14 }}>
      <div className="inl" style={{ maxWidth: 640, marginBottom: 8 }}>
        <select value={keuze} onChange={(e) => setKeuze(e.target.value)} aria-label="Logboek openen voor">
          <option value="">Logboek openen voor iemand anders…</option>
          {mensen.map((m) => <option key={m.id} value={m.id}>{m.naam}</option>)}
        </select>
      </div>
      {gekozen && <Openen ik={ik} voor={gekozen} klaar={async () => setKeuze('')} naOpenen={(id) => ga('/cwo5/' + id)} />}
    </div>
  )
}

// Het logboek zelf (ook gebruikt in het traject van de TiO)
export function LogboekScherm({ l, ik, laden, opMijlpaal }: { l: Logboek; ik: Ik; laden: () => Promise<void>; opMijlpaal?: () => void }) {
  const zelf = l.profiel_id === ik.id
  const op = ik.opleider
  const a = afgetekend(l)
  const open = !l.intern_akkoord_op
  const magInvullen = open && (zelf || op || ik.trainer)
  const [bewerk, setBewerk] = useState<Dagdeel | null>(null)
  const [aftekenen, setAftekenen] = useState<Dagdeel | null>(null)
  const [opm, setOpm] = useState('')
  const [venster, setVenster] = useState<'intern' | 'extern' | 'verstuurd' | 'diploma' | null>(null)
  const [print, setPrint] = useState(false)
  const [exportVenster, setExportVenster] = useState(false)
  const [weg, setWeg] = useState<Dagdeel | null>(null)
  const opleiders = useOpleiders()
  const [verantw, setVerantw] = useState(l.opleider_id ?? (op ? ik.id : ''))
  const [datum, setDatum] = useState(vandaag())
  const [vraag, setVraag] = useState<{ soort: 'aftekening'; d: Dagdeel } | { soort: 'stap' } | null>(null)
  const openV = (v: 'intern' | 'extern' | 'verstuurd' | 'diploma') => { setDatum(vandaag()); setVenster(v) }
  // De laatste stap die een opleider kan terugdraaien
  const laatste = l.diploma_op ? 'de registratie van het diploma' : l.verstuurd_op ? '"verstuurd naar het CWO"' : l.extern.length ? 'de laatst geregistreerde externe training' : l.intern_akkoord_op ? 'het akkoord op de 36 uur intern' : null

  async function doe(f: () => PromiseLike<{ error: { message: string; code?: string } | null }>, ok: string, ongedaan?: () => Promise<void>) {
    const { error } = await f()
    if (error) {
      fout(melding(error))
      return false
    }
    toast(ok, ongedaan ? { ongedaan } : undefined)
    await laden()
    opMijlpaal?.()
    return true
  }
  const ikGaf = (d: Dagdeel) => d.trainer_id === ik.id

  useEffect(() => {
    if (!print) return
    const t = setTimeout(() => {
      try {
        window.print()
      } catch {
        toast('Afdrukken is hier niet beschikbaar')
      }
      setPrint(false)
    }, 50)
    return () => clearTimeout(t)
  }, [print])

  return (
    <>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <h3 style={{ marginBottom: 2 }}>Logboek doortrainen (CWO C)</h3>
            <div className="muted small">{l.opleider ? 'Verantwoordelijk opleider: ' + l.opleider.naam + ' · ' : ''}{status(l)}</div>
          </div>
          <button className="btn sm ghost" onClick={() => setExportVenster(true)}>Logboek exporteren</button>
        </div>
        <Ubar l={l} />
        <div className="lock" style={{ marginTop: 12 }}>
          Dit is de urentelling die het CWO verplicht stelt. Het staat los van de clusters van module A: die blijven houvast voor het gesprek. Handtekeningen
          zet je op het papieren logboek. Pasnummer, geboortedatum en geboorteplaats slaat de site niet op: die vul je met de hand in op de afdruk.
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Deel 1 · Intern (36 uur)</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          {zelf ? 'Je vult per dagdeel in wat je hebt geleerd en kiest de trainer die het gaf. Die tekent af.' : 'De zeiler vult per dagdeel in wat er geleerd is en kiest de trainer. Die tekent af.'}
          {' '}Een trainer kan ook zelf een dagdeel invullen dat hij gaf; dat is dan meteen afgetekend.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="lb">
            <thead>
              <tr><th>Uur</th><th>Datum</th><th>Leervraag / wat is er geleerd?</th><th>Trainer</th><th></th></tr>
            </thead>
            <tbody>
              {l.dagdelen.map((d, i) => (
                <tr key={d.id}>
                  <td className="u">{(i + 1) * 3}</td>
                  <td>
                    {dag(d.datum)}
                    {d.moment && <div className="muted small">{d.moment}</div>}
                  </td>
                  <td>
                    {d.leervraag}
                    {d.bewerkt_op && !d.afgetekend_op && <span className="muted small"> · bewerkt</span>}
                    {d.opmerking_aftekenen && <div className="muted small">Trainer: {d.opmerking_aftekenen}</div>}
                  </td>
                  <td>{d.trainer?.naam ?? '–'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {d.afgetekend_op ? (
                      <>
                        <span className="pill p-done" title={d.af ? 'door ' + d.af.naam : undefined}>✓ afgetekend</span>
                        {open && (ikGaf(d) || op) && (
                          <>
                            {' '}
                            <button className="link small" style={{ padding: 0 }} onClick={() => setVraag({ soort: 'aftekening', d })}>
                              terugdraaien
                            </button>
                          </>
                        )}
                      </>
                    ) : ikGaf(d) || op ? (
                      <button className="btn sm" onClick={() => { setOpm(''); setAftekenen(d) }}>Aftekenen</button>
                    ) : (
                      <span className="pill p-busy">wacht op {(d.trainer?.naam ?? 'trainer').split(' ')[0]}</span>
                    )}
                    {!d.afgetekend_op && open && (zelf || op) && (
                      <>
                        {' '}
                        <button className="x" style={{ fontSize: 14 }} aria-label="Wijzigen" onClick={() => setBewerk(d)}>✎</button>
                        <button className="x" aria-label="Verwijderen"
                          onClick={() => setWeg(d)}>
                          ×
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {Array.from({ length: Math.max(0, 12 - l.dagdelen.length) }, (_, i) => (
                <tr key={'leeg' + i} className="leeg"><td className="u">{(l.dagdelen.length + i + 1) * 3}</td><td colSpan={4}>–</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {magInvullen && l.dagdelen.length < 12 && !bewerk && <DagdeelInvoer l={l} ik={ik} laden={laden} />}
        {bewerk && <DagdeelInvoer l={l} ik={ik} laden={laden} dagdeel={bewerk} klaar={() => setBewerk(null)} />}
        <div className="ms">
          <span>Akkoord 36 uur intern</span>
          <span>
            {l.intern_akkoord_op ? (
              <><span className="pill p-done">✓</span><span className="dt">{dag(l.intern_akkoord_op)}{l.akk ? ' · ' + l.akk.naam : ''}</span></>
            ) : op && a === 12 ? (
              <button className="btn sm" onClick={() => openV('intern')}>Akkoord geven</button>
            ) : (
              <span className="muted small">door opleider, na 12 afgetekende dagdelen</span>
            )}
          </span>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Deel 2 · Externe training (12 uur)</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Aaneengesloten, met minimaal twee externe trainers van de externe trainerslijst. Externe trainers hebben geen account: de opleider registreert de
          uitkomst (de go voor de externe uren).
        </p>
        {l.intern_akkoord_op ? (
          <>
            {[...l.extern].reverse().map((x) => (
              <div className="note" key={x.id}>
                <div className="w">{x.data} · geregistreerd door {x.door?.naam ?? 'opleider'}</div>
                <b>{x.uitkomst === 'boven_niveau' ? 'Afgetekend: gemiddeld boven niveau IV' : 'Niet afgetekend'}</b> · trainers: {x.trainers}
                {x.terugkoppeling && <div className="small">Terugkoppeling: {x.terugkoppeling}</div>}
              </div>
            ))}
            {op && !externOk(l) && <button className="btn" onClick={() => openV('extern')}>Externe training registreren</button>}
          </>
        ) : (
          <div className="lock">Gaat open na het akkoord op de 36 uur intern.</div>
        )}
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Afronden</h3>
        <div className="ms">
          <span>Logboek met verslag naar het CWO</span>
          <span>
            {l.verstuurd_op ? (
              <><span className="pill p-done">✓</span><span className="dt">{dag(l.verstuurd_op)}</span></>
            ) : op && externOk(l) ? (
              <button className="btn sm" onClick={() => openV('verstuurd')}>Verstuurd</button>
            ) : (
              <span className="muted small">door opleider, na externe training</span>
            )}
          </span>
        </div>
        <div className="ms">
          <span>CWO C-diploma geregistreerd (module A)</span>
          <span>
            {l.diploma_op ? (
              <><span className="pill p-done">✓</span><span className="dt">{dag(l.diploma_op)}</span></>
            ) : l.verstuurd_op ? (
              op ? <button className="btn sm" onClick={() => openV('diploma')}>Registreren</button> : <span className="muted small">door opleider</span>
            ) : (
              <span className="muted small">na versturen</span>
            )}
          </span>
        </div>
        {op && laatste && (
          <p className="muted small" style={{ margin: '8px 0 0' }}>
            Vergissing? <button className="link small" style={{ padding: 0 }} onClick={() => setVraag({ soort: 'stap' })}>Laatste stap terugdraaien</button> ({laatste})
          </p>
        )}
      </div>

      {aftekenen && (
        <Venster titel="Dagdeel aftekenen" ok="Aftekenen"
          vuil={!!opm.trim()}
          opOk={async () => {
            const id = aftekenen.id
            const terug = async () => { await doe(() => supabase!.rpc('trek_aftekening_in', { p_dagdeel: id }), 'Aftekening ongedaan gemaakt') }
            if (await doe(() => supabase!.rpc('teken_dagdeel_af', { p_dagdeel: id, p_opmerking: opm.trim() || null }), 'Dagdeel afgetekend', terug)) setAftekenen(null)
          }}
          sluit={() => setAftekenen(null)}>
          <p style={{ marginTop: 0 }}>{dag(aftekenen.datum)}: {aftekenen.leervraag}</p>
          <div className="fld"><span>Opmerking (mag leeg)</span><textarea rows={2} value={opm} onChange={(e) => setOpm(e.target.value)} /></div>
        </Venster>
      )}
      {venster === 'intern' && (
        <Venster titel="Akkoord 36 uur intern" ok="Akkoord" okUit={!verantw} opOk={async () => { if (await doe(() => supabase!.rpc('cwo5_stap', { p_logboek: l.id, p_stap: 'intern', p_opleider: verantw, p_datum: naarDb(datum) }), 'Akkoord gegeven')) setVenster(null) }} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>Je geeft als opleider akkoord op de 36 uur interne training van {l.eigenaar?.naam}. Daarna kan de externe training gepland worden.</p>
          <div className="fld" style={{ maxWidth: 360 }}>
            <span>Verantwoordelijk opleider (nodig voor de go op de externe uren)</span>
            <select value={verantw} onChange={(e) => setVerantw(e.target.value)}>
              <option value="">Kies…</option>
              {opleiders.map((o) => <option key={o.id} value={o.id}>{o.naam}</option>)}
            </select>
          </div>
          <DatumVeld waarde={datum} zet={setDatum} />
          <p className="muted small">Teken ook het papieren logboek (deel 1).</p>
        </Venster>
      )}
      {venster === 'verstuurd' && (
        <Venster titel="Logboek verstuurd" ok="Bevestigen" opOk={async () => { if (await doe(() => supabase!.rpc('cwo5_stap', { p_logboek: l.id, p_stap: 'verstuurd', p_datum: naarDb(datum) }), 'Gemarkeerd als verstuurd')) setVenster(null) }} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>Bevestig dat het ondertekende logboek, samen met het verslag en de beoordeling van de externe trainers, naar het CWO is gestuurd.</p>
          <DatumVeld label="Verstuurd op" waarde={datum} zet={setDatum} />
        </Venster>
      )}
      {venster === 'diploma' && (
        <Venster titel="CWO C-diploma registreren" ok="Registreren" opOk={async () => { if (await doe(() => supabase!.rpc('cwo5_stap', { p_logboek: l.id, p_stap: 'diploma', p_datum: naarDb(datum) }), 'CWO C-diploma geregistreerd')) setVenster(null) }} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>Registreer dat {l.eigenaar?.naam} het CWO C-diploma heeft behaald. Is {l.eigenaar?.naam?.split(' ')[0]} TiO, dan is module A daarmee afgesloten.</p>
          <DatumVeld label="Diploma behaald op" waarde={datum} zet={setDatum} />
        </Venster>
      )}
      {venster === 'extern' && <ExternVenster l={l} datum={datum} zetDatum={setDatum} sluit={() => setVenster(null)} doe={doe} />}
      {vraag && (
        <Vraag
          titel={vraag.soort === 'aftekening' ? 'Aftekening terugdraaien' : 'Laatste stap terugdraaien'}
          ok="Terugdraaien"
          opOk={async () => {
            const v = vraag
            setVraag(null)
            if (v.soort === 'aftekening') await doe(() => supabase!.rpc('trek_aftekening_in', { p_dagdeel: v.d.id }), 'Aftekening teruggedraaid')
            else await doe(() => supabase!.rpc('cwo5_stap_terug', { p_logboek: l.id }), 'Stap teruggedraaid')
          }}
          sluit={() => setVraag(null)}
        >
          {vraag.soort === 'aftekening'
            ? <>De aftekening van het dagdeel van {dag(vraag.d.datum)} vervalt; het dagdeel wacht dan weer op aftekenen.</>
            : <>Je draait {laatste} terug. {l.diploma_op ? 'Is ' + (l.eigenaar?.naam?.split(' ')[0] ?? 'diegene') + ' TiO, dan vervalt ook de afronding van module A. ' : ''}Doe dit alleen bij een vergissing; daarna kun je de stap opnieuw zetten.</>}
        </Vraag>
      )}
      {weg && <Weghalen wat="Dagdeel" sluit={() => setWeg(null)} opOk={async () => { const d = weg; setWeg(null); await doe(() => supabase!.rpc('verwijder_dagdeel', { p_dagdeel: d.id }), 'Dagdeel verwijderd') }} />}
      {exportVenster && (
        <Venster titel="Logboek exporteren" ok="Afdrukken of opslaan als PDF" opOk={() => { setExportVenster(false); setPrint(true) }} sluit={() => setExportVenster(false)}>
          <p style={{ marginTop: 0 }}>
            Je maakt een export van het CWO C-logboek van {l.eigenaar?.naam ?? 'deze deelnemer'}, in de vorm van het CWO-formulier. Bovenaan staat dat het een export is
            uit de digitale trajectomgeving en dat de dagdelen daarin digitaal zijn afgetekend.
          </p>
          <p className="muted small" style={{ margin: 0 }}>
            De ruimte voor handtekeningen blijft staan. Kies in het afdrukvenster "Opslaan als PDF" als je een bestand wilt.
          </p>
        </Venster>
      )}
      {print && createPortal(<Afdruk l={l} />, document.body)}
    </>
  )
}

function useOpleiders() {
  const [lijst, setLijst] = useState<Persoon[]>([])
  useEffect(() => {
    supabase
      ?.from('rollen')
      .select('profiel_id, profielen(naam, actief)')
      .in('rol', ['opleider', 'oio'])
      .then(({ data }) => {
        const l = ((data ?? []) as unknown as { profiel_id: string; profielen: { naam: string; actief: boolean } | null }[]).filter((x) => x.profielen?.actief !== false).map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' }))
        setLijst([...new Map(l.map((x) => [x.id, x])).values()].sort((a, b) => a.naam.localeCompare(b.naam)))
      })
  }, [])
  return lijst
}

function DagdeelInvoer({ l, ik, laden, dagdeel, klaar }: { l: Logboek; ik: Ik; laden: () => Promise<void>; dagdeel?: Dagdeel; klaar?: () => void }) {
  const zelf = l.profiel_id === ik.id
  // Een trainer die niet zelf de zeiler is en geen opleider: voert alleen een dagdeel in dat hij zelf gaf
  const alleenZelf = !zelf && !ik.opleider
  const trainers = useTrainers(l.profiel_id)
  const [datum, setDatum] = useState(dagdeel?.datum ?? vandaag())
  const [moment, setMoment] = useState(dagdeel?.moment ?? '')
  const [trainer, setTrainer] = useState(dagdeel?.trainer_id ?? (alleenZelf ? ik.id : ''))
  const [leer, setLeer] = useState(dagdeel?.leervraag ?? '')
  const [momenten, setMomenten] = useState<string[]>([])
  useEffect(() => {
    supabase
      ?.from('activiteiten')
      .select('naam, start')
      .eq('soort', 'trainingsweekend')
      .order('start')
      .then(({ data }) => setMomenten(((data ?? []) as { naam: string }[]).map((x) => x.naam)))
  }, [])
  async function bewaar() {
    if (!datum || !leer.trim() || !trainer) return toast('Vul datum, trainer en leervraag in')
    const { error } = await supabase!.rpc('bewaar_dagdeel', {
      p_logboek: l.id, p_dagdeel: dagdeel?.id ?? null, p_datum: datum, p_moment: moment, p_leervraag: leer.trim(), p_trainer: trainer,
    })
    if (error) return fout(melding(error))
    toast(dagdeel ? 'Dagdeel bijgewerkt' : trainer === ik.id && !zelf ? 'Dagdeel toegevoegd en afgetekend' : 'Dagdeel toegevoegd, wacht op aftekenen')
    if (!dagdeel) setLeer('')
    await laden()
    klaar?.()
  }
  return (
    <div className="card" style={{ marginTop: 10 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{dagdeel ? 'Dagdeel wijzigen' : 'Dagdeel toevoegen (3 uur)'}</div>
      <div className="inl" style={{ margin: 0, flexWrap: 'wrap', gap: 8 }}>
        <input type="date" max={vandaag()} value={datum} onChange={(e) => setDatum(e.target.value)} style={{ flex: '0 1 170px' }} aria-label="Datum" />
        <select value={moment} onChange={(e) => setMoment(e.target.value)} style={{ flex: '0 1 220px' }} aria-label="Moment">
          <option value="">Los trainingsmoment</option>
          {momenten.map((m) => <option key={m} value={m}>{m}</option>)}
          {moment && !momenten.includes(moment) && <option value={moment}>{moment}</option>}
        </select>
        {alleenZelf ? (
          <span className="muted small" style={{ alignSelf: 'center' }}>Trainer: jij</span>
        ) : (
          <select value={trainer} onChange={(e) => setTrainer(e.target.value)} style={{ flex: '0 1 200px' }} aria-label="Trainer">
            <option value="">Wie gaf de training?</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.naam}</option>)}
          </select>
        )}
      </div>
      <input value={leer} onChange={(e) => setLeer(e.target.value)} placeholder="Leervraag / leerdoel: wat is er geleerd?" style={{ marginTop: 8 }} />
      <div className="inl">
        <button className="btn sm" onClick={bewaar}>{dagdeel ? 'Opslaan' : 'Toevoegen'}</button>
        {dagdeel && <button className="btn sm ghost" onClick={klaar}>Annuleren</button>}
      </div>
      <div className="muted small" style={{ marginTop: 6 }}>
        {trainer === ik.id && !zelf ? 'Je gaf dit dagdeel zelf: het is meteen afgetekend.' : 'De gekozen trainer tekent daarna af.'}
      </div>
    </div>
  )
}

function ExternVenster({ l, datum, zetDatum, sluit, doe }: { l: Logboek; datum: string; zetDatum: (d: string) => void; sluit: () => void; doe: (f: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => Promise<boolean> }) {
  const [data, setData] = useState('')
  const [trainers, setTrainers] = useState('')
  const [uitkomst, setUitkomst] = useState<'boven_niveau' | 'niet_afgetekend'>('boven_niveau')
  const [terug, setTerug] = useState('')
  return (
    <Venster
      titel="Externe training registreren"
      ok="Registreren"
      vuil={!!(data.trim() || trainers.trim() || terug.trim())}
      sluit={sluit}
      opOk={async () => {
        if (!data.trim() || trainers.split(/[,;\n]/).filter((x) => x.trim()).length < 2) return toast('Vul de data en minimaal twee externe trainers in')
        if (await doe(() => supabase!.rpc('registreer_extern', { p_logboek: l.id, p_data: data, p_trainers: trainers, p_uitkomst: uitkomst, p_terugkoppeling: terug || null, p_datum: naarDb(datum) }), 'Externe training geregistreerd')) sluit()
      }}
    >
      <div className="fld"><span>Data (aaneengesloten)</span><input value={data} onChange={(e) => setData(e.target.value)} placeholder="bijv. 5 – 6 jun 2027" /></div>
      <div className="fld"><span>Externe trainers (minimaal twee, alleen de naam)</span><textarea rows={3} value={trainers} onChange={(e) => setTrainers(e.target.value)} placeholder={'Eén naam per regel'} /></div>
      <div className="fld">
        <span>Uitkomst</span>
        <select value={uitkomst} onChange={(e) => setUitkomst(e.target.value as 'boven_niveau' | 'niet_afgetekend')}>
          <option value="boven_niveau">Afgetekend: gemiddeld boven niveau IV</option>
          <option value="niet_afgetekend">Niet afgetekend</option>
        </select>
      </div>
      <div className="fld"><span>Terugkoppeling aan de kandidaat (bij niet afgetekend)</span><textarea rows={2} value={terug} onChange={(e) => setTerug(e.target.value)} /></div>
      <DatumVeld label="Geregistreerd op" waarde={datum} zet={zetDatum} />
      <p className="muted small" style={{ margin: 0 }}>Het verslag van de externe trainers blijft op papier of in de mail; de site bewaart het niet.</p>
    </Venster>
  )
}

// Vooraf ingevuld CWO-formulier voor de printer (handtekeningen en persoonsgegevens met de hand)
function Afdruk({ l }: { l: Logboek }) {
  const naam = l.eigenaar?.naam ?? ''
  const e = l.extern.find((x) => x.uitkomst === 'boven_niveau')
  const opl = l.opleider?.naam ?? ''
  const [nu] = useState(() => new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }))
  const lang = (d: string) => new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })
  const exportTekst =
    'Export uit de digitale trajectomgeving van Vinea Zeilscholen, gemaakt op ' + nu + ' (kenmerk ' + l.id.slice(0, 8) + '). ' +
    'De dagdelen zijn digitaal afgetekend door de trainer. ' +
    (l.intern_akkoord_op
      ? 'De 36 uur intern zijn geverifieerd door de verantwoordelijk opleider' + (l.akk ? ' (' + l.akk.naam + ')' : '') + ' op ' + lang(l.intern_akkoord_op) + '.'
      : 'De 36 uur intern zijn nog niet geverifieerd door een verantwoordelijk opleider.')
  const voet = (
    <table>
      <tbody>
        <tr><td>Verantwoordelijk opleider: {opl}</td><td>Opleidingslocatie: Vinea Zeilscholen</td></tr>
        <tr><td>Handtekening voor akkoord afronding V:</td><td>Datum:</td></tr>
      </tbody>
    </table>
  )
  return (
    <div id="printarea">
      <p className="export">{exportTekst}</p>
      <h1>Logboek doortrainen niveau V</h1>
      <p>Persoonsgegevens en handtekeningen met de hand invullen.</p>
      <h2>36 uur doortrainen na behalen CWO-IV</h2>
      <table>
        <tbody>
          <tr><td>Voor- en achternaam: {naam}</td><td>Pasnummer:</td></tr>
          <tr><td>Opleidingslocatie: Vinea Zeilscholen</td><td>Geboorteplaats:</td></tr>
          <tr><td>Discipline V training:</td><td>Geboortedatum:</td></tr>
        </tbody>
      </table>
      <p>□ Ik ga ermee akkoord dat de gegevens zoals hierboven vermeld, worden opgenomen in de CWO-database</p>
      <table>
        <tbody>
          <tr><th>Uur</th><th>Datum dagdeel</th><th>Leervraag / leerdoelen: wat is er geleerd?</th><th>Naam trainer en pasnummer</th><th>Handtekening trainer</th></tr>
          {Array.from({ length: 12 }, (_, i) => {
            const d = l.dagdelen[i]
            return (
              <tr key={i}>
                <td>{(i + 1) * 3}</td>
                <td>{d ? new Date(d.datum + 'T12:00:00').toLocaleDateString('nl-NL') : ''}</td>
                <td>{d?.leervraag ?? ''}</td>
                <td>{d ? <>{d.trainer?.naam}<br />pasnr.:</> : ''}</td>
                <td></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {voet}
      <p className="export pb">{exportTekst}</p>
      <h2>Laatste 12 uur externe training</h2>
      <table>
        <tbody>
          <tr><th>Uur</th><th>Datum dagdeel</th><th>Leervraag / leerdoelen: wat is er geleerd?</th><th>Naam trainer en pasnummer</th><th>Handtekening trainer</th></tr>
          {[39, 42, 45, 48].map((u) => (
            <tr key={u}><td>{u}</td><td>{u === 39 && e ? e.data : ''}</td><td></td><td></td><td></td></tr>
          ))}
        </tbody>
      </table>
      {voet}
    </div>
  )
}
