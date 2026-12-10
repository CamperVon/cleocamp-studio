import assert from 'node:assert/strict'
import test from 'node:test'
import { todoRecord } from '../lib/mouse/records'

test('a to-do opens with its whole detail, so a wait list in it can be counted', () => {
  const r = todoRecord({
    id: 'cmxdz7t53000j08l83qhf1r6r', kind: 'TODO', title: 'Wait list: Silver Cleo Bag back in stock',
    detail: 'Email when back:\n- Ann\n- Bea\n- Cat', dueDate: null, urgent: false, resolved: false, resolvedAt: null, resolutionNote: null,
    entityType: 'PRODUCT', entityId: 'prd_x', createdAt: new Date('2026-12-07T20:00:00Z'), assignedTo: { name: 'Jane Labash' }, createdBy: null,
  }) as { found: boolean; record: { kind: string; name: string }; detail: Record<string, string> }
  assert.equal(r.found, true)
  assert.equal(r.record.kind, 'to-do')
  assert.match(r.detail.detail, /- Ann\n- Bea\n- Cat/)
  assert.equal(r.detail.status, 'open')
  assert.equal(r.detail.for, 'Jane Labash')
  assert.equal(r.detail.raised, 'Dec 7, 2026')
  assert.equal(r.detail.about, 'product prd_x')
})

test('a closed question says when and why', () => {
  const r = todoRecord({
    id: 'c1', kind: 'QUESTION', title: 'Move PO 2427?', detail: null, dueDate: new Date('2027-01-14T20:00:00Z'), urgent: true,
    resolved: true, resolvedAt: new Date('2026-12-10T20:00:00Z'), resolutionNote: 'Yes, 14 Jan', entityType: 'PURCHASE_ORDER', entityId: null,
    createdAt: new Date('2026-12-10T10:00:00Z'), assignedTo: null, createdBy: { name: 'Brandon' },
  }) as { record: { kind: string }; detail: Record<string, unknown> }
  assert.equal(r.record.kind, 'question')
  assert.equal(r.detail.detail, '(no detail written)')
  assert.equal(r.detail.status, 'closed Dec 10, 2026: Yes, 14 Jan')
  assert.equal(r.detail.due, 'Jan 14, 2027')
  assert.equal(r.detail.urgent, true)
})
