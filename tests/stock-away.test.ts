import assert from 'node:assert/strict'
import test from 'node:test'
import { tracksStockLeaving } from '../lib/stock-away'
import { shelfCountTarget } from '../lib/stock-push'

test('a question about pop-up stock still to come off is caught', () => {
  assert.equal(tracksStockLeaving('Tutus going to NYC in suitcase: 4 black, 5 white, 5 pink. Take off stock once booked in?'), true)
  assert.equal(tracksStockLeaving('Sweaters on consignment at Yesterday Tomorrow — remove from stock'), true)
})

test('ordinary questions are left alone', () => {
  assert.equal(tracksStockLeaving('Record the 20 Sept QuickBooks P&L?'), false)
  assert.equal(tracksStockLeaving('Which buttons for the Tutu, 12L or 14L?'), false)
})

test('a count that includes pieces away from the studio counts only what is here', () => {
  // Cleo, 8 Dec 2026: 7 Pink S/M counted, 5 of them at the NYC pop-up.
  assert.deepEqual(shelfCountTarget({ counted: 7, awayQty: 5, committed: 0 }), { target: 2, explain: '7 counted, 5 of them away from the studio, so 2 here' })
})

test('a shelf count with orders waiting asks whether it includes them', () => {
  // Jane, 10 Dec 2026: 4 Black S/M Tutus on the shelf, 4 orders not shipped.
  const r = shelfCountTarget({ counted: 4, committed: 4 })
  assert.ok('ask' in r)
  assert.equal((shelfCountTarget({ counted: 4, committed: 4, includesUnshipped: true }) as { target: number }).target, 0)
  assert.equal((shelfCountTarget({ counted: 4, committed: 4, includesUnshipped: false }) as { target: number }).target, 4)
})

test('nothing waiting: the count is the number for sale', () => {
  assert.equal((shelfCountTarget({ counted: 6, committed: 0 }) as { target: number }).target, 6)
})

test('more away than counted is a question, not a number', () => {
  assert.ok('ask' in shelfCountTarget({ counted: 3, awayQty: 5, committed: 0 }))
})
