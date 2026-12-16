import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './lib/supabase'
import { dag, initialen, melding, type Ik, type Weergave } from './lib/data'
import { afgetekend, externOk, status, useLogboek, type Dagdeel, type Logboek } from './lib/cwo5'
import { ga } from './lib/route'
import { Venster, toast } from './onderdelen'
import { TijdlijnLijst } from './Traject'
import type { Regel } from './lib/traject'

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

// Losse pagina: #/cwo5 (eigen logboek) of #/cwo5/<id>
export function Cwo5Pagina({ ik, weergave, logboekId }: { ik: Ik; weergave: Weergave | null; logboekId: string | null }) {
  const sleutel = logboekId ? { id: logboekId } : { profiel: ik.id }
  const { logboek, fout, laden } = useLogboek(sleutel)
  const [tab, setTab] = useState<'cwo' | 'tl'>('cwo')
  const terug =
    weergave === 'trainer' ? (
      <button className="link" onClick={() => ga('/')}>‹ Af te tekenen</button>
    ) : weergave === 'staf' ? (
      <button className="link" onClick={() => ga('/trainers')}>‹ Trainers &amp; CWO V</button>
    ) : null
  if (fout) return <>{terug}<p className="melding">{fout}</p></>
  if (logboek === undefined) return <p className="muted">Laden…</p>
  if (logboek === null)
    return (
      <>
        {terug}
        {logboekId ? (
          <div className="card">Dit logboek kun je niet inzien.</div>
        ) : (
          <>
            <h1 style={{ fontSize: 30, marginBottom: 12 }}>Hoi {ik.naam}</h1>
            <Openen ik={ik} klaar={laden} />
          </>
        )}
      </>
    )
  const zelf = logboek.profiel_id === ik.id
  const naam = logboek.eigenaar?.naam ?? 'Onbekend'
  const alleenAftekenen = !zelf && weergave !== 'staf'
  return (
    <>
      {terug}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
        <span className="av alt" style={{ width: 44, height: 44, fontSize: 15 }}>{initialen(naam)}</span>
        <div>
          <h1 style={{ fontSize: 30 }}>{zelf ? 'Mijn CWO V-logboek' : naam}</h1>
          <div className="muted small">CWO V-traject · los van het traject van een trainer</div>
        </div>
        <span style={{ marginLeft: 'auto' }}><span className="pill prof-t">Profiel: CWO V</span></span>
      </div>
      <div className="lock" style={{ margin: '12px 0 0' }}>
        Iedereen kan aan CWO V beginnen, ook wie geen trainer in opleiding is. Wordt {zelf ? 'je' : naam.split(' ')[0]} later TiO, dan telt dit logboek mee
        voor module A (eigen vaardigheid).
      </div>
      {alleenAftekenen ? (
        <div style={{ marginTop: 14 }}><LogboekScherm l={logboek} ik={ik} weergave={weergave} laden={laden} /></div>
      ) : (
        <>
          <div className="tabs">
            <button className={tab === 'cwo' ? 'on' : ''} onClick={() => setTab('cwo')}>CWO V-logboek</button>
            <button className={tab === 'tl' ? 'on' : ''} onClick={() => setTab('tl')}>Tijdlijn</button>
          </div>
          {tab === 'cwo' ? <LogboekScherm l={logboek} ik={ik} weergave={weergave} laden={laden} /> : <Cwo5Tijdlijn logboekId={logboek.id} />}
        </>
      )}
    </>
  )
}

export function Cwo5Tijdlijn({ logboekId, extra }: { logboekId: string; extra?: Regel[] }) {
  const [regels, setRegels] = useState<Regel[] | null>(null)
  useEffect(() => {
    supabase?.rpc('cwo5_tijdlijn', { p_logboek: logboekId }).then(({ data }) => setRegels((data ?? []) as Regel[]))
  }, [logboekId])
  if (!regels) return <p className="muted">Laden…</p>
  const alle = [...regels, ...(extra ?? [])].sort((a, b) => b.op.localeCompare(a.op))
  return <TijdlijnLijst regels={alle} laden={async () => {}} />
}

// Logboek openen: de deelnemer kiest de verantwoordelijk opleider
export function Openen({ ik, klaar }: { ik: Ik; klaar: () => Promise<void> }) {
  const [opleiders, setOpleiders] = useState<{ id: string; naam: string }[]>([])
  const [keuze, setKeuze] = useState('')
  const [bezig, setBezig] = useState(false)
  useEffect(() => {
    supabase
      ?.from('rollen')
      .select('profiel_id, profielen(naam)')
      .in('rol', ['opleider', 'oio'])
      .then(({ data }) => {
        const l = ((data ?? []) as unknown as { profiel_id: string; profielen: { naam: string } | null }[])
          .filter((x) => x.profiel_id !== ik.id)
          .map((x) => ({ id: x.profiel_id, naam: x.profielen?.naam ?? 'Onbekend' }))
        setOpleiders([...new Map(l.map((x) => [x.id, x])).values()].sort((a, b) => a.naam.localeCompare(b.naam)))
      })
  }, [ik.id])
  async function open() {
    if (!keuze) return
    setBezig(true)
    const { error } = await supabase!.rpc('open_cwo5_logboek', { p_opleider: keuze })
    setBezig(false)
    if (error) return toast(melding(error))
    toast('CWO V-logboek geopend')
    klaar()
  }
  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <h3>CWO V-logboek openen</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        Het logboek doortrainen niveau V: 36 uur intern in 12 dagdelen van 3 uur, daarna 12 uur externe training. Je vult per dagdeel zelf je leervraag in;
        een trainer tekent af. Kies de opleider die verantwoordelijk is voor jouw logboek.
      </p>
      <div className="inl" style={{ flexWrap: 'wrap' }}>
        <select value={keuze} onChange={(e) => setKeuze(e.target.value)} style={{ flex: '1 1 220px' }} aria-label="Verantwoordelijk opleider">
          <option value="">Kies een opleider…</option>
          {opleiders.map((o) => <option key={o.id} value={o.id}>{o.naam}</option>)}
        </select>
        <button className="btn" disabled={!keuze || bezig} onClick={open}>Logboek openen</button>
      </div>
    </div>
  )
}

// Het logboek zelf (ook gebruikt in het traject van de TiO)
export function LogboekScherm({ l, ik, weergave, laden, opMijlpaal }: { l: Logboek; ik: Ik; weergave: Weergave | null; laden: () => Promise<void>; opMijlpaal?: () => void }) {
  const zelf = l.profiel_id === ik.id
  const op = weergave === 'staf'
  const alleenTrainer = !zelf && !op
  const ikOpLijst = l.aftekenaars.some((a) => a.profiel_id === ik.id)
  const a = afgetekend(l)
  const magInvullen = !l.intern_akkoord_op && (zelf || op)
  const [bewerk, setBewerk] = useState<Dagdeel | null>(null)
  const [venster, setVenster] = useState<'intern' | 'extern' | 'verstuurd' | 'diploma' | null>(null)
  const [print, setPrint] = useState(false)

  async function doe(f: () => PromiseLike<{ error: { message: string; code?: string } | null }>, ok: string) {
    const { error } = await f()
    if (error) {
      toast(melding(error))
      return false
    }
    toast(ok)
    await laden()
    opMijlpaal?.()
    return true
  }
  const magAftekenen = (d: Dagdeel) => !d.afgetekend_op && (op || (d.trainer_id === ik.id && ikOpLijst))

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
            <h3 style={{ marginBottom: 2 }}>Logboek doortrainen niveau V</h3>
            <div className="muted small">Verantwoordelijk opleider: {l.opleider?.naam ?? 'onbekend'} · {status(l)}</div>
          </div>
          {!alleenTrainer && <button className="btn sm ghost" onClick={() => setPrint(true)}>Logboek afdrukken</button>}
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
          Onder verantwoordelijkheid van de opleider.{' '}
          {zelf ? 'Jij vult per dagdeel in wat je hebt geleerd; de trainer tekent af.' : 'De deelnemer vult per dagdeel in wat er geleerd is; de trainer tekent af.'}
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
                  </td>
                  <td>{d.trainer?.naam ?? '–'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {d.afgetekend_op ? (
                      <span className="pill p-done" title={d.af ? 'door ' + d.af.naam : undefined}>✓ afgetekend</span>
                    ) : magAftekenen(d) ? (
                      <button className="btn sm" onClick={() => doe(() => supabase!.rpc('teken_dagdeel_af', { p_dagdeel: d.id }), 'Dagdeel afgetekend')}>Aftekenen</button>
                    ) : (
                      <span className="pill p-busy">wacht op {(d.trainer?.naam ?? 'trainer').split(' ')[0]}</span>
                    )}
                    {!d.afgetekend_op && magInvullen && (
                      <>
                        {' '}
                        <button className="x" style={{ fontSize: 14 }} aria-label="Wijzigen" onClick={() => setBewerk(d)}>✎</button>
                        <button className="x" aria-label="Verwijderen"
                          onClick={() => window.confirm('Dit dagdeel weghalen?') && doe(() => supabase!.rpc('verwijder_dagdeel', { p_dagdeel: d.id }), 'Dagdeel weggehaald')}>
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
        {magInvullen && l.dagdelen.length < 12 && !bewerk && <DagdeelInvoer l={l} laden={laden} />}
        {bewerk && <DagdeelInvoer l={l} laden={laden} dagdeel={bewerk} klaar={() => setBewerk(null)} />}
        <div className="ms">
          <span>Akkoord 36 uur intern</span>
          <span>
            {l.intern_akkoord_op ? (
              <><span className="pill p-done">✓</span><span className="dt">{dag(l.intern_akkoord_op)}{l.akk ? ' · ' + l.akk.naam : ''}</span></>
            ) : op && a === 12 ? (
              <button className="btn sm" onClick={() => setVenster('intern')}>Akkoord geven</button>
            ) : (
              <span className="muted small">door opleider, na 12 afgetekende dagdelen</span>
            )}
          </span>
        </div>
      </div>

      {!alleenTrainer && <MagAftekenen l={l} op={op} laden={laden} />}

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Deel 2 · Externe training (12 uur)</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Aaneengesloten, met minimaal twee externe trainers van de externe trainerslijst. Zij controleren vooraf het logboek en schrijven een verslag per
          kandidaat. Externe trainers hebben geen account: de opleider registreert de uitkomst.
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
            {op && !externOk(l) && <button className="btn" onClick={() => setVenster('extern')}>Externe training registreren</button>}
          </>
        ) : (
          <div className="lock">Gaat open na het akkoord op de 36 uur intern.</div>
        )}
      </div>

      {!alleenTrainer && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Afronden</h3>
          <div className="ms">
            <span>Logboek met verslag naar het CWO</span>
            <span>
              {l.verstuurd_op ? (
                <><span className="pill p-done">✓</span><span className="dt">{dag(l.verstuurd_op)}</span></>
              ) : op && externOk(l) ? (
                <button className="btn sm" onClick={() => setVenster('verstuurd')}>Verstuurd</button>
              ) : (
                <span className="muted small">door opleider, na externe training</span>
              )}
            </span>
          </div>
          <div className="ms">
            <span>CWO V-diploma geregistreerd (module A)</span>
            <span>
              {l.diploma_op ? (
                <><span className="pill p-done">✓</span><span className="dt">{dag(l.diploma_op)}</span></>
              ) : l.verstuurd_op ? (
                op ? <button className="btn sm" onClick={() => setVenster('diploma')}>Registreren</button> : <span className="muted small">door opleider</span>
              ) : (
                <span className="muted small">na versturen</span>
              )}
            </span>
          </div>
        </div>
      )}

      {venster === 'intern' && (
        <Venster titel="Akkoord 36 uur intern" ok="Akkoord" opOk={async () => { if (await doe(() => supabase!.rpc('cwo5_stap', { p_logboek: l.id, p_stap: 'intern' }), 'Akkoord gegeven')) setVenster(null) }} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>Je geeft als opleider akkoord op de 36 uur interne training van {l.eigenaar?.naam}. Daarna kan de externe training gepland worden.</p>
          <p className="muted small">Teken ook het papieren logboek (deel 1).</p>
        </Venster>
      )}
      {venster === 'verstuurd' && (
        <Venster titel="Logboek verstuurd" ok="Bevestigen" opOk={async () => { if (await doe(() => supabase!.rpc('cwo5_stap', { p_logboek: l.id, p_stap: 'verstuurd' }), 'Gemarkeerd als verstuurd')) setVenster(null) }} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>Bevestig dat het ondertekende logboek, samen met het verslag en de beoordeling van de externe trainers, naar het CWO is gestuurd.</p>
        </Venster>
      )}
      {venster === 'diploma' && (
        <Venster titel="CWO V-diploma registreren" ok="Registreren" opOk={async () => { if (await doe(() => supabase!.rpc('cwo5_stap', { p_logboek: l.id, p_stap: 'diploma' }), 'CWO V-diploma geregistreerd')) setVenster(null) }} sluit={() => setVenster(null)}>
          <p style={{ marginTop: 0 }}>Registreer dat {l.eigenaar?.naam} het CWO V-diploma heeft behaald. Is {l.eigenaar?.naam?.split(' ')[0]} TiO, dan is module A daarmee afgesloten.</p>
        </Venster>
      )}
      {venster === 'extern' && <ExternVenster l={l} sluit={() => setVenster(null)} doe={doe} />}
      {print && createPortal(<Afdruk l={l} />, document.body)}
    </>
  )
}

function DagdeelInvoer({ l, laden, dagdeel, klaar }: { l: Logboek; laden: () => Promise<void>; dagdeel?: Dagdeel; klaar?: () => void }) {
  const [datum, setDatum] = useState(dagdeel?.datum ?? new Date().toISOString().slice(0, 10))
  const [moment, setMoment] = useState(dagdeel?.moment ?? '')
  const [trainer, setTrainer] = useState(dagdeel?.trainer_id ?? l.aftekenaars[0]?.profiel_id ?? '')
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
    if (error) return toast(melding(error))
    toast(dagdeel ? 'Dagdeel bijgewerkt' : 'Dagdeel toegevoegd, wacht op aftekenen')
    if (!dagdeel) setLeer('')
    await laden()
    klaar?.()
  }
  return (
    <div className="card" style={{ marginTop: 10 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{dagdeel ? 'Dagdeel wijzigen' : 'Dagdeel toevoegen (3 uur)'}</div>
      <div className="inl" style={{ margin: 0, flexWrap: 'wrap', gap: 8 }}>
        <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} style={{ flex: '0 1 170px' }} aria-label="Datum" />
        <select value={moment} onChange={(e) => setMoment(e.target.value)} style={{ flex: '0 1 220px' }} aria-label="Moment">
          <option value="">Los trainingsmoment</option>
          {momenten.map((m) => <option key={m} value={m}>{m}</option>)}
          {moment && !momenten.includes(moment) && <option value={moment}>{moment}</option>}
        </select>
        <select value={trainer} onChange={(e) => setTrainer(e.target.value)} style={{ flex: '0 1 200px' }} aria-label="Trainer">
          {l.aftekenaars.map((a) => <option key={a.profiel_id} value={a.profiel_id}>{a.profielen?.naam ?? 'Onbekend'}</option>)}
        </select>
      </div>
      <input value={leer} onChange={(e) => setLeer(e.target.value)} placeholder="Leervraag / leerdoel: wat is er geleerd?" style={{ marginTop: 8 }} />
      <div className="inl">
        <button className="btn sm" onClick={bewaar}>{dagdeel ? 'Opslaan' : 'Toevoegen'}</button>
        {dagdeel && <button className="btn sm ghost" onClick={klaar}>Annuleren</button>}
      </div>
      <div className="muted small" style={{ marginTop: 6 }}>Je kiest een trainer van de lijst "mag aftekenen". Die tekent daarna af.</div>
    </div>
  )
}

function MagAftekenen({ l, op, laden }: { l: Logboek; op: boolean; laden: () => Promise<void> }) {
  const [pool, setPool] = useState<{ id: string; naam: string; rol: string }[]>([])
  const [keuze, setKeuze] = useState('')
  useEffect(() => {
    if (!op) return
    supabase
      ?.from('rollen')
      .select('profiel_id, rol, profielen(naam)')
      .in('rol', ['trainer', 'opleider', 'oio', 'hi'])
      .then(({ data }) => {
        const x = ((data ?? []) as unknown as { profiel_id: string; rol: string; profielen: { naam: string } | null }[]).map((r) => ({
          id: r.profiel_id, naam: r.profielen?.naam ?? 'Onbekend', rol: r.rol,
        }))
        setPool([...new Map(x.map((r) => [r.id, r])).values()].sort((a, b) => a.naam.localeCompare(b.naam)))
      })
  }, [op])
  async function zet(id: string, mag: boolean) {
    const { error } = await supabase!.rpc('zet_aftekenaar', { p_logboek: l.id, p_profiel: id, p_mag: mag })
    if (error) return toast(melding(error))
    toast(mag ? 'Toegevoegd aan "mag aftekenen"' : 'Van de lijst gehaald')
    setKeuze('')
    laden()
  }
  async function zetOpleider(id: string) {
    const { error } = await supabase!.rpc('zet_cwo5_opleider', { p_logboek: l.id, p_opleider: id })
    if (error) return toast(melding(error))
    toast('Verantwoordelijk opleider gewijzigd')
    laden()
  }
  const opleiders = pool.filter((p) => p.rol === 'opleider' || p.rol === 'oio')
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>Mag aftekenen</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        De opleider bepaalt wie dagdelen voor {l.eigenaar?.naam?.split(' ')[0]} mag aftekenen. Het CWO laat iedereen trainen als de opleider akkoord is; de
        opleider blijft verantwoordelijk voor de kwaliteit.
      </p>
      {l.aftekenaars.map((a) => (
        <span className="chip" key={a.profiel_id}>
          {a.profielen?.naam ?? 'Onbekend'}
          {op && a.profiel_id !== l.opleider_id && (
            <button aria-label="Verwijderen" onClick={() => zet(a.profiel_id, false)}>×</button>
          )}
        </span>
      ))}
      {op && (
        <>
          <div className="inl" style={{ marginTop: 8 }}>
            <select value={keuze} onChange={(e) => setKeuze(e.target.value)} aria-label="Trainer toevoegen">
              <option value="">Kies een trainer…</option>
              {pool.filter((p) => p.id !== l.profiel_id && !l.aftekenaars.some((a) => a.profiel_id === p.id)).map((p) => (
                <option key={p.id} value={p.id}>{p.naam}</option>
              ))}
            </select>
            <button className="btn sm ghost" disabled={!keuze} onClick={() => zet(keuze, true)}>Toevoegen</button>
          </div>
          <div className="fld" style={{ marginTop: 10, maxWidth: 360 }}>
            <span>Verantwoordelijk opleider</span>
            <select value={l.opleider_id} onChange={(e) => zetOpleider(e.target.value)}>
              {opleiders.map((o) => <option key={o.id} value={o.id}>{o.naam}</option>)}
              {!opleiders.some((o) => o.id === l.opleider_id) && <option value={l.opleider_id}>{l.opleider?.naam}</option>}
            </select>
          </div>
        </>
      )}
    </div>
  )
}

function ExternVenster({ l, sluit, doe }: { l: Logboek; sluit: () => void; doe: (f: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => Promise<boolean> }) {
  const [data, setData] = useState('')
  const [trainers, setTrainers] = useState('')
  const [uitkomst, setUitkomst] = useState<'boven_niveau' | 'niet_afgetekend'>('boven_niveau')
  const [terug, setTerug] = useState('')
  return (
    <Venster
      titel="Externe training registreren"
      ok="Registreren"
      sluit={sluit}
      opOk={async () => {
        if (!data.trim() || trainers.split(/[,;\n]/).filter((x) => x.trim()).length < 2) return toast('Vul de data en minimaal twee externe trainers in')
        if (await doe(() => supabase!.rpc('registreer_extern', { p_logboek: l.id, p_data: data, p_trainers: trainers, p_uitkomst: uitkomst, p_terugkoppeling: terug || null }), 'Externe training geregistreerd')) sluit()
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
      <p className="muted small" style={{ margin: 0 }}>Het verslag van de externe trainers blijft op papier of in de mail; de site bewaart het niet.</p>
    </Venster>
  )
}

// Vooraf ingevuld CWO-formulier voor de printer (handtekeningen en persoonsgegevens met de hand)
function Afdruk({ l }: { l: Logboek }) {
  const naam = l.eigenaar?.naam ?? ''
  const e = l.extern.find((x) => x.uitkomst === 'boven_niveau')
  const opl = l.opleider?.naam ?? ''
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
      <h1>Logboek doortrainen niveau V</h1>
      <p>Vooraf ingevuld vanuit de trajectomgeving van Vinea Zeilscholen. Handtekeningen en persoonsgegevens met de hand invullen.</p>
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
      <h2 className="pb">Laatste 12 uur externe training</h2>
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
