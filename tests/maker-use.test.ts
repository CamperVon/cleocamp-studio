import assert from 'node:assert/strict'
import test from 'node:test'
import { trimsUsed, type RecipeLine } from '../lib/maker-use'

const cleoTee: RecipeLine[] = [
  { componentId: 'fabric', qtyPerUnit: 1.2, size: null, colorway: null, category: 'MATERIAL' },
  { componentId: 'hangtag', qtyPerUnit: 1, size: null, colorway: null, category: 'TRIM' },
  { componentId: 'glassine', qtyPerUnit: 1, size: null, colorway: null, category: 'PACKAGING' },
  { componentId: 'num1', qtyPerUnit: 1, size: '1', colorway: null, category: 'PACKAGING' },
  { componentId: 'num2', qtyPerUnit: 1, size: '2', colorway: null, category: 'PACKAGING' },
  { componentId: 'studioOnly', qtyPerUnit: 1, size: null, colorway: null, category: 'TRIM' },
]
const held = new Set(['fabric', 'hangtag', 'glassine', 'num1', 'num2'])

test('finished tees take their trims off the maker, size-specific ones by size', () => {
  const used = trimsUsed(cleoTee, { size: '1', colorway: { customerName: 'Black' } }, 154, held)
  assert.deepEqual(used.sort((a, b) => a.componentId.localeCompare(b.componentId)), [
    { componentId: 'glassine', qty: 154 }, { componentId: 'hangtag', qty: 154 }, { componentId: 'num1', qty: 154 },
  ])
})

test('fabric is never taken again on delivery, and what the maker does not hold is left alone', () => {
  const ids = trimsUsed(cleoTee, { size: '2', colorway: null }, 10, held).map((u) => u.componentId)
  assert.ok(!ids.includes('fabric'))
  assert.ok(!ids.includes('studioOnly'))
  assert.ok(ids.includes('num2') && !ids.includes('num1'))
})

import { stockPlace } from '../lib/maker-use'
test('a maker kept at a named location counts there, not on the vendor', () => {
  assert.deepEqual(stockPlace({ locationId: null, atVendorId: 'vnd_empire' }), { locationId: 'loc_empire', atVendorId: null })
  assert.deepEqual(stockPlace({ locationId: null, atVendorId: 'vnd_lorena' }), { locationId: null, atVendorId: 'vnd_lorena' })
  assert.deepEqual(stockPlace({ locationId: 'loc_studio', atVendorId: null }), { locationId: 'loc_studio', atVendorId: null })
})

import { MATERIAL_BY_RECIPE } from '../lib/maker-use'
test('a maker who never counts after cutting has fabric and leather taken by the recipe', () => {
  assert.ok(MATERIAL_BY_RECIPE.has('vnd_lorena'))
  assert.ok(!MATERIAL_BY_RECIPE.has('vnd_empire'))
  const bag: RecipeLine[] = [
    { componentId: 'silver', qtyPerUnit: 10.36, size: null, colorway: null, category: 'MATERIAL' },
    { componentId: 'lining', qtyPerUnit: 0, size: null, colorway: null, category: 'MATERIAL' },
    { componentId: 'label', qtyPerUnit: 1, size: null, colorway: null, category: 'TRIM' },
  ]
  const there = new Set(['silver', 'lining', 'label'])
  assert.deepEqual(trimsUsed(bag, { size: null }, 4, there, { material: true }), [{ componentId: 'silver', qty: 41.44 }, { componentId: 'label', qty: 4 }])
  assert.deepEqual(trimsUsed(bag, { size: null }, 4, there), [{ componentId: 'label', qty: 4 }])
})
