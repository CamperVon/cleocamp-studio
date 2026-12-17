import assert from 'node:assert/strict'
import test from 'node:test'
import { replacedCountsSay } from '../lib/count-replaced'

test('a count Shopify replaced on linking is named, with whose it was, and Mouse is told to ask', () => {
  const s = replacedCountsSay([
    { label: "Cleo Tee Wilde's / Poinsettia / 1", app: 48, shopify: 50, by: 'Jane Labash', at: new Date('2026-12-17T19:05:00Z') },
    { label: "Cleo Tee Wilde's / Poinsettia / 2", app: 30, shopify: 31, by: null, at: null },
  ])!
  assert.match(s, /Poinsettia \/ 1: the app had 48 \(Jane Labash, Dec 17, 11:05 AM\), Shopify has 50/)
  assert.match(s, /Poinsettia \/ 2: the app had 30, Shopify has 31/)
  assert.match(s, /ask which is right/)
  assert.match(s, /Never decide it yourself/)
})

test('nothing replaced, nothing said', () => {
  assert.equal(replacedCountsSay([]), null)
})
