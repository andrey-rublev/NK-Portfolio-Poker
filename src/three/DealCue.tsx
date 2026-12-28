import { Html } from '@react-three/drei'
import { DECK_POSITION, DECK_TOP } from './layout'

/**
 * A button lying on the deck while there are streets left to deal. It is a real
 * DOM control, so dealing is reachable from the keyboard as well as by pressing
 * the deck, and it stays within the deck, clear of the pot. Kept under the
 * page's own overlays rather than at drei's default z-index.
 */
export function DealCue({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Html position={[DECK_POSITION[0], DECK_TOP[1] + 0.05, DECK_POSITION[2]]} center zIndexRange={[14, 12]}>
      <button type="button" className="deal-cue" onClick={onPress} aria-label={label} title={label}>
        <span className="deal-cue__label">Deal</span>
      </button>
    </Html>
  )
}
