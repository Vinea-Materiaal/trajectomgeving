import { useState } from 'react'
import type { Ik } from './lib/data'
import Mensen from './Mensen'
import Activiteiten from './Activiteiten'

// ⚙ Beheer: mensen (uitnodigen, functies, actief) en de activiteiten van het jaar.
export default function Beheer({ ik }: { ik: Ik }) {
  const tabs: [string, string][] = [['mensen', 'Mensen'], ...(ik.opleider ? [['activiteiten', 'Activiteiten'] as [string, string]] : [])]
  const [tab, setTab] = useState(tabs[0][0])
  return (
    <>
      <h1 style={{ fontSize: 34 }}>Beheer</h1>
      <div className="tabs">
        {tabs.map(([k, v]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}
      </div>
      {tab === 'mensen' ? <Mensen ik={ik} /> : <Activiteiten />}
    </>
  )
}
