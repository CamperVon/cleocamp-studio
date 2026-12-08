import assert from 'node:assert/strict'
import test from 'node:test'
import { poDate } from '../lib/po-date'
import { bomRenameClashes, variantRemovalProblem } from '../lib/size-rename'
import { unknownToolText } from '../lib/mouse/unknown-tool'

test('an empty purchase order date clears it instead of throwing (PO 2423, 30 Nov 2026)', () => {
  assert.deepEqual(poDate(''), { ok: true, value: null })
  assert.deepEqual(poDate('  '), { ok: true, value: null })
  const d = poDate('2027-01-26')
  assert.ok(d.ok && d.value && d.value.toISOString() === '2027-01-26T19:00:00.000Z')
  assert.equal(poDate('TBD').ok, false)
  const iso = poDate('2027-01-26T10:00:00Z')
  assert.ok(iso.ok && iso.value?.toISOString() === '2027-01-26T10:00:00.000Z')
})

test('a size-specific materials line clashing with the new size name is caught', () => {
  const lines = [
    { componentId: 'tulle', size: 'S/M', colorway: null },
    { componentId: 'label', size: 'S/M', colorway: null },
    { componentId: 'label', size: 'One Size', colorway: null },
  ]
  assert.equal(bomRenameClashes(lines, [{ from: 'S/M', to: 'One Size' }]).length, 1)
  assert.deepEqual(bomRenameClashes(lines.slice(0, 1), [{ from: 'S/M', to: 'One Size' }]), [])
})

test('only a variant nothing has touched can be removed', () => {
  const clean = { label: 'Tutu / White / L/XL', shopifyVariantId: null, onHandQty: null, counts: { events: 0, poLines: 0, runLines: 0, snapshots: 0, stylistStock: 0 } }
  assert.equal(variantRemovalProblem(clean), null)
  assert.match(variantRemovalProblem({ ...clean, shopifyVariantId: '1' })!, /on Shopify/)
  assert.match(variantRemovalProblem({ ...clean, onHandQty: 2 })!, /2 in stock/)
  assert.match(variantRemovalProblem({ ...clean, counts: { ...clean.counts, poLines: 1 } })!, /purchase order lines/)
})

test('calling an action as if it were a tool names the tool it belongs to', () => {
  const tools = [{ name: 'style_numbers', input_schema: { properties: { action: { enum: ['propose_style', 'colour_code'] } } } }]
  assert.match(unknownToolText('colour_code', tools), /action of style_numbers/)
  assert.equal(unknownToolText('fly', tools), 'That tool is not available in this context.')
})

import { combinedSizeCodes } from '../lib/style-system'
test('combined sizes are numbered smallest first, and only when the order is certain', () => {
  assert.deepEqual([...combinedSizeCodes(['L/XL', 'S/M', 'L/XL', null])], [['S/M', '01'], ['L/XL', '02']])
  assert.deepEqual([...combinedSizeCodes(['XS/S', 'M/L', 'Small/Medium'])], [['XS/S', '01'], ['Small/Medium', '02'], ['M/L', '03']])
  assert.equal(combinedSizeCodes(['S/M', 'Tall/Short']).size, 0)
  assert.equal(combinedSizeCodes(['S', 'M']).size, 0)
})
