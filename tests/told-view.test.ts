import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recentTold, replyQuote, SHOWN_DAYS } from '../lib/mcp/told-view'

const now = new Date('2026-12-09T20:00:00Z')
const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * 864e5)
const m = (id: string, daysAgo: number) => ({ id, role: 'ASSISTANT', content: id, createdAt: at(daysAgo) })

test('only the last two weeks are shown; older ones are counted, not listed', () => {
  const r = recentTold([m('today', 0), m('edge', SHOWN_DAYS - 0.01), m('old', SHOWN_DAYS + 1), m('months', 90)], now)
  assert.deepEqual(r.shown.map((x) => x.id), ['today', 'edge'])
  assert.equal(r.hidden, 2)
})

test('nothing recent shows nothing and counts everything as hidden', () => {
  const r = recentTold([m('months', 60)], now)
  assert.equal(r.shown.length, 0)
  assert.equal(r.hidden, 1)
})

test('a reply quotes the start of the item it answers, cut at a word', () => {
  const dye = 'Two lots sit right on Martin\'s price lines. At last run\'s weight per tee, Sunshine comes out at about 9.7 lb, just under the 10 lb cut-off between $75 and $150.'
  const q = replyQuote(dye)
  assert.ok(q.length <= 141)
  assert.ok(q.endsWith('…'))
  assert.ok(q.startsWith('Two lots sit right on Martin'))
  assert.equal(replyQuote('Short\n\nanswer.'), 'Short answer.')
})
