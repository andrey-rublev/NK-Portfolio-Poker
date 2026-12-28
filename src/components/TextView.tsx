import { useEffect, useRef, useState } from 'react'
import { SECTIONS, owner } from '../data/portfolio'
import { CloseIcon } from './Icons'
import { Modal } from './Modal'
import { PortfolioSections } from './PortfolioText'

const PREFIX = 'tv'

/** The "View as list" panel: every section as one scrollable page. */
export function TextView({ onClose }: { onClose: () => void }) {
  // Focus lands on the scrolling body, so the arrow keys and Page Down scroll
  // it straight away and a screen reader starts reading from the top.
  const body = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  const [current, setCurrent] = useState(SECTIONS[0].id)
  // A section picked from the row stays marked until the visitor scrolls: the
  // last few are too short to ever reach the top.
  const picked = useRef(false)
  const unpick = () => {
    picked.current = false
  }

  // The section being read is the last one whose title has reached the top; at
  // the very bottom it is the last section, which may never get that far up.
  const track = () => {
    const el = body.current
    if (!el || picked.current) return
    const top = el.getBoundingClientRect().top + 72
    const reached = SECTIONS.filter(
      (s) => (document.getElementById(`${PREFIX}-${s.id}`)?.getBoundingClientRect().top ?? Infinity) <= top,
    )
    const atEnd = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2
    setCurrent((atEnd ? SECTIONS[SECTIONS.length - 1] : (reached.at(-1) ?? SECTIONS[0])).id)
  }

  // Keep the current section's link in view where the row scrolls sideways.
  useEffect(() => {
    const row = nav.current
    const link = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && link) row.scrollTo({ left: link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2, behavior: 'smooth' })
  }, [current])

  const jump = (id: string) => {
    picked.current = true
    setCurrent(id)
    document.getElementById(`${PREFIX}-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <Modal labelledBy="text-view-title" className="text-view" initialFocus={body} onClose={onClose}>
      <div className="text-view__panel">
        <header className="text-view__header">
          <div>
            <p className="text-view__kicker">{owner.tagline}</p>
            <h2 id="text-view-title" className="text-view__title">
              {owner.name}
            </h2>
          </div>
          <button type="button" className="text-view__close" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        <nav ref={nav} className="text-view__nav" aria-label="Sections">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" onClick={() => jump(s.id)} aria-current={s.id === current ? 'true' : undefined}>
              {s.label}
            </button>
          ))}
        </nav>
        <div ref={body} className="text-view__body" tabIndex={-1} onScroll={track} onWheel={unpick} onPointerDown={unpick} onKeyDown={unpick}>
          <PortfolioSections level={3} idPrefix={PREFIX} showPhoto />
          <button type="button" className="text-view__back" onClick={onClose}>
            Back to the table
          </button>
        </div>
      </div>
    </Modal>
  )
}
