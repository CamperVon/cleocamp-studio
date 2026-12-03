import { test } from 'node:test'
import assert from 'node:assert/strict'
import { thinVariants, thinText, thinAlert, shopPace, HEADS_UP_DAYS } from '../lib/forecast'
import { stockItem } from '../lib/mouse/daily-cheese'

// 17 Nov 2026: the dress as a whole had months of cover while two sizes had
// 4 left each, selling about 9 a month. Nothing said so; Jane saw it by eye.
// 3 Dec 2026: the Champagne Bean Bag, about 3 a month, sold out unwarned.

const v = (id: string, onHand: number | null, perMonth: number, incoming = 0) =>
  ({ id, label: id, onHand, ratePerDay: perMonth / 30, incoming })

test('a size that runs out before a new run could land is flagged urgent, thinnest first', () => {
  const r = thinVariants([v('Black / 1', 95, 3), v('Black / 2', 4, 9), v('Black / 3', 4, 6)], 60)
  assert.deepEqual(r.map((x) => x.id), ['Black / 2', 'Black / 3'])
  assert.equal(r[0].perMonth, 9)
  assert.equal(Math.round(r[0].daysLeft), 13)
  assert.equal(r[0].urgent, true)
})

test('a size is flagged a month before the lead time, as a heads-up, not urgent', () => {
  // 35 days: 7 left at 6 a month, lead 21 days. Old rule: silent until day 21.
  const r = thinVariants([v('Champagne / Petite', 7, 6)], 21)
  assert.equal(r.length, 1)
  assert.equal(r[0].urgent, false)
  // 70 days at 3 a month is beyond lead + HEADS_UP_DAYS (51): not yet.
  assert.ok(70 > 21 + HEADS_UP_DAYS)
  assert.equal(thinVariants([v('Champagne / Petite', 7, 3)], 21).length, 0)
})

test('a steady 3-a-month seller is watched (the Champagne Bean Bag)', () => {
  const r = thinVariants([v('Champagne / Petite', 3, 3)], 35)
  assert.equal(r.length, 1)
  assert.equal(r[0].urgent, true)
})

test('pre-sale stock below zero reads as sold out with pre-orders owed', () => {
  const [r] = thinVariants([v('Champagne / Petite', -4, 3)], 35)
  assert.equal(r.daysLeft, 0)
  assert.equal(thinText(r), 'Champagne / Petite: sold out with 4 on pre-order, about 3 a month')
})

test('what is on order for that size counts', () => {
  assert.equal(thinVariants([v('Black / 2', 4, 9, 50)], 60).length, 0)
})

test('slow sellers, retired sizes and unknown counts are left out', () => {
  assert.equal(thinVariants([v('Red / 6', 0, 1), v('Red / 5', 0, 0), v('Red / 4', null, 20)], 60).length, 0)
})

test('with no lead time, 30 days is the lead and the heads-up is added on', () => {
  assert.equal(thinVariants([v('A', 12, 15)], null)[0].urgent, true) // 24 days
  assert.equal(thinVariants([v('A', 20, 15)], null)[0].urgent, false) // 40 days
  assert.equal(thinVariants([v('A', 40, 15)], null).length, 0) // 80 days
})

test('the pace is the higher of the recent weighted rate and the flat 90 days', () => {
  const now = Date.UTC(2026, 11, 3)
  const d = (daysAgo: number, n: number) => ({ date: new Date(now - daysAgo * 864e5 + 3600e3), unitsSold: n })
  // Sold 9 over Sept to Nov, nothing in the last fortnight.
  const rows = [d(80, 3), d(60, 3), d(40, 3)]
  assert.ok(Math.abs(shopPace(rows, now) - 9 / 90) < 1e-9)
})

test('the line reads plainly', () => {
  assert.equal(thinText({ label: 'Black / 2', onHand: 4, daysLeft: 13.3, perMonth: 9 }), 'Black / 2: 4 left, about 9 a month, out in about 13 days')
  assert.equal(thinText({ label: 'Black / 3', onHand: 30, daysLeft: 50, perMonth: 18 }), 'Black / 3: 30 left, about 18 a month, out in about 7 weeks')
  assert.equal(thinText({ label: 'White / 1', onHand: 0, daysLeft: 0, perMonth: 5 }), 'White / 1: sold out, about 5 a month')
})

test('the alert says what to do', () => {
  const t = { label: 'Champagne / Petite', onHand: 5, daysLeft: 50, perMonth: 3, urgent: false }
  assert.match(thinAlert('Bean Bag', [t]), /^Bean Bag is getting low by size: .*still time to restock/)
  assert.match(thinAlert('Bean Bag', [{ ...t, urgent: true }]), /running out by size: .*decide on a restock now\.$/)
})

test('stock alerts become Daily Cheese lines that open the product', () => {
  const today = new Date('2026-12-03T00:00:00Z')
  const low = stockItem({ dedupeKey: 'thin:p1', severity: 'WARNING', message: 'Bean Bag is getting low by size: x.' }, today)
  assert.equal(low.tag, 'LOW')
  assert.equal(low.href, 'https://admin.cleocamp.com/products#rec-p1')
  assert.equal(stockItem({ dedupeKey: 'thin:p1', severity: 'URGENT', message: 'm' }, today).tag, 'RESTOCK')
  const comp = stockItem({ dedupeKey: 'order:c1', severity: 'URGENT', message: 'Order Magnets by 2026-12-09. Using 0.6 magnet a day, 30 available.' }, today)
  assert.equal(comp.tag, 'REORDER')
  assert.equal(comp.href, 'https://admin.cleocamp.com/components#rec-c1')
})
