import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shippingRefundBlock } from '@/lib/refund-shipping'

const base = { name: '#3743', cancelledAt: null, displayFinancialStatus: 'PAID', shipping: 9, amount: 9, transactions: 1 }

test('a paid order with shipping left to refund can be refunded', () => {
  assert.equal(shippingRefundBlock(base), null)
  assert.equal(shippingRefundBlock({ ...base, displayFinancialStatus: 'PARTIALLY_REFUNDED' }), null)
})

test('refuses what it should', () => {
  assert.match(shippingRefundBlock({ ...base, cancelledAt: '2026-12-17' })!, /cancelled/)
  assert.match(shippingRefundBlock({ ...base, displayFinancialStatus: 'PENDING' })!, /pending/)
  assert.match(shippingRefundBlock({ ...base, shipping: 0, amount: 0 })!, /free shipping/)
  assert.match(shippingRefundBlock({ ...base, amount: 0 })!, /already been refunded/)
  assert.match(shippingRefundBlock({ ...base, transactions: 2 })!, /more than one way/)
})
