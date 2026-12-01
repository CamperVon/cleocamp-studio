import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ownWords, plainQuestion, routeChat, type RouteContext } from '../lib/mouse/route'

// Synthetic wording throughout; nothing here is real data.
const on: RouteContext = { enabled: true, source: 'chat', practice: false, hasAttachments: false, filesInHistory: false, lastReply: 'Done.' }
const lane = (m: string, ctx: Partial<RouteContext> = {}) => routeChat(m, { ...on, ...ctx }).lane

test('must go to Opus: actions, facts, answers, joined requests, overrides, judgement', () => {
  const opus: Array<[string, Partial<RouteContext>?]> = [
    ['Send 2398 and cc the crew'],
    ['they came from the dye house', { lastReply: 'Where did they come from?' }],
    ['todo for jane'],
    ['4x'],
    ['there are 10 skirts in the studio, XS 0, S 1'],
    ['found the missing large, keep the original count of 11'],
    ['change magnet vendor: Amazing Magnets'],
    ['these were sent to Lorena today'],
    ['Clarifying: newsprint is not used with the tees.'],
    ['How many skirts do we have? also log 2 more'],
    ["What's on PO 2391 and can you mark it received?"],
    ["What's the count and log 2 more?"],
    ['Is it 12, not 10?'],
    ['Think hard: how many tees for October?'],
    ["use opus, what's the lead time at Empire?"],
    ["Can you check what Antonio's owes us?"],
    ['Remind me what the Bean Bag costs to make'],
    ['What should we reorder this week?'],
    ['what is this?', { hasAttachments: true }],
    ['what does it say on page 2?', { filesInHistory: true }],
    ['black', { lastReply: 'Which colour?' }],
    ['Who has the hangtags — move 500 to Empire'],
    ['Why is the Cleo Tee showing oversold?'],
    ['pls updte the price'],
    ['¿cuántas camisetas tenemos?'],
    ['Hi team,\nWhat is the lead time on the organza?\nThanks'],
    ['How many skirts are at the studio? ' + 'x'.repeat(200)],
    ['(Typed in the box on the Products page.) How many skirts are at the studio?'],
  ]
  for (const [m, ctx] of opus) assert.equal(lane(m, ctx), 'opus', m)
})

test('irregular action forms go to Opus when they are not asked as a plain question', () => {
  const cases: Array<[string, string]> = [
    ['Calamo PO paid', 'verb:paid'],
    ['The PO has been sent', 'verb:sent'],
    ['PO 2391 received in full', 'verb:received'],
    ['Bateau handle made at Empire', 'verb:made'],
    ['What was bought from Calamo', 'verb:bought'],
    ['the stylist was given the belt', 'verb:given'],
    ['Which tees used the newsprint', 'verb:used'],
  ]
  for (const [m, reason] of cases) assert.deepEqual(routeChat(m, on), { lane: 'opus', reason }, m)
})

test('a plain question takes the read lane whatever words it uses (BC, 1 Dec 2026)', () => {
  for (const m of [
    'Is the Calamo PO paid?',
    'Has the PO been sent?',
    'Was PO 2391 received?',
    'When do we next need to order Cleo tees?',
    'How many black and white tees do we have?',
    "What's on order from Calamo?",
    'Do we have a tax id number?',
  ]) assert.deepEqual(routeChat(m, on), { lane: 'read', reason: 'plain-question' }, m)
  // No question mark: still a question when nothing in it could be an instruction.
  for (const m of ['what is our EIN', 'How many tees are on the Wildes PO', 'Does empire have any ripped cotton left']) {
    assert.deepEqual(routeChat(m, on), { lane: 'read', reason: 'plain-question' }, m)
  }
  for (const m of ['how many came in, log them', 'what did we order and send it to Empire']) assert.equal(lane(m), 'opus', m)
  assert.equal(plainQuestion('do the 20 skirts', 'do the 20 skirts'), false)
  // Mouse's last reply asked something: a question back is still a question.
  assert.equal(lane('Which colours are there?', { lastReply: 'Which colour did you mean?' }), 'read')
  // An answer to Mouse's question is a fact to record.
  assert.equal(lane('the aqua one', { lastReply: 'Which colour did you mean?' }), 'opus')
})

test('plain look-up questions may take the read lane', () => {
  for (const m of [
    'How many skirts are at the studio?',
    'When is the Cosmo Stripe run due?',
    'Which vendors are in Los Angeles?',
    'Do we have links for the Weaver snaps?',
    'What did Jane say about the newsprint?',
    'How much is the Bean Bag wholesale?',
    'Who sews the Cleo Bag?',
    'Is the Story Dress in stock in size 1?',
    '[Cleo, owner] How many skirts are at the studio?',
  ]) assert.deepEqual(routeChat(m, on), { lane: 'read', reason: 'plain-question' }, m)
})

test('known, accepted cases where a plain question still goes to Opus (costs money, never safety)', () => {
  assert.equal(routeChat('Which vendors have no email on file?', on).lane, 'opus')
  assert.equal(routeChat('Are the photos on Shopify?', on).lane, 'opus')
})

test('only interactive chat, with the switch on, outside practice, can use the read lane', () => {
  const q = 'How many skirts are at the studio?'
  assert.deepEqual(routeChat(q, { ...on, enabled: false }), { lane: 'opus', reason: 'switch-off' })
  assert.equal(routeChat(q, { ...on, source: 'say' }).reason, 'source:say')
  assert.equal(routeChat(q, { ...on, source: 'chat-practice', practice: true }).lane, 'opus')
  assert.equal(routeChat(q, { ...on, practice: true }).reason, 'practice')
})

test("the person's own words are read, not the author or page prefix", () => {
  assert.deepEqual(ownWords('[Jane, studio] (Typed in the box on the Vendors page.) Who sews it?'), { text: 'Who sews it?', fromPageBox: true })
  assert.deepEqual(ownWords('Who sews it?'), { text: 'Who sews it?', fromPageBox: false })
})
