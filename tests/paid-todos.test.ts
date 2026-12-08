import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePayment, paysTodo, paidSuggestion } from '../lib/paid-todos'

test('a QuickBooks payment email gives its payee and amount', () => {
  assert.deepEqual(parsePayment('Processing payment to Mia Nikcevic Design', ' 700.00 will be withdrawn from your account today.'), { payee: 'Mia Nikcevic Design', cents: 70000 })
  assert.deepEqual(parsePayment('Processing payment to Empire Sewing', '1,690.50 will be withdrawn'), { payee: 'Empire Sewing', cents: 169050 })
  assert.equal(parsePayment('1 payment scheduled', '700.00 will be withdrawn'), null)
  assert.equal(parsePayment('Processing payment to Dillu', 'no amount here'), null)
})

test('it matches the pay to-do by name and, where given, amount', () => {
  assert.ok(paysTodo('Pay Amy Anderson invoice #1, retouching 2 images ("Cleo Edits"), $150', { payee: 'Amy Anderson', cents: 15000 }))
  assert.ok(paysTodo("Pay Mia Nikcevic's invoice, $700", { payee: 'Mia Nikcevic Design', cents: 70000 }))
  assert.ok(paysTodo('Pay Sophie Lev remaining balance', { payee: 'Sophie Lev Consulting', cents: 250000 }))
  assert.ok(paysTodo('Brandon: pay Knit Collab for PO 2416', { payee: 'Knit Collab', cents: 63762 }))
})

test('a different amount, a different person, or not a pay to-do is no match', () => {
  assert.ok(!paysTodo("Pay Rudy's Grading $260 once Rudy sends payment info", { payee: 'Rudys Grading', cents: 11000 }))
  assert.ok(paysTodo("Pay Rudy's Grading $110", { payee: 'Rudys Grading', cents: 11000 }))
  assert.ok(!paysTodo('Pay Amy Anderson invoice, $150', { payee: 'Amy Lee', cents: 15000 }))
  assert.ok(!paysTodo('Invoice Amy Anderson for the tees, $150', { payee: 'Amy Anderson', cents: 15000 }))
  assert.ok(!paysTodo('Pay Blake Doyle invoice, $873.51', { payee: 'Blake Doyle', cents: 7648 }))
})

test('the suggestion names the payment and asks', () => {
  assert.equal(paidSuggestion({ payee: 'Amy Anderson', cents: 15000 }, new Date('2026-12-07T11:50:52Z')), 'QuickBooks emailed on 7 Dec: $150.00 payment to Amy Anderson processing. Paid?')
})
