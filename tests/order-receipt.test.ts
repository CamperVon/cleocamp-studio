import { test } from 'node:test'
import assert from 'node:assert/strict'
import { receiptBlock, receiptEmailText, receiptTotals } from '@/lib/order-receipt'

const m = (n: number) => ({ shopMoney: { amount: String(n) } })
const base = { name: '#2303', email: 'buyer@example.com', cancelledAt: null, displayFinancialStatus: 'PAID' }

test('a paid order with an email can have a receipt', () => {
  assert.equal(receiptBlock(base), null)
  assert.equal(receiptBlock({ ...base, displayFinancialStatus: 'PARTIALLY_REFUNDED' }), null)
})

test('refuses what it should', () => {
  assert.match(receiptBlock({ ...base, cancelledAt: '2026-12-01' })!, /cancelled/)
  assert.match(receiptBlock({ ...base, displayFinancialStatus: 'REFUNDED' })!, /refunded in full/)
  assert.match(receiptBlock({ ...base, displayFinancialStatus: 'PENDING' })!, /pending, not paid/)
  assert.match(receiptBlock({ ...base, displayFinancialStatus: 'PARTIALLY_PAID' })!, /partially paid/)
  assert.match(receiptBlock({ ...base, email: null })!, /no email address/)
})

const order = {
  lineItems: { nodes: [
    { title: 'Cleo Tee', variantTitle: 'Shell / 1', quantity: 2, originalUnitPriceSet: m(80), originalTotalSet: m(160), image: null },
  ] },
  subtotalPriceSet: m(160), totalDiscountsSet: m(0), totalShippingPriceSet: m(9), totalTaxSet: m(15.2),
  totalPriceSet: m(184.2), totalRefundedSet: m(0), shippingLine: { title: 'Standard' }, discountCodes: [] as string[],
}

test('totals are Shopify figures under their own labels, nothing added', () => {
  const rows = receiptTotals(order)
  assert.deepEqual(rows.map((r) => r.label), ['Subtotal (2 pieces)', 'Standard', 'Sales tax', 'Total paid'])
  assert.deepEqual(rows.map((r) => r.amount), ['$160.00', '$9.00', '$15.20', '$184.20'])
})

test('discount and refund rows show only when Shopify has them', () => {
  const rows = receiptTotals({ ...order, totalDiscountsSet: m(32), discountCodes: ['FRIENDS'], totalRefundedSet: m(9) })
  assert.equal(rows[0].label, 'Discount (FRIENDS)')
  assert.equal(rows[0].amount, '−$32.00')
  assert.match(rows[1].label, /after discount/)
  assert.equal(rows.at(-1)!.label, 'Refunded since')
  assert.equal(rows.at(-1)!.amount, '−$9.00')
})

test('free shipping with no shipping line prints no shipping row', () => {
  const rows = receiptTotals({ ...order, totalShippingPriceSet: m(0), shippingLine: null })
  assert.ok(!rows.some((r) => /Standard|Shipping/.test(r.label)))
})

test('the covering email is fixed text signed as the studio', () => {
  const t = receiptEmailText('Sacha', '#2303')
  assert.match(t, /^Hi Sacha,/)
  assert.match(t, /order #2303, attached as a PDF/)
  assert.match(t, /Kindly,\nCleo Studio$/)
  assert.match(receiptEmailText('<script>', '#2303'), /^Hi there,/)
  assert.match(receiptEmailText(null, '#2303'), /^Hi there,/)
})
