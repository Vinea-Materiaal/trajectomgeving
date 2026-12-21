import { useCallback, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import { ROLNAAM, dag, melding, type Ik } from './lib/data'
import { Venster, fout, toast } from './onderdelen'

// Beheer → Mensen (accounts, besluiten Tobias 18 december 2026).
// * Alleen op uitnodiging: naam, e-mailadres en functies. De uitnodigingsmail heeft een knop naar de site;
//   daarna log je in met een code van 6 cijfers per e-mail.
// * Een lijst in één keer uitnodigen: per regel naam; e-mail; functies.
// * "Inactief" is een label: niet meer actief bij Vinea. Je kunt gewoon blijven inloggen, maar staat
//   standaard niet in de lijsten. Alleen een opleider of beheerder zet het; het gaat nooit vanzelf.

type Mens = {
  id: string
  naam: string
  email: string
  functies: string[]
  actief: boolean
  laatst_ingelogd: string | null
  uitgenodigd_op: string | null
  uitgenodigd_door: string | null
  aangemaakt_op: string
  bevestigd: boolean
}

const ALLE: string[] = ['kaderlid', 'tio', 'hi', 'trainer', 'opleider', 'oio', 'beheerder']
// Opleiders en OiO's geven deze functies; de rest alleen een beheerder (zo staat het in de database)
const OPLEIDER_MAG = ['kaderlid', 'tio', 'hi', 'trainer']
const magGeven = (ik: Ik, f: string) => ik.beheerder || (ik.opleider && OPLEIDER_MAG.includes(f))

const JAAR = 365 * 24 * 3600 * 1000

// Edge Function aanroepen en de foutmelding leesbaar maken
async function functie(body: Record<string, string>): Promise<{ ok: boolean; data?: { bestaat?: boolean; id?: string }; fout?: string }> {
  const { data, error } = await supabase!.functions.invoke('uitnodigen', { body })
  if (!error) return { ok: true, data }
  let fout = error.message
  try {
    const ctx = (error as { context?: Response }).context
    if (ctx) fout = ((await ctx.json()) as { fout?: string }).fout ?? fout
  } catch {
    /* melding blijft zoals hij is */
  }
  return { ok: false, fout }
}

// Functies toevoegen die iemand nog niet heeft (met de gewone rechten in de database)
async function voegFunctiesToe(id: string, functies: string[], al: string[] = []) {
  const nieuw = functies.filter((f) => !al.includes(f))
  if (!nieuw.length) return null
  const { error } = await supabase!.from('rollen').insert(nieuw.map((rol) => ({ profiel_id: id, rol })))
  return error ? melding(error) : null
}

export default function Mensen({ ik }: { ik: Ik }) {
  const [mensen, setMensen] = useState<Mens[] | null>(null)
  const [foutTekst, setFout] = useState('')
  const [zoek, setZoek] = useState('')
  const [functieFilter, setFunctieFilter] = useState('')
  const [filter, setFilter] = useState<'actief' | 'inactief' | 'lang' | 'nooit'>('actief')
  const [bewerk, setBewerk] = useState<Mens | null>(null)
  const [nieuw, setNieuw] = useState<'een' | 'lijst' | null>(null)
  const [nu] = useState(() => Date.now())

  const laden = useCallback(async () => {
    const { data, error } = await supabase!.rpc('mensen')
    if (error) return setFout(melding(error))
    setFout('')
    setMensen((data ?? []) as Mens[])
  }, [])
  useEffect(() => {
    laden()
  }, [laden])

  if (foutTekst) return <p className="melding">{foutTekst}</p>
  if (!mensen) return <p className="muted">Laden…</p>

  const lang = (m: Mens) => !m.laatst_ingelogd || nu - new Date(m.laatst_ingelogd).getTime() > JAAR
  const z = zoek.trim().toLowerCase()
  const rijen = mensen.filter((m) => {
    if (z && !m.naam.toLowerCase().includes(z) && !m.email.toLowerCase().includes(z)) return false
    if (functieFilter && !(functieFilter === 'geen' ? m.functies.length === 0 : m.functies.includes(functieFilter))) return false
    if (filter === 'actief') return m.actief
    if (filter === 'inactief') return !m.actief
    if (filter === 'lang') return m.actief && m.bevestigd && lang(m)
    if (filter === 'nooit') return !m.bevestigd
    return true
  })
  const tel = {
    actief: mensen.filter((m) => m.actief).length,
    inactief: mensen.filter((m) => !m.actief).length,
    lang: mensen.filter((m) => m.actief && m.bevestigd && lang(m)).length,
    nooit: mensen.filter((m) => !m.bevestigd).length,
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '0 0 12px' }}>
        <button className="btn" onClick={() => setNieuw('een')}>Iemand uitnodigen</button>
        <button className="btn ghost" onClick={() => setNieuw('lijst')}>Een lijst uitnodigen</button>
      </div>
      <div className="inl" style={{ flexWrap: 'wrap', gap: 8, margin: '0 0 6px' }}>
        <input value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek op naam of e-mail" aria-label="Zoek" style={{ flex: '1 1 220px', maxWidth: 360 }} />
        <select value={functieFilter} onChange={(e) => setFunctieFilter(e.target.value)} aria-label="Functie" style={{ flex: '0 1 200px' }}>
          <option value="">Alle functies</option>
          {ALLE.map((f) => <option key={f} value={f}>{ROLNAAM[f]}</option>)}
          <option value="geen">Geen functie</option>
        </select>
      </div>
      <div className="chips">
        {([['actief', 'Actief'], ['nooit', 'Nog nooit ingelogd'], ['lang', 'Langer dan een jaar niet ingelogd'], ['inactief', 'Inactief']] as const).map(([k, v]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {v}<span className="cnt">{tel[k]}</span>
          </button>
        ))}
      </div>
      {filter === 'lang' && <p className="muted small" style={{ marginTop: -6 }}>Hulp bij het jaarlijks nakijken (bijv. in het najaar). Of iemand inactief wordt, beslist een opleider; dat gaat nooit vanzelf.</p>}

      <div className="rows">
        {rijen.map((m) => (
          <button className="row" key={m.id} style={{ gridTemplateColumns: 'minmax(160px,1.2fr) minmax(160px,1fr) minmax(140px,1fr)' }} onClick={() => setBewerk(m)}>
            <div>
              <div style={{ fontWeight: 600 }}>{m.naam}{!m.actief && <span className="pill p-off" style={{ marginLeft: 6 }}>inactief</span>}</div>
              <div className="muted small">{m.email}</div>
            </div>
            <div>{m.functies.length ? m.functies.map((f) => <span key={f} className="pill p-off" style={{ marginRight: 4 }}>{ROLNAAM[f] ?? f}</span>) : <span className="muted small">geen functie</span>}</div>
            <div className="small muted">
              {m.laatst_ingelogd ? 'Laatst ingelogd ' + dag(m.laatst_ingelogd) : m.uitgenodigd_op ? 'Uitgenodigd ' + dag(m.uitgenodigd_op) + (m.uitgenodigd_door ? ' door ' + m.uitgenodigd_door : '') + ' · nog niet ingelogd' : 'Nog niet ingelogd'}
            </div>
          </button>
        ))}
        {!rijen.length && <div className="card muted">Niemand in deze selectie.</div>}
      </div>

      {bewerk && <Bewerken ik={ik} m={bewerk} sluit={() => setBewerk(null)} klaar={async () => { setBewerk(null); await laden() }} />}
      {nieuw === 'een' && <Uitnodigen ik={ik} sluit={() => setNieuw(null)} klaar={async () => { setNieuw(null); await laden() }} />}
      {nieuw === 'lijst' && <LijstUitnodigen ik={ik} sluit={() => { setNieuw(null); laden() }} />}
    </>
  )
}

function Functiekeuze({ ik, gekozen, zet, al = [], zelf = false }: { ik: Ik; gekozen: string[]; zet: (f: string[]) => void; al?: string[]; zelf?: boolean }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
      {ALLE.map((f) => {
        // Je eigen functie opleider, OiO of beheerder haal je niet zelf weg (dat doet een andere beheerder)
        const eigen = zelf && al.includes(f) && ['opleider', 'oio', 'beheerder'].includes(f)
        const mag = magGeven(ik, f) && !eigen
        return (
          <label key={f} className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', opacity: mag ? 1 : 0.5 }}
            title={eigen ? 'Je eigen functie haal je niet weg; vraag het een andere beheerder' : mag ? '' : 'Deze functie geeft alleen een beheerder'}>
            <input type="checkbox" style={{ width: 18, height: 18 }} disabled={!mag} checked={gekozen.includes(f)}
              onChange={(e) => zet(e.target.checked ? [...gekozen, f] : gekozen.filter((x) => x !== f))} />
            {ROLNAAM[f]}{al.includes(f) && !gekozen.includes(f) ? ' (gaat eraf)' : ''}
          </label>
        )
      })}
    </div>
  )
}

// Eén persoon uitnodigen
function Uitnodigen({ ik, sluit, klaar }: { ik: Ik; sluit: () => void; klaar: () => Promise<void> }) {
  const [naam, setNaam] = useState('')
  const [email, setEmail] = useState('')
  const [functies, setFuncties] = useState<string[]>([])
  const [bezig, setBezig] = useState(false)
  const [bestaat, setBestaat] = useState<string | null>(null)

  async function doe() {
    setBezig(true)
    if (bestaat) {
      const f = await voegFunctiesToe(bestaat, functies)
      setBezig(false)
      if (f) return fout(f)
      toast('Functies toegevoegd aan het bestaande account')
      return klaar()
    }
    const r = await functie({ actie: 'uitnodigen', naam: naam.trim(), email: email.trim() })
    if (!r.ok) { setBezig(false); return fout(r.fout ?? 'Uitnodigen lukte niet') }
    if (r.data?.bestaat) {
      setBezig(false)
      setBestaat(r.data.id ?? null)
      return
    }
    const f = await voegFunctiesToe(r.data!.id!, functies)
    setBezig(false)
    if (f) fout('Uitgenodigd, maar de functies lukten niet: ' + f)
    else toast('Uitnodiging verstuurd naar ' + email.trim())
    klaar()
  }

  return (
    <Venster titel="Iemand uitnodigen" ok={bestaat ? 'Functies toevoegen' : 'Uitnodigen'} bezig={bezig}
      okUit={!naam.trim() || !email.trim() || (!!bestaat && !functies.length)} opOk={doe} sluit={sluit}>
      {bestaat && <div className="waarschuwing"><b>Dit account bestaat al.</b> Er wordt geen nieuwe uitnodiging gestuurd; je kunt alleen functies toevoegen.</div>}
      <div className="fld"><span>Naam</span><input value={naam} onChange={(e) => setNaam(e.target.value)} disabled={!!bestaat} /></div>
      <div className="fld"><span>E-mailadres (privé-adres)</span><input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setBestaat(null) }} /></div>
      <div className="fld"><span>Functies</span><Functiekeuze ik={ik} gekozen={functies} zet={setFuncties} /></div>
      <p className="muted small" style={{ margin: 0 }}>
        {bestaat ? '' : 'Diegene krijgt een mail met een knop naar de site. Daarna log je in met je e-mailadres en een code van 6 cijfers. '}
        Wie kaderlid, TiO of HI wordt, krijgt meteen het bijbehorende traject.
      </p>
    </Venster>
  )
}

// Een lijst in één keer uitnodigen: per regel "naam; e-mail; functies"
type Regel = { nr: number; naam: string; email: string; functies: string[]; fout: string | null; uitkomst?: string }
const WOORD: Record<string, string> = {
  kaderlid: 'kaderlid', kader: 'kaderlid', tio: 'tio', hi: 'hi', hoofdinstructeur: 'hi', trainer: 'trainer', i4: 'trainer',
  opleider: 'opleider', oio: 'oio', beheerder: 'beheerder',
}

function leesLijst(tekst: string, ik: Ik): Regel[] {
  const gezien = new Set<string>()
  return tekst.split(/\r?\n/).map((r, i) => ({ r: r.trim(), nr: i + 1 })).filter((x) => x.r).map(({ r, nr }) => {
    const d = r.split(/[;\t]/).map((x) => x.trim())
    const naam = d[0] ?? ''
    const email = (d[1] ?? '').toLowerCase()
    const woorden = (d[2] ?? '').toLowerCase().split(/[\s,/+]+/).filter(Boolean)
    const functies = [...new Set(woorden.map((w) => WOORD[w]).filter(Boolean))]
    const onbekend = woorden.filter((w) => !WOORD[w])
    const fout = !naam ? 'naam ontbreekt'
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'geen geldig e-mailadres'
      : onbekend.length ? 'onbekende functie: ' + onbekend.join(', ')
      : functies.some((f) => !magGeven(ik, f)) ? 'functie ' + functies.filter((f) => !magGeven(ik, f)).map((f) => ROLNAAM[f]).join(', ') + ' geeft alleen een beheerder'
      : gezien.has(email) ? 'dit e-mailadres staat al eerder in de lijst'
      : null
    gezien.add(email)
    return { nr, naam, email, functies, fout }
  })
}

function LijstUitnodigen({ ik, sluit }: { ik: Ik; sluit: () => void }) {
  const [tekst, setTekst] = useState('')
  const [regels, setRegels] = useState<Regel[] | null>(null)
  const [bezig, setBezig] = useState(false)
  const klaar = regels?.every((r) => r.fout || r.uitkomst)

  async function verstuur() {
    if (!regels) return setRegels(leesLijst(tekst, ik))
    setBezig(true)
    const uit = [...regels]
    for (const r of uit) {
      if (r.fout || r.uitkomst) continue
      const a = await functie({ actie: 'uitnodigen', naam: r.naam, email: r.email })
      if (!a.ok) { r.uitkomst = 'mislukt: ' + a.fout; setRegels([...uit]); continue }
      const f = await voegFunctiesToe(a.data!.id!, r.functies)
      r.uitkomst = a.data!.bestaat ? (f ? 'bestond al; functies mislukt: ' + f : 'bestond al: functies toegevoegd') : f ? 'uitgenodigd; functies mislukt: ' + f : 'uitgenodigd'
      setRegels([...uit])
    }
    setBezig(false)
    toast('Klaar met de lijst')
  }

  const goed = regels?.filter((r) => !r.fout).length ?? 0
  return (
    <Venster titel="Een lijst uitnodigen" ok={klaar ? 'Sluiten' : regels ? 'Uitnodigen (' + goed + ')' : 'Controleren'} bezig={bezig}
      okUit={!tekst.trim() || (!!regels && !goed && !klaar)} opOk={klaar ? sluit : verstuur} sluit={sluit}>
      {!regels ? (
        <>
          <p style={{ marginTop: 0 }}>Plak per regel: <b>naam; e-mailadres; functies</b>. Functies: kaderlid, TiO, HI, trainer{ik.beheerder ? ', opleider, OiO, beheerder' : ''} (meer mag, gescheiden door een komma). Een tab werkt ook, dus je kunt kolommen uit Excel plakken.</p>
          <textarea rows={8} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder={'Lotte Jansen; lotte@voorbeeld.nl; kaderlid\nBas de Wit; bas@voorbeeld.nl; HI, trainer'} />
          <p className="muted small" style={{ margin: '6px 0 0' }}>Je ziet eerst een controle; er gaat nog niets weg.</p>
        </>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table className="lb">
              <thead><tr><th>Naam</th><th>E-mail</th><th>Functies</th><th>Stand</th></tr></thead>
              <tbody>
                {regels.map((r) => (
                  <tr key={r.nr}>
                    <td>{r.naam || '–'}</td>
                    <td className="small">{r.email || '–'}</td>
                    <td className="small">{r.functies.map((f) => ROLNAAM[f]).join(', ') || '–'}</td>
                    <td className="small" style={{ color: r.fout || r.uitkomst?.includes('mislukt') ? 'var(--w)' : undefined }}>{r.fout ? 'overgeslagen: ' + r.fout : r.uitkomst ?? 'klaar om uit te nodigen'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!klaar && !bezig && <button className="link small" onClick={() => setRegels(null)}>‹ Lijst aanpassen</button>}
          <p className="muted small" style={{ margin: '6px 0 0' }}>Bestaat een e-mailadres al, dan krijgt diegene geen nieuwe uitnodiging; alleen de functies komen erbij.</p>
        </>
      )}
    </Venster>
  )
}

// Eén persoon bewerken: naam, functies en actief worden in één keer opgeslagen (lukt een deel niet, dan niets).
// Het e-mailadres is het inlogadres: dat wijzig je apart, met een waarschuwing.
const GEVOLG: Record<string, string> = {
  kaderlid: 'ziet het eigen kadertraject niet meer onder Mijn traject',
  tio: 'ziet het eigen trainerstraject niet meer onder Mijn traject',
  hi: 'ziet de kaderleden en de HI-trajecten niet meer',
  trainer: "ziet de TiO's en de CWO C-logboeken niet meer",
  opleider: 'heeft de rechten van een opleider niet meer (Terugblik, go, beheer)',
  oio: 'heeft de rechten van een opleider niet meer (Terugblik, go, beheer)',
  beheerder: 'kan geen opleiders, OiO\'s en beheerders meer aanwijzen',
}

function Bewerken({ ik, m, sluit, klaar }: { ik: Ik; m: Mens; sluit: () => void; klaar: () => Promise<void> }) {
  const [naam, setNaam] = useState(m.naam)
  const [functies, setFuncties] = useState<string[]>(m.functies)
  const [actief, setActief] = useState(m.actief)
  const [bezig, setBezig] = useState(false)
  const [mail, setMail] = useState<{ a: string; b: string } | null>(null)
  const eraf = m.functies.filter((f) => !functies.includes(f))
  const gewijzigd = naam.trim() !== m.naam || actief !== m.actief || eraf.length > 0 || functies.some((f) => !m.functies.includes(f))

  async function opslaan() {
    setBezig(true)
    const { error } = await supabase!.rpc('bewaar_persoon', { p_profiel: m.id, p_naam: naam.trim(), p_functies: functies, p_actief: actief })
    setBezig(false)
    if (error) return fout('Niets opgeslagen: ' + melding(error))
    toast('Opgeslagen')
    klaar()
  }
  async function mailWijzigen() {
    if (!mail) return
    const nieuw = mail.a.trim().toLowerCase()
    setBezig(true)
    const r = await functie({ actie: 'email', id: m.id, email: nieuw })
    setBezig(false)
    if (!r.ok) return fout(r.fout ?? 'E-mailadres wijzigen lukte niet')
    toast('E-mailadres gewijzigd in ' + nieuw)
    klaar()
  }
  async function codeSturen() {
    // Eerst klaarzetten (bevestigen): nodig voor uitnodigingen van vóór 19 december 2026.
    const k = await functie({ actie: 'klaarzetten', id: m.id, email: m.email })
    if (!k.ok) return fout(k.fout ?? 'Klaarzetten lukte niet')
    const { error } = await supabase!.auth.signInWithOtp({ email: m.email, options: { shouldCreateUser: false } })
    if (error) return fout(melding(error))
    toast('Inlogcode gestuurd naar ' + m.email)
  }

  if (mail) {
    const geldig = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.a.trim())
    const gelijk = mail.a.trim().toLowerCase() === mail.b.trim().toLowerCase()
    return (
      <Venster titel={'E-mailadres van ' + m.naam + ' wijzigen'} ok="E-mailadres wijzigen" gevaar bezig={bezig}
        vuil={!!mail.a.trim()} okUit={!geldig || !gelijk || mail.a.trim().toLowerCase() === m.email.toLowerCase()}
        opOk={mailWijzigen} sluit={() => setMail(null)}>
        <div className="waarschuwing">
          <b>Let op:</b> dit is het inlogadres. Na het wijzigen logt {m.naam.split(' ')[0]} alleen nog in met het nieuwe adres.
          Een typfout betekent dat diegene niet meer kan inloggen.
        </div>
        <p className="small" style={{ marginTop: 0 }}>Nu: <b>{m.email}</b></p>
        <div className="fld"><span>Nieuw e-mailadres</span><input type="email" value={mail.a} onChange={(e) => setMail({ ...mail, a: e.target.value })} /></div>
        <div className="fld"><span>Nog een keer, ter controle</span><input type="email" value={mail.b} onChange={(e) => setMail({ ...mail, b: e.target.value })} /></div>
        {mail.b.trim() && !gelijk && <p className="small" style={{ color: 'var(--w)', margin: 0 }}>De twee adressen zijn niet gelijk.</p>}
        <p className="muted small" style={{ margin: '8px 0 0' }}>Daarna kun je bij deze persoon een inlogcode naar het nieuwe adres sturen.</p>
      </Venster>
    )
  }

  return (
    <Venster titel={m.naam} ok="Opslaan" bezig={bezig} vuil={gewijzigd} okUit={!naam.trim() || !gewijzigd} opOk={opslaan} sluit={sluit}>
      <div className="fld"><span>Naam</span><input value={naam} onChange={(e) => setNaam(e.target.value)} /></div>
      <div className="fld">
        <span>E-mailadres (inlogadres)</span>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontWeight: 500 }}>{m.email}</b>
          <button className="link small" style={{ padding: 0 }} onClick={() => setMail({ a: '', b: '' })}>wijzigen</button>
        </div>
      </div>
      <div className="fld"><span>Functies</span><Functiekeuze ik={ik} gekozen={functies} zet={setFuncties} al={m.functies} zelf={m.id === ik.id} /></div>
      {eraf.length > 0 && (
        <div className="waarschuwing">
          <b>Let op:</b> {m.naam.split(' ')[0]} {eraf.map((f) => GEVOLG[f] ?? 'verliest de functie ' + f).join(', en ')}.
          {eraf.some((f) => ['kaderlid', 'tio', 'hi'].includes(f)) && ' Het traject zelf blijft bewaard.'}
        </div>
      )}
      <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '4px 0 10px' }}>
        <input type="checkbox" style={{ width: 18, height: 18 }} checked={!actief} onChange={(e) => setActief(!e.target.checked)} />
        Inactief (niet meer actief bij Vinea). Diegene kan nog inloggen, maar staat niet meer in de lijsten. Alles blijft bewaard.
      </label>
      <div className="muted small">
        {m.laatst_ingelogd ? 'Laatst ingelogd ' + dag(m.laatst_ingelogd) : 'Nog niet ingelogd'}
        {m.uitgenodigd_op && ' · uitgenodigd ' + dag(m.uitgenodigd_op) + (m.uitgenodigd_door ? ' door ' + m.uitgenodigd_door : '')}
        {' · '}<button className="link small" style={{ padding: 0 }} onClick={codeSturen}>inlogcode sturen</button>
      </div>
    </Venster>
  )
}
