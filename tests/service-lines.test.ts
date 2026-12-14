import assert from 'node:assert/strict'
import test from 'node:test'
import { serviceLines } from '../lib/service-lines'

test('a service line is the words and price given, no stock, never ships', () => {
  const r = serviceLines([{ description: 'Custom tee dye', price: 75 }])
  assert.ok(r.ok)
  assert.deepEqual(r.ok && r.lines, [{ shopifyVariantId: '', label: 'Custom tee dye', quantity: 1, priceOverride: 75, noStock: true, service: true, note: null }])
  assert.deepEqual(serviceLines(undefined), { ok: true, lines: [] })
})

test('no price, no words, or a made-up shape is refused, never guessed', () => {
  assert.equal(serviceLines([{ description: 'Custom tee dye' }]).ok, false)
  assert.equal(serviceLines([{ description: 'Custom tee dye', price: 0 }]).ok, false)
  assert.equal(serviceLines([{ price: 75 }]).ok, false)
  assert.equal(serviceLines('dye').ok, false)
})
