import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { owner } from './data/portfolio'
import { canvasFontsReady } from './fonts'
import { logosReady } from './data/logos'
import { CONTACT_CARD_KEY, SECRET_CARD_KEY, type CardSlot } from './three/layout'
import { motionOff } from './three/motion'
import {
  SHIM_COLLAPSE_PX,
  canFullscreen,
  isFullscreen,
  isStandalone,
  needsScrollShim,
  toggleFullscreen,
  tapOrClick,
} from './three/display'
import { CloseIcon, ContactIcon, ExpandIcon, ListIcon, ShrinkIcon } from './components/Icons'
import { IntroDialog } from './components/IntroDialog'
import { PortfolioSections } from './components/PortfolioText'
import { StageBoundary } from './components/StageBoundary'
import { hasWebGL } from './webgl'
import { TextView } from './components/TextView'
import './ui.css'

// three.js and the scene are most of the download, so they load as a separate
// chunk: the page and the welcome card appear first, and the table streams in
// behind them. The card faces are painted onto canvases, which can't swap a
// font or a picture in later the way HTML does, so the table also waits for
// Mulish and the logos.
const Stage = lazy(() =>
  Promise.all([import('./three/load').then((table) => table.loadStage()), canvasFontsReady(), logosReady()]).then(
    ([stage]) => stage,
  ),
)

const DEAL_CUES = ['Deal the flop', 'Deal the turn', 'Deal the river']

function App() {
  const [reducedMotion] = useState(motionOff)
  const [webgl] = useState(hasWebGL)
  // The deal begins once the welcome card is closed and the table is on screen,
  // whichever comes last, so a slow download never skips the opening zoom.
  const [started, setStarted] = useState(false)
  const [tableDrawn, setTableDrawn] = useState(false)
  const dealt = started && tableDrawn
  // The one hand/community card currently lifted to the camera (null = none).
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  // Rounds of betting so far: pre-flop once the hands are dealt, then one for
  // each street. A street plays out in order: players bet (chips), then the
  // dealer burns a card, then the community card is revealed. Each stage lags
  // the press so the three animations run one after another, not all at once.
  const [betStage, setBetStage] = useState(0)
  const [burnStage, setBurnStage] = useState(0)
  const [revealStage, setRevealStage] = useState(0)
  const dealing = useRef(false)
  // 'welcome' on arrival (closing it deals the hand), 'help' when reopened.
  const [intro, setIntro] = useState<'welcome' | 'help' | null>('welcome')
  const [textOpen, setTextOpen] = useState(false)
  // The deck cue waits for the opening deal and the pre-flop bets to finish, so
  // it isn't competing with ten cards flying out of the deck.
  const [cueReady, setCueReady] = useState(false)
  // "Rotate your phone" tip — shown only on portrait phones (via CSS), and
  // dismissible. Rotating to landscape hides it automatically.
  const [rotateTipDismissed, setRotateTipDismissed] = useState(false)
  // Fullscreen is only offered where the API exists (not iPhone Safari).
  const [fsAvailable] = useState(() => canFullscreen() && !isStandalone())
  const [fullscreen, setFullscreen] = useState(false)
  // iPhone browsers have no Fullscreen API, but they *do* retract their own
  // toolbars once the page scrolls. `scrollShim` makes the document a little
  // taller than the viewport so that gesture exists; `chromeHidden` tracks
  // whether the visitor has already taken it.
  const [scrollShim] = useState(needsScrollShim)
  const [chromeHidden, setChromeHidden] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false'
  }, [reducedMotion])

  // Scroll shim: opt the document into a small amount of vertical scroll so
  // mobile Safari retracts its address and tab bars. The scene itself is fixed,
  // so scrolling moves nothing on screen -- it only buys back the chrome's
  // height, which `100dvh` then hands to the canvas.
  useEffect(() => {
    if (!scrollShim) return
    const root = document.documentElement
    root.dataset.scrollShim = 'on'
    const onScroll = () => setChromeHidden(window.scrollY > SHIM_COLLAPSE_PX)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      window.removeEventListener('scroll', onScroll)
      delete root.dataset.scrollShim
    }
  }, [scrollShim])

  // Keep the fullscreen button's icon in step with the actual state (the user
  // can leave fullscreen with Esc or a system gesture).
  useEffect(() => {
    const sync = () => setFullscreen(isFullscreen())
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [])

  // The slot machines' secret card can't be put back until it has come all the
  // way out and turned over: a stray click while it flies up would send it
  // straight back into its machine.
  const [secretLanded, setSecretLanded] = useState(false)
  const canPutBack = focusedKey !== SECRET_CARD_KEY || secretLanded
  const putBack = () => {
    if (canPutBack) setFocusedKey(null)
  }

  // Esc puts a lifted card back. Open dialogs handle Esc themselves.
  const overlayOpen = intro !== null || textOpen
  useEffect(() => {
    if (!focusedKey || overlayOpen || !canPutBack) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocusedKey(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusedKey, overlayOpen, canPutBack])

  const closeIntro = () => {
    setStarted(true)
    setIntro(null)
  }

  useEffect(() => {
    if (!dealt) return
    // Pre-flop: everyone bets as the last hole card lands.
    const bets = window.setTimeout(() => setBetStage(1), 2400)
    const cue = window.setTimeout(() => setCueReady(true), 3600)
    return () => {
      window.clearTimeout(bets)
      window.clearTimeout(cue)
    }
  }, [dealt])

  const openTextView = () => {
    if (intro) closeIntro()
    setTextOpen(true)
  }

  const handleToggle = (slot: CardSlot) => {
    const key = slot.role === 'community' ? slot.id : slot.handId
    setFocusedKey((prev) => (prev === key ? null : key))
  }

  // A seat's nameplate lifts that seat's hand, exactly like clicking its cards.
  const handleSeatSelect = (seatId: string) => {
    setFocusedKey((prev) => (prev === seatId ? null : seatId))
  }

  const handleDeckPress = () => {
    // Nothing to deal until the pre-flop bets are in.
    if (dealing.current || betStage < 1 || revealStage >= 3) return
    dealing.current = true
    // 1) the dealer gathers the pot and players throw in their bets
    setBetStage((s) => Math.min(4, s + 1))
    // 2) the dealer burns a card once the chips have landed
    window.setTimeout(() => setBurnStage((s) => Math.min(3, s + 1)), 1250)
    // 3) the community card is revealed once the burn has landed
    window.setTimeout(() => setRevealStage((s) => Math.min(3, s + 1)), 1950)
    window.setTimeout(() => {
      dealing.current = false
    }, 2050)
  }

  const press = tapOrClick()
  const boardLabel = focusedKey
    ? `${press} anywhere to put it back`
    : revealStage === 0
      ? `${press} a name or hand to look · press the deck to deal the flop`
      : revealStage === 1
        ? 'Press the deck for the turn'
        : revealStage === 2
          ? 'Press the deck for the river'
          : `${press} any card to look`

  // Point at the deck whenever another street can be dealt: hidden while one is
  // still playing out (the chips move first) and while a card is being read.
  const dealCue =
    cueReady && !focusedKey && betStage === revealStage + 1 && revealStage < 3
      ? DEAL_CUES[revealStage]
      : null

  // Shown instead of the table when the browser can't run it.
  const noTable = (
    <div className="no-webgl">
      <p>This browser can't show the 3D table.</p>
      <button type="button" className="intro__btn" onClick={openTextView}>
        View as list
      </button>
    </div>
  )

  return (
    <div className="app-shell">
      {webgl ? (
        <StageBoundary fallback={noTable}>
          <Suspense
            fallback={
              <p className="stage-loading" role="status">
                Shuffling the deck…
              </p>
            }
          >
            <Stage
              dealt={dealt}
              focusedKey={focusedKey}
              betStage={betStage}
              burnStage={burnStage}
              revealStage={revealStage}
              dealCue={dealCue}
              ambient={!overlayOpen}
              onDrawn={() => setTableDrawn(true)}
              onToggle={handleToggle}
              onSelectSeat={handleSeatSelect}
              onDeckPress={handleDeckPress}
              onDismiss={putBack}
              onJackpot={() => {
                setSecretLanded(false)
                setFocusedKey(SECRET_CARD_KEY)
              }}
              onSecretLanded={() => setSecretLanded(true)}
            />
          </Suspense>
        </StageBoundary>
      ) : (
        noTable
      )}

      <header className="scene-hud" aria-hidden={focusedKey ? 'true' : undefined}>
        <span className="scene-hud__kicker">{owner.tagline}</span>
        <strong className="scene-hud__name">{owner.name}</strong>
      </header>

      {!focusedKey && (
        <div className="top-actions">
          {/* The contact card is the last one dealt, so it can also be lifted
              straight off the deck from here. Icon only on phones. */}
          {CONTACT_CARD_KEY && (
            <button type="button" className="top-btn" onClick={() => setFocusedKey(CONTACT_CARD_KEY)} aria-label="Contact">
              <ContactIcon />
              <span className="top-btn__label">Contact</span>
            </button>
          )}
          {/* The label shortens to "List" on phones; the accessible name stays whole. */}
          <button type="button" className="top-btn" onClick={openTextView} aria-label="View as list">
            <ListIcon />
            <span className="top-btn__long">View as list</span>
            <span className="top-btn__short">List</span>
          </button>
        </div>
      )}

      {webgl && (
        <p className={`scene-hint${focusedKey ? ' scene-hint--reading' : ''}`} aria-live="polite">
          {boardLabel}
        </p>
      )}

      {!rotateTipDismissed && !focusedKey && (
        <div className="rotate-tip" role="note">
          <span className="rotate-tip__icon" aria-hidden="true">
            ⟳
          </span>
          <span>Rotate for the best experience</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setRotateTipDismissed(true)}
          >
            <CloseIcon />
          </button>
        </div>
      )}

      <div className="corner-actions">
        {fsAvailable && (
          <button
            className="corner-btn"
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
            title={fullscreen ? 'Exit full screen' : 'Full screen'}
          >
            {fullscreen ? <ShrinkIcon /> : <ExpandIcon />}
          </button>
        )}
        <button
          className="corner-btn corner-btn--help"
          type="button"
          onClick={() => setIntro('help')}
          aria-label="How to play"
          title="How to play"
        >
          ?
        </button>
      </div>

      {scrollShim && !chromeHidden && !intro && !focusedKey && (
        <div className="swipe-tip" role="note">
          <span className="swipe-tip__icon" aria-hidden="true">
            ↑
          </span>
          <span>
            Swipe up for <strong>full screen</strong>
          </span>
        </div>
      )}

      {/* The whole portfolio as text, always in the page for screen readers and
          search engines; the canvas above carries none of it. */}
      <main className="visually-hidden" aria-labelledby="portfolio-title">
        <h1 id="portfolio-title">{owner.name}</h1>
        <p>{owner.tagline}</p>
        <PortfolioSections level={2} idPrefix="pt" untabbable />
      </main>

      {intro && (
        <IntroDialog firstVisit={intro === 'welcome'} onClose={closeIntro} onViewList={openTextView} />
      )}
      {textOpen && <TextView onClose={() => setTextOpen(false)} />}
    </div>
  )
}

export default App
