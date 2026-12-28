import { formatNumber } from './numbers'

interface SlideRuleProps {
  /** What has been typed so far: low and high, or a single guess. */
  marks: { label: string; value: number }[]
  /** Shade between the two marks. */
  interval: boolean
  /** Set once revealed: the hairline slides over to it. */
  answer: number | null
  /** How far the glass reaches either side of the hairline, as a ratio (×2 in Fermi mode). */
  glass: number | null
}

/** Powers of ten on show when there is nothing further out to fit in: 1 to 1M, and a little over. */
const HOME: [number, number] = [-0.35, 6.35]
const HOME_SPAN = HOME[1] - HOME[0]

/** Past this many powers of ten, the ticks between them blur together. */
const FINE_SPAN = 16
const MINOR = [2, 3, 4, 5, 6, 7, 8, 9]
const SUFFIX = ['', 'K', 'M', 'B', 'T']
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹'

/** 10^n as it's engraved: 1, 10, 100, 1K … 100T, then 10¹⁵. */
function powerLabel(n: number): string {
  if (n >= 0 && n < 15) return `${10 ** (n % 3)}${SUFFIX[Math.floor(n / 3)]}`
  if (n < 0 && n > -4) return String(10 ** n)
  return `10${n < 0 ? '⁻' : ''}${String(Math.abs(n)).replace(/\d/g, (d) => SUPERSCRIPT[Number(d)])}`
}

/** The stretch of the scale to show, in powers of ten, with room around everything on it. */
function windowFor(logs: number[]): [number, number] {
  if (!logs.length) return HOME
  const lo = Math.min(...logs)
  const hi = Math.max(...logs)
  const room = Math.max(1, (hi - lo) * 0.14)
  if (lo - room >= HOME[0] && hi + room <= HOME[1]) return HOME
  const span = Math.max(HOME_SPAN, hi - lo + room * 2)
  const start = (lo + hi - span) / 2
  return [start, start + span]
}

/**
 * A slide rule: a log scale, where equal distances are equal ratios, which is
 * how both modes score. Guesses move along it as they are typed, and the
 * hairline slides to the answer. Decorative: the same numbers are in the text.
 */
export function SlideRule({ marks, interval, answer, glass }: SlideRuleProps) {
  const [start, end] = windowFor([...marks.map((m) => m.value), ...(answer === null ? [] : [answer])].map(Math.log10))
  const span = end - start
  const at = (log: number) => `${((log - start) / span) * 100}%`
  const wide = (logs: number) => `${(logs / span) * 100}%`

  const first = Math.floor(start) - 1
  const powers = Array.from({ length: Math.ceil(end) - first + 1 }, (_, i) => first + i)
  const every = Math.ceil(span / 9)

  const [low, high] = marks
  const shaded = interval && high && high.value >= low.value

  return (
    <div className="rule" aria-hidden="true">
      <div className="rule__body">
        {/* Under the ticks, like a stripe painted on the rule. */}
        {shaded && (
          <div
            className="rule__range"
            style={{ left: at(Math.log10(low.value)), width: wide(Math.log10(high.value / low.value)) }}
          />
        )}
        {powers.map((n) => (
          <div key={n} className="rule__power" style={{ left: at(n), width: wide(1) }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <path className="rule__major" d="M0 0V34M0 100V66" />
              {span <= FINE_SPAN && (
                <path
                  d={MINOR.map((k) => {
                    const x = Math.log10(k) * 100
                    const long = k === 5 ? 22 : 13
                    return `M${x} 0V${long}M${x} 100V${100 - long}`
                  }).join('')}
                />
              )}
            </svg>
            {n % every === 0 && <span>{powerLabel(n)}</span>}
          </div>
        ))}
      </div>
      {marks.map((m) => (
        <div key={m.label} className="rule__mark" style={{ left: at(Math.log10(m.value)) }}>
          <span>{m.label}</span>
        </div>
      ))}
      {/* Parked off the left end until there is an answer to slide to. */}
      <div
        className={`rule__cursor${answer === null ? ' rule__cursor--parked' : ''}`}
        style={{
          left: answer === null ? '-20%' : at(Math.log10(answer)),
          width: glass ? wide(2 * Math.log10(glass)) : undefined,
        }}
      >
        {answer !== null && <span>{formatNumber(answer)}</span>}
      </div>
    </div>
  )
}
