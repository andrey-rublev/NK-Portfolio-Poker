import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { CATEGORY_LABELS, DIFFICULTIES, QUESTIONS, type Category, type Difficulty, type Question } from './questions'
import { SlideRule } from './SlideRule'
import { formatNumber, numberInWords, parseGuess } from './numbers'
import { averageWidth, emptyStats, hitRate, loadStats, record, saveStats, type Mode, type Tally } from './stats'
import '@fontsource-variable/archivo/wdth.css'
import './estimathon.css'

const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[]
const TIMERS = [0, 30, 60, 120]

const MODES: { id: Mode; title: string }[] = [
  { id: 'interval', title: 'Estimathon' },
  { id: 'single', title: 'Fermi' },
]

/** In Fermi mode, a guess within this many times of the answer counts as close. */
const CLOSE = 2

const MODE_KEY = 'estimathon-mode'

function savedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'single' ? 'single' : 'interval'
  } catch {
    return 'interval'
  }
}

interface Result {
  low: number | null
  high: number | null
  guess: number | null
  hit: boolean
  timedOut: boolean
}

const percent = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`)
/** A ratio, with decimals only while they mean something: ×1.45, ×12.5, ×100,000. */
const ratioText = (r: number) => `×${formatNumber(Number(r.toFixed(r < 10 ? 2 : r < 100 ? 1 : 0)))}`
const times = (r: number | null) => (r === null ? '—' : ratioText(r))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const capitalise = (s: string) => s[0].toUpperCase() + s.slice(1)
/** How many times off a guess is: 1 is exact, 2 is double or half. */
const timesOff = (guess: number, answer: number) => Math.max(guess / answer, answer / guess)

/** A fresh random order of every question (Fisher–Yates), so “Next” mixes categories. */
function shuffled(list: Question[]) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function Amount({ n, unit }: { n: number; unit: string }) {
  const inWords = numberInWords(n)
  return (
    <>
      {formatNumber(n)} {unit}
      {inWords && <span className="est__words"> ({inWords})</span>}
    </>
  )
}

function verdict(mode: Mode, result: Result, answer: number) {
  const late = result.timedOut ? ' (time ran out)' : ''
  if (mode === 'single') {
    if (result.guess === null) return 'Time’s up, with no guess in.'
    const off = timesOff(result.guess, answer)
    if (off < 1.005) return 'Spot on!'
    return `You landed ${ratioText(off)} ${result.guess < answer ? 'too low' : 'too high'}${off <= CLOSE ? ': close!' : '.'}${late}`
  }
  if (result.hit) return 'Hit: the answer is inside your interval.'
  if (result.low === null || result.high === null) return 'Time’s up, with no interval in.'
  return `Miss: the answer is ${answer < result.low ? 'below' : 'above'} your interval${late}.`
}

export default function EstimathonPage() {
  const [mode, setMode] = useState<Mode>(savedMode)
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all')
  const [timer, setTimer] = useState(0)
  const [deck] = useState(() => shuffled(QUESTIONS))
  const [questionId, setQuestionId] = useState(deck[0].id)
  const [low, setLow] = useState('')
  const [high, setHigh] = useState('')
  const [guess, setGuess] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [stats, setStats] = useState(() => loadStats(mode))

  const firstRef = useRef<HTMLInputElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const focusFirst = useRef(false)

  const filtered = useMemo(
    () =>
      deck.filter(
        (q) => (category === 'all' || q.category === category) && (difficulty === 'all' || q.difficulty === difficulty),
      ),
    [deck, category, difficulty],
  )
  const index = filtered.findIndex((q) => q.id === questionId)
  const question = filtered[index] as Question | undefined

  useEffect(() => {
    const title = document.title
    document.title = 'Estimathon practice | Nikhil Kolli'
    // The page is light where the rest of the site is dark, browser bars included.
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const themeColor = theme?.content
    if (theme) theme.content = '#e6ecf2'
    return () => {
      document.title = title
      if (theme && themeColor) theme.content = themeColor
    }
  }, [])

  useEffect(() => saveStats(mode, stats), [mode, stats])

  /** Puts a fresh question up, with the countdown (if any) restarted. */
  const show = (q: Question | undefined) => {
    if (q) setQuestionId(q.id)
    setLow('')
    setHigh('')
    setGuess('')
    setError(null)
    setResult(null)
    setNow(Date.now())
    setDeadline(timer ? Date.now() + timer * 1000 : null)
    focusFirst.current = true
  }

  // Moving on puts the cursor back in the first box (but not on arrival, where
  // a phone would throw its keyboard up over the page).
  useEffect(() => {
    if (focusFirst.current) firstRef.current?.focus()
    focusFirst.current = false
  }, [questionId, result])

  useEffect(() => {
    if (!result) return
    // The Next button takes Reveal's place, so bring the whole card into view
    // rather than just the button.
    nextRef.current?.focus({ preventScroll: true })
    cardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [result])

  const reveal = (timedOut: boolean) => {
    if (!question || result) return
    if (mode === 'single') {
      let g = parseGuess(guess)
      if (!timedOut) {
        if (g === null) return setError('Enter your guess as a number, like 2500000, 2.5e6 or 2.5m.')
        if (g <= 0) return setError('Your guess has to be above zero.')
      } else if (g === null || g <= 0) {
        g = null
      }
      const off = g === null ? null : timesOff(g, question.answer)
      const hit = off !== null && off <= CLOSE
      setResult({ low: null, high: null, guess: g, hit, timedOut })
      setStats((s) => record(s, question.category, hit, off))
    } else {
      let lo = parseGuess(low)
      let hi = parseGuess(high)
      if (!timedOut) {
        if (lo === null || hi === null) return setError('Enter both guesses as numbers, like 2500000, 2.5e6 or 2.5m.')
        if (lo <= 0) return setError('The low guess has to be above zero.')
        if (hi < lo) return setError('The high guess can’t be below the low guess.')
      } else if (lo === null || hi === null || lo <= 0 || hi < lo) {
        lo = hi = null
      }
      const hit = lo !== null && hi !== null && lo <= question.answer && question.answer <= hi
      setResult({ low: lo, high: hi, guess: null, hit, timedOut })
      setStats((s) => record(s, question.category, hit, lo !== null && hi !== null ? hi / lo : null))
    }
    setError(null)
    setDeadline(null)
  }

  // The countdown submits whatever is in the boxes when it runs out.
  const revealRef = useRef(reveal)
  useLayoutEffect(() => {
    revealRef.current = reveal
  })
  useEffect(() => {
    if (deadline === null) return
    const id = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= deadline) revealRef.current(true)
    }, 250)
    return () => window.clearInterval(id)
  }, [deadline])

  const next = () => show(filtered[(index + 1) % filtered.length])
  const random = () => {
    const others = filtered.filter((q) => q.id !== questionId)
    show(others.length ? others[Math.floor(Math.random() * others.length)] : filtered[0])
  }

  // Enter moves on from a revealed answer wherever focus is (buttons, links and
  // menus keep their own Enter).
  useEffect(() => {
    if (!result) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || (e.target as Element).closest?.('button, a, select, input')) return
      e.preventDefault()
      nextRef.current?.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [result])

  const changeMode = (m: Mode) => {
    setMode(m)
    setStats(loadStats(m))
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      // The choice just won't be remembered.
    }
    // The same question, asked afresh in the new format.
    show(question)
    focusFirst.current = false
  }

  const changeFilter = (nextCategory: Category | 'all', nextDifficulty: Difficulty | 'all') => {
    setCategory(nextCategory)
    setDifficulty(nextDifficulty)
    const list = deck.filter(
      (q) =>
        (nextCategory === 'all' || q.category === nextCategory) &&
        (nextDifficulty === 'all' || q.difficulty === nextDifficulty),
    )
    if (list.some((q) => q.id === questionId)) return
    show(list[0])
    // Leave focus on the menu that was just changed.
    focusFirst.current = false
  }

  const changeTimer = (seconds: number) => {
    setTimer(seconds)
    if (!result) {
      setNow(Date.now())
      setDeadline(seconds ? Date.now() + seconds * 1000 : null)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    reveal(false)
  }

  const resetStats = () => {
    const name = mode === 'single' ? 'Fermi' : 'Estimathon'
    if (window.confirm(`Reset your ${name} progress? This can’t be undone.`)) setStats(emptyStats())
  }

  const remaining = deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000))
  const ratio = result?.low && result.high ? result.high / result.low : null
  const off = result?.guess && question ? timesOff(result.guess, question.answer) : null
  const single = mode === 'single'
  const hitLabel = single ? `Within ×${CLOSE}` : 'Hit rate'
  const widthLabel = single ? 'Average miss' : 'Average width'

  // Only categories with something to show; ten rows of zeros say nothing.
  const practised = CATEGORIES.filter((c) => stats.byCategory[c]?.attempts)

  // What's typed so far, for the rule: anything that reads as a number above zero.
  const typed = single ? [{ label: 'You', raw: guess }] : [{ label: 'Low', raw: low }, { label: 'High', raw: high }]
  const marks = typed.flatMap(({ label, raw }) => {
    const value = parseGuess(raw)
    return value && value > 0 ? [{ label, value }] : []
  })

  const statRow = (label: string, t: Tally | undefined) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td>{t?.attempts ?? 0}</td>
      <td>{percent(t ? hitRate(t) : null)}</td>
      <td>{times(t ? averageWidth(t) : null)}</td>
    </tr>
  )

  const input = (label: string, value: string, set: (v: string) => void, first: boolean) => (
    <label className="est__field est__field--guess">
      <span>{label}</span>
      <input
        ref={first ? firstRef : undefined}
        enterKeyHint="go"
        value={value}
        onChange={(e) => set(e.target.value)}
        readOnly={!!result}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={result ? undefined : 'est-hint'}
        aria-invalid={!!error}
      />
    </label>
  )

  return (
    <div className="est">
      <header className="est__bar">
        <a className="est__back" href={import.meta.env.BASE_URL}>
          ← Back to the table
        </a>
        <h1 className="est__title">Estimathon practice</h1>
        <fieldset className="est__modes">
          <legend className="est__sr">Game mode</legend>
          {MODES.map((m) => (
            <label key={m.id} className="est__mode">
              <input type="radio" name="est-mode" value={m.id} checked={mode === m.id} onChange={() => changeMode(m.id)} />
              <span>{m.title}</span>
            </label>
          ))}
        </fieldset>
      </header>

      <main>
        <section className="est__filters" aria-label="Question options">
          <label className="est__pick">
            <span>Category</span>
            <select value={category} onChange={(e) => changeFilter(e.target.value as Category | 'all', difficulty)}>
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="est__pick">
            <span>Difficulty</span>
            <select value={difficulty} onChange={(e) => changeFilter(category, e.target.value as Difficulty | 'all')}>
              <option value="all">Any difficulty</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {capitalise(d)}
                </option>
              ))}
            </select>
          </label>
          <label className="est__pick">
            <span>Timer</span>
            <select value={timer} onChange={(e) => changeTimer(Number(e.target.value))}>
              {TIMERS.map((t) => (
                <option key={t} value={t}>
                  {t ? `${t} seconds` : 'Off'}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="est__btn est__btn--quiet" onClick={random} disabled={!filtered.length}>
            Random question
          </button>
        </section>

        {question ? (
          <article ref={cardRef} className="est__question" aria-labelledby="est-prompt">
            <div className="est__ask">
              <p className="est__meta">
                <span>
                  {CATEGORY_LABELS[question.category]}, {question.difficulty}
                </span>
                <span className="est__count">
                  {index + 1} of {filtered.length}
                </span>
                {remaining !== null && (
                  <span className={`est__timer${remaining <= 10 ? ' est__timer--low' : ''}`} role="timer" aria-label="Time left">
                    {clock(remaining)}
                  </span>
                )}
              </p>
              <h2 id="est-prompt" className="est__prompt">
                {question.prompt}
              </h2>

              <form className={`est__form${single ? ' est__form--single' : ''}`} onSubmit={submit} noValidate>
                {single ? (
                  input('Your guess', guess, setGuess, true)
                ) : (
                  <>
                    {input('Low guess', low, setLow, true)}
                    {input('High guess', high, setHigh, false)}
                  </>
                )}
                {result ? (
                  <button key="next" ref={nextRef} type="button" className="est__btn" onClick={next}>
                    Next question
                  </button>
                ) : (
                  <button key="reveal" type="submit" className="est__btn">
                    {single ? 'Lock it in' : 'Reveal'}
                  </button>
                )}
              </form>
              {!result && (
                <p id="est-hint" className={error ? 'est__error' : 'est__hint'} role={error ? 'alert' : undefined}>
                  {error ?? (
                    <>
                      Answer in <strong>{question.unit}</strong>. You can type 2,500,000 or 2.5m or 2.5e6.
                    </>
                  )}
                </p>
              )}
            </div>

            <SlideRule
              marks={marks}
              interval={!single}
              answer={result ? question.answer : null}
              glass={single ? CLOSE : null}
            />

            <div className="est__below" aria-live="polite">
              {result ? (
                <section key={question.id} className="est__result" aria-label="Answer">
                  <div>
                    <p className={`est__verdict est__verdict--${result.hit ? 'hit' : 'miss'}`}>
                      {verdict(mode, result, question.answer)}
                    </p>
                    <p className="est__answer">
                      <span className="est__sr">True answer: </span>
                      <Amount n={question.answer} unit={question.unit} />
                    </p>
                    <dl className="est__facts">
                      {result.guess !== null && (
                        <div>
                          <dt>Your guess</dt>
                          <dd>{formatNumber(result.guess)}</dd>
                        </div>
                      )}
                      {off !== null && (
                        <div>
                          <dt>How far off</dt>
                          <dd>{times(off)}, where ×1 is exact</dd>
                        </div>
                      )}
                      {result.low !== null && result.high !== null && (
                        <div>
                          <dt>Your interval</dt>
                          <dd>
                            {formatNumber(result.low)} to {formatNumber(result.high)}
                          </dd>
                        </div>
                      )}
                      {ratio !== null && (
                        <div>
                          <dt>Width (high ÷ low)</dt>
                          <dd>
                            {times(ratio)}, scores as {formatNumber(Math.floor(ratio))} in Estimathon
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt>Source</dt>
                        <dd>{question.answerSource}</dd>
                      </div>
                    </dl>
                  </div>
                  <div>
                    <h3 className="est__guide-title">Napkin math</h3>
                    <ol className="est__guide">
                      {question.guide.map((g) => (
                        <li key={g.step}>
                          <strong>{g.step}</strong>
                          <span>{g.source}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </section>
              ) : (
                <p className="est__how">
                  {single
                    ? `Make one guess. You’re scored by how many times off it is: ×1 is exact, and anything within ×${CLOSE} is close. No looking things up.`
                    : 'Give a low and a high guess. You score a hit when the true answer lands between them, and the tighter the interval, the better.'}
                </p>
              )}
            </div>
          </article>
        ) : (
          <p className="est__empty">No questions match those filters. Pick another category or difficulty.</p>
        )}

        <section className="est__stats" aria-labelledby="est-stats-title">
          <div className="est__stats-head">
            <h2 id="est-stats-title">Your {single ? 'Fermi' : 'Estimathon'} progress</h2>
            {stats.total.attempts > 0 && (
              <button type="button" className="est__btn est__btn--quiet" onClick={resetStats}>
                Reset progress
              </button>
            )}
          </div>
          {stats.total.attempts > 0 ? (
            <>
              <div className="est__table-wrap">
                <table className="est__table">
                  <caption className="est__sr">Progress by category</caption>
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col">Answered</th>
                      <th scope="col">{hitLabel}</th>
                      <th scope="col">{widthLabel}</th>
                    </tr>
                  </thead>
                  <tbody>{practised.map((c) => statRow(CATEGORY_LABELS[c], stats.byCategory[c]))}</tbody>
                  <tfoot>{statRow('Overall', stats.total)}</tfoot>
                </table>
              </div>
              <p className="est__note">
                {single
                  ? 'Average miss is the geometric mean of how many times off each guess was, so one wild guess doesn’t swamp the rest.'
                  : 'Average width is the geometric mean of high ÷ low, so one very wide interval doesn’t swamp the rest.'}{' '}
                Each mode keeps its own progress, saved in this browser only.
              </p>
            </>
          ) : (
            <p className="est__note">
              Answer a question and your {single ? 'average miss' : 'hit rate'} shows up here, by category. It’s saved in this
              browser only.
            </p>
          )}
        </section>
      </main>
    </div>
  )
}
