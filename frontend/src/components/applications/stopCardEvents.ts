import type { SyntheticEvent } from 'react'

/**
 * Handlers that keep an event from reaching the board card around it. The card listens for
 * clicks (open the detail page), mouse and touch presses (start a drag) and Space/Enter (start
 * a keyboard drag). Only propagation is stopped, never the default action, so menus and links
 * still work. A menu's content renders in a portal, but React bubbles its events through the
 * component tree, so the card would hear those too without this.
 */
const stop = (event: SyntheticEvent) => event.stopPropagation()

export const STOP_CARD_EVENTS = {
  onClick: stop,
  onKeyDown: stop,
  onMouseDown: stop,
  onTouchStart: stop,
}
