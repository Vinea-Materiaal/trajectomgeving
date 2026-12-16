// Kleine bouwstenen die in de demo steeds terugkomen.

// Gekleurd vakje met de modulecode (kleur per module, zoals in het traject-document)
export function Tag({ code, klein }: { code: string; klein?: boolean }) {
  const kleur = ['A', 'B', 'C', 'D', 'E'].includes(code) ? code : 'A'
  return (
    <span
      className="tag"
      aria-hidden="true"
      style={{ background: `var(--${kleur}b)`, borderColor: `var(--${kleur})`, ...(klein ? { width: 24, height: 24, fontSize: 12 } : {}) }}
    >
      {code}
    </span>
  )
}

// Voortgangsbalk: beheerst (donker) en mee bezig (licht) van n
export function Balk({ d, b, n }: { d: number; b: number; n: number }) {
  const p = (x: number) => (n ? (x / n) * 100 : 0) + '%'
  return (
    <div className="bar" role="img" aria-label={`${d} van ${n} beheerst, ${b} mee bezig`}>
      <i className="d" style={{ width: p(d) }} />
      <i className="b" style={{ width: p(b) }} />
    </div>
  )
}
