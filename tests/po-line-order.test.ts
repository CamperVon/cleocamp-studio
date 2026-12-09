import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sizeRank, sortPoLines } from '../lib/po'

const v = (product: string, size: string, colorwayId: string | null = null) => ({ productVariant: { productId: product, colorwayId, size }, name: `${product} ${colorwayId ?? ''} ${size}`.replace(/\s+/g, ' ') })

test('PO 2427: each colour together, XS to Large, colours in the order they first appear', () => {
  const lines = [
    v('white', 'Small'), v('brown', 'Small'), v('brown', 'Large'), v('black', 'Extra Small'), v('black', 'Small'),
    v('black', 'Medium'), v('black', 'Large'), v('white', 'Extra Small'), v('white', 'Medium'),
  ]
  assert.deepEqual(sortPoLines(lines).map((l) => l.name), [
    'white Extra Small', 'white Small', 'white Medium',
    'brown Small', 'brown Large',
    'black Extra Small', 'black Small', 'black Medium', 'black Large',
  ])
})

test('colourways of one product are separate groups; numbered sizes run 00, 0, 1, 2, 3', () => {
  const lines = [v('tee', '3', 'red'), v('tee', '1', 'blk'), v('tee', '1', 'red'), v('tee', '00', 'blk'), v('tee', '2', 'red')]
  assert.deepEqual(sortPoLines(lines).map((l) => l.name), ['tee red 1', 'tee red 2', 'tee red 3', 'tee blk 00', 'tee blk 1'])
})

test('components and written-out lines keep their place; a sent line groups by what it said when sent', () => {
  const lines = [
    { name: 'zip' },
    { name: 'sent white M', snapProductName: 'Belt - White', snapColorway: null, snapSize: 'Medium' },
    { name: 'thread' },
    { name: 'sent white XS', snapProductName: 'Belt - White', snapColorway: null, snapSize: 'XS' },
  ]
  assert.deepEqual(sortPoLines(lines).map((l) => l.name), ['zip', 'sent white XS', 'sent white M', 'thread'])
})

test('sizeRank: names and codes agree, unknown last', () => {
  assert.equal(sizeRank('XS'), sizeRank('Extra Small'))
  assert.equal(sizeRank('SM'), sizeRank('small'))
  assert.ok(sizeRank('Medium') < sizeRank('LG'))
  assert.ok(sizeRank('L') < sizeRank('3'))
  assert.ok(sizeRank('OS') < sizeRank('weird'))
  assert.ok(sizeRank('00') < sizeRank('0'))
})

test('does not change the array it was given', () => {
  const lines = [v('a', 'Large'), v('a', 'Small')]
  sortPoLines(lines)
  assert.deepEqual(lines.map((l) => l.name), ['a Large', 'a Small'])
})
