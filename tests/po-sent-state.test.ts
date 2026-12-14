import assert from 'node:assert/strict'
import test from 'node:test'
import { poSentState } from '../lib/po-sent-state'

test('a copy of an order already sent says nothing on the order changed', () => {
  const s = poSentState('SENT', new Date('2026-12-09T20:00:00Z'), new Date('2026-12-14T22:36:00Z'))
  assert.equal(s, 'It was already sent, ordered Dec 9, 2026: this copy changed nothing on the order, its date included.')
  assert.doesNotMatch(s, /today|Dec 14/)
  assert.match(poSentState('PARTIALLY_RECEIVED', null), /already partially received: this copy changed nothing/)
})

test('a draft is marked sent, dated today unless it already had a date', () => {
  assert.equal(poSentState('DRAFT', null, new Date('2026-12-14T22:36:00Z')), 'Marked SENT, ordered Dec 14, 2026.')
  assert.equal(poSentState('DRAFT', new Date('2026-12-09T20:00:00Z')), 'Marked SENT; its order date stays Dec 9, 2026.')
})
