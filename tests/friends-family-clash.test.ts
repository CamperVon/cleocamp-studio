import { test } from 'node:test'
import assert from 'node:assert/strict'
import { namedPriceClashesWithFF } from '@/lib/friends-family'

test('a $0 gift line sits with Friends and Family', () => {
  assert.equal(namedPriceClashesWithFF([{ price: 0 }, {}], true), false)
})

test('any other named price still clashes with Friends and Family', () => {
  assert.equal(namedPriceClashesWithFF([{ price: 60 }, {}], true), true)
  assert.equal(namedPriceClashesWithFF([{ price: 0 }, { price: 182.4 }], true), true)
})

test('no clash without Friends and Family, or with retail prices only', () => {
  assert.equal(namedPriceClashesWithFF([{ price: 60 }], false), false)
  assert.equal(namedPriceClashesWithFF([{}, { price: null }], true), false)
})
