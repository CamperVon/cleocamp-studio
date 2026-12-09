import { test } from 'node:test'
import assert from 'node:assert/strict'
import { poSendPlan } from '../lib/po-send'

test('a PO emailed to the vendor is sent', () => {
  assert.deepEqual(poSendPlan([], undefined), { ok: true, redirected: false, countsAsSent: true })
})

test('a PO emailed to someone who passes it on (Jane for Antonio\'s) is sent too', () => {
  assert.deepEqual(poSendPlan(['jane@example.com'], undefined), { ok: true, redirected: true, countsAsSent: true })
  assert.deepEqual(poSendPlan(['jane@example.com'], false), { ok: true, redirected: true, countsAsSent: true })
})

test('only a copy said to be for review stays a draft', () => {
  assert.deepEqual(poSendPlan(['brandon@example.com'], true), { ok: true, redirected: true, countsAsSent: false })
  assert.deepEqual(poSendPlan(['brandon@example.com'], 'true'), { ok: true, redirected: true, countsAsSent: false })
})

test('a review copy cannot go to the vendor', () => {
  const p = poSendPlan([], true)
  assert.equal(p.ok, false)
})
