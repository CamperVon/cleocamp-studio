import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onHandGate, stockCheckText, describedComponent, STALE_DAYS } from '../lib/po-on-hand'

const today = new Date('2026-12-09T20:00:00Z')
const rib = {
  name: 'Fine rib cotton', unitOfMeasure: 'yard', purchaseUnit: 'roll', unitsPerPurchaseUnit: '75',
  holdings: [{ place: 'Empire Sewing', qty: 300, countedAt: new Date('2026-10-05T19:00:00Z') }],
}

test('PO 2429: the full 700 yd with 300 yd held at the sewer is refused', () => {
  const r = onHandGate(rib, { qty: 700, unit: 'yards' }, today)
  assert.ok('error' in r)
  assert.match(r.error, /300 yard/)
  assert.match(r.error, /Empire Sewing/)
  assert.match(r.error, /totalNeeded/)
})

test('giving the need caps the order at need less what is held', () => {
  const over = onHandGate(rib, { qty: 700, unit: 'yards', totalNeeded: 700 }, today)
  assert.ok('error' in over)
  assert.match(over.error, /at most 400 yards/)
  const ok = onHandGate(rib, { qty: 400, unit: 'yards', totalNeeded: 700 }, today)
  assert.ok('ok' in ok)
  assert.equal(ok.deducted, 300)
  assert.match(ok.summary!, /needed 700 yards, 300 yard already held taken off/)
  assert.match(ok.summary!, /ordering 400 yards/)
})

test('a smaller order always passes: the need is the person\'s', () => {
  const r = onHandGate(rib, { qty: 300, unit: 'yards', totalNeeded: 700 }, today)
  assert.ok('ok' in r)
  assert.match(r.summary!, /person's call/)
})

test('rolls convert to yards and round up to a whole roll', () => {
  // need 10 rolls (750 yd), 300 yd held: 450 yd left = 6 rolls
  assert.ok('ok' in onHandGate(rib, { qty: 6, unit: 'rolls', totalNeeded: 10 }, today))
  assert.ok('error' in onHandGate(rib, { qty: 7, unit: 'rolls', totalNeeded: 10 }, today))
  // need 9 rolls (675), 300 held: 375 yd = 5 rolls exactly; 4.6 would round to 5
  const odd = { ...rib, holdings: [{ place: 'Empire Sewing', qty: 330, countedAt: today }] }
  assert.ok('ok' in onHandGate(odd, { qty: 5, unit: 'rolls', totalNeeded: 9 }, today))
})

test('stock that covers the need refuses any order without a reason', () => {
  const r = onHandGate(rib, { qty: 100, unit: 'yards', totalNeeded: 250 }, today)
  assert.ok('error' in r)
  assert.match(r.error, /covers it/)
})

test('a stated reason lets the full amount through, and says so', () => {
  const r = onHandGate(rib, { qty: 700, unit: 'yards', keepStockReason: 'the 300 yd is for the long sleeve run' }, today)
  assert.ok('ok' in r)
  assert.equal(r.deducted, 0)
  assert.match(r.summary!, /without taking off the 300 yard/)
  assert.match(r.summary!, /long sleeve/)
})

test('stock held at more than one place is all counted', () => {
  const two = { ...rib, holdings: [...rib.holdings, { place: 'Studio', qty: 50, countedAt: today }, { place: 'Staples', qty: -20, countedAt: today }] }
  const r = onHandGate(two, { qty: 351, unit: 'yards', totalNeeded: 700 }, today)
  assert.ok('error' in r)
  assert.match(r.error, /350 yard/)
  assert.match(r.error, /at most 350 yards/)
})

test('nothing held: no check, no summary', () => {
  const none = { ...rib, holdings: [{ place: 'Empire Sewing', qty: 0, countedAt: today }] }
  const r = onHandGate(none, { qty: 700, unit: 'yards' }, today)
  assert.deepEqual(r, { ok: true, summary: null, stale: [], deducted: 0 })
})

test('a count older than a month is taken off but flagged to check', () => {
  const r = onHandGate(rib, { qty: 400, unit: 'yards', totalNeeded: 700 }, today)
  assert.ok('ok' in r)
  assert.equal(r.stale.length, 1)
  assert.match(r.stale[0], /65 days ago, check it is still there/)
  const fresh = { ...rib, holdings: [{ place: 'Empire Sewing', qty: 300, countedAt: new Date(today.getTime() - (STALE_DAYS - 1) * 864e5) }] }
  const f = onHandGate(fresh, { qty: 400, unit: 'yards', totalNeeded: 700 }, today)
  assert.ok('ok' in f)
  assert.equal(f.stale.length, 0)
  const text = stockCheckText([r])!
  assert.match(text.tell, /CHECK BEFORE SENDING/)
  assert.match(text.note, /^Stock check when drafted/)
  assert.equal(stockCheckText([f])!.tell.includes('CHECK'), false)
  assert.equal(stockCheckText([{ summary: null, stale: [] }]), null)
})

test('a described line that names a held component is caught', () => {
  const held = [{ id: 'c1', name: 'Fine rib cotton', vendorSku: '1137' }]
  assert.equal(describedComponent('Style 1137 rib, PFD', held)?.id, 'c1')
  assert.equal(describedComponent('Fine Rib Cotton, 700 yd', held)?.id, 'c1')
  assert.equal(describedComponent('Cleo Tee — Black / M', held), null)
  assert.equal(describedComponent('TCO1137 sample', held), null)
})
