import type { ClientRect, SensorContext } from '@dnd-kit/core'
import { makeApplication } from '@/test/fixtures'
import { adjacentStatus, columnCoordinates, toMove } from './dragEnd'

const card = makeApplication({ status: 'Applied' })
const cardsById = new Map([[card.id, card]])

describe('toMove', () => {
  it('maps a drop on another column to a move', () => {
    expect(toMove({ active: { id: card.id }, over: { id: 'Offer' } }, cardsById)).toEqual({
      card,
      to: 'Offer',
    })
  })

  it('ignores no target, the same column and unknown targets', () => {
    expect(toMove({ active: { id: card.id }, over: null }, cardsById)).toBeNull()
    expect(toMove({ active: { id: card.id }, over: { id: 'Applied' } }, cardsById)).toBeNull()
    expect(toMove({ active: { id: card.id }, over: { id: 'Nowhere' } }, cardsById)).toBeNull()
    expect(toMove({ active: { id: 'unknown-card' }, over: { id: 'Offer' } }, cardsById)).toBeNull()
  })
})

describe('adjacentStatus', () => {
  it('steps one column left or right and stops at the ends', () => {
    expect(adjacentStatus('Applied', 'ArrowRight')).toBe('Interview')
    expect(adjacentStatus('Applied', 'ArrowLeft')).toBe('Saved')
    expect(adjacentStatus('Saved', 'ArrowLeft')).toBeNull()
    expect(adjacentStatus('Withdrawn', 'ArrowRight')).toBeNull()
    expect(adjacentStatus('Applied', 'ArrowDown')).toBeNull()
  })
})

describe('columnCoordinates', () => {
  const rect = (left: number, width: number): ClientRect => ({
    left,
    width,
    top: 100,
    height: 500,
    right: left + width,
    bottom: 600,
  })

  /** A sensor context with two columns, the dragged card over `overId`, from column `own`. */
  function context(overId: string | null, own = 'Saved') {
    return {
      active: { id: card.id, data: { current: { status: own } } },
      over: overId ? { id: overId } : null,
      droppableRects: new Map([
        ['Saved', rect(0, 200)],
        ['Applied', rect(210, 200)],
      ]),
      collisionRect: { left: 10, top: 150, width: 180, height: 60, right: 190, bottom: 210 },
    } as unknown as SensorContext
  }

  const press = (code: string, ctx: SensorContext) =>
    columnCoordinates(new KeyboardEvent('keydown', { code }), {
      active: card.id,
      currentCoordinates: { x: 10, y: 150 },
      context: ctx,
    })

  it('centres the card in the next column and keeps its height', () => {
    // Applied spans 210–410; a 180-wide card centred in it starts at 220.
    expect(press('ArrowRight', context('Saved'))).toEqual({ x: 220, y: 150 })
  })

  it('stays put at the ends and for up and down', () => {
    expect(press('ArrowLeft', context('Saved'))).toBeUndefined()
    expect(press('ArrowUp', context('Saved'))).toBeUndefined()
    expect(press('ArrowDown', context('Saved'))).toBeUndefined()
  })

  it("uses the card's own column when it isn't over one yet", () => {
    expect(press('ArrowRight', context(null, 'Saved'))).toEqual({ x: 220, y: 150 })
  })
})
