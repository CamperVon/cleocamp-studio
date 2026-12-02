import assert from 'node:assert/strict'
import test from 'node:test'
import { newPoLineData, newPoLineProblem } from '../lib/po-new-line'

test('a line added to an order names exactly one thing, with a quantity and unit', () => {
  assert.equal(newPoLineProblem({ productVariantId: 'v1', qty: 2, unit: 'pcs' }, 1), null)
  assert.match(newPoLineProblem({ qty: 2, unit: 'pcs' }, 1)!, /names nothing/)
  assert.match(newPoLineProblem({ productVariantId: 'v1', description: 'Tutu L/XL', qty: 2, unit: 'pcs' }, 2)!, /names 2 things/)
  assert.match(newPoLineProblem({ description: 'Tutu L/XL', qty: 0, unit: 'pcs' }, 1)!, /quantity/)
  assert.match(newPoLineProblem({ description: 'Tutu L/XL', qty: 2, unit: ' ' }, 1)!, /unit/)
})

test('a component line falls back to the component cost; a finished unit never guesses one', () => {
  assert.equal(newPoLineData({ componentId: 'c1', qty: 10, unit: 'yd' }, 450).unitCostCents, 450)
  const v = newPoLineData({ productVariantId: 'v1', qty: 2, unit: 'pcs' }, 450)
  assert.equal(v.unitCostCents, null)
  assert.equal((v as { description: string | null }).description, null)
  const d = newPoLineData({ description: 'Tutu, Black, L/XL', qty: 2, unit: 'pcs', unitCostCents: 6000 }, null)
  assert.deepEqual([(d as { description: string }).description, d.qtyOrdered, d.unitCostCents], ['Tutu, Black, L/XL', '2', 6000])
})
