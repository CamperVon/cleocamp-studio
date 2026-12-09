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

import { tickOffProblems } from '../lib/po-tick'
test('ticking a PO off without stock refuses bad input and over-receipt, and passes a clean one', () => {
  assert.deepEqual(tickOffProblems('', [{ productVariantId: 'v', qty: 1 }], [5]), ['Name the PO and what arrived on it.'])
  assert.equal(tickOffProblems('2424', [{ qty: 1 }], [5]).length, 1)
  assert.equal(tickOffProblems('2424', [{ productVariantId: 'v', componentId: 'c', qty: 1 }], [5]).length, 1)
  assert.equal(tickOffProblems('2424', [{ productVariantId: 'v', qty: 0 }], [5]).length, 1)
  assert.deepEqual(tickOffProblems('2424', [{ productVariantId: 'v', qty: 8 }], [7]), ['v: PO 2424 only owes 7, not 8.'])
  assert.deepEqual(tickOffProblems('2424', [{ productVariantId: 'v', qty: 2 }], [null]), ['v is not an open line on PO 2424.'])
  assert.deepEqual(tickOffProblems('2424', [{ productVariantId: 'v', qty: 7 }, { componentId: 'c', qty: 1 }], [7, 3]), [])
})
test('without PO amounts only the shape is checked', () => {
  assert.deepEqual(tickOffProblems('2424', [{ productVariantId: 'v', qty: 3 }]), [])
})
