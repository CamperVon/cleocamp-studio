import assert from 'node:assert/strict'
import test from 'node:test'
import { arrange, headline, midLine, render, splitWho, stockSummary, whenLabel, ageLabel, type Item } from '../lib/mouse/daily-cheese'
import { coversPo, sameDayRepeats } from '../lib/mouse/dupes'

// Friday 4 Dec 2026's real edition (35 lines), as the new layout gathers it.
const today = new Date('2026-12-04T00:00:00Z')
const d = (s: string) => new Date(`${s}T19:00:00Z`) // noon Pacific, as due dates are written
const todo = (title: string, due: string, extra: Partial<Item> = {}): Item => {
  const { who, rest } = splitWho(title)
  return { on: d(due), tag: 'X', sentence: title, kind: 'todo', title: rest, who, href: 'https://admin.cleocamp.com/items#rec-x', ...extra }
}
const po = (n: string, vendor: string, what: string, due: string, extra: Partial<Item> = {}): Item =>
  ({ on: d(due), tag: 'X', sentence: `PO ${n}`, kind: 'po', title: `Chase PO ${n} from ${vendor}`, brief: `PO ${n} ${vendor}${what ? `, ${what}` : ''}`, ...extra })

const alerts = [
  { dedupeKey: 'order:cb', severity: 'URGENT', message: 'Order Cleo Bag — Black by 2026-10-30. Selling 0.0 a day, 0 on hand — about 0.0 weeks.' },
  { dedupeKey: 'thin:yd', severity: 'URGENT', message: 'You Dress is running out by size: Black / 1: sold out with 1 on pre-order, about 17 a month; Black / 2: sold out with 1 on pre-order, about 9 a month. A new run takes longer than that, so decide on a restock now.' },
  { dedupeKey: 'thin:ct', severity: 'URGENT', message: 'Cleo Tee is running out by size: Shell / 1: 12 left, about 30 a month, out in about 12 days; Black / 2: 58 left, about 71 a month, out in about 3 weeks; Black / 1: 138 left, about 128 a month, out in about 5 weeks; Black / 3: 26 left, about 21 a month, out in about 5 weeks (and 2 more). A new run takes longer than that, so decide on a restock now.' },
  { dedupeKey: 'thin:bb', severity: 'URGENT', message: 'Boy Belt - Black is running out by size: Small: sold out, about 7 a month. A new run takes longer than that, so decide on a restock now.' },
  { dedupeKey: 'thin:cs', severity: 'URGENT', message: 'Cleo Bag — Silver is running out by size: Silver: sold out, about 5 a month. A new run takes longer than that, so decide on a restock now.' },
  { dedupeKey: 'order:bean', severity: 'URGENT', message: 'Order Bean Bag by 2026-12-08. Selling 0.5 a day, 18 on hand — about 5.6 weeks.' },
  { dedupeKey: 'order:yd', severity: 'URGENT', message: 'Order You Dress by 2026-12-10. Selling 1.3 a day, 69 on hand — about 7.3 weeks.' },
  { dedupeKey: 'order:bb', severity: 'URGENT', message: 'Order Boy Belt - Black by 2026-11-26. Selling 0.3 a day, 2 on hand — about 1.0 weeks.' },
  { dedupeKey: 'thin:bean', severity: 'URGENT', message: 'Bean Bag is running out by size: Champagne / Petite: sold out, about 3 a month; Black / Petite: 6 left, about 4 a month, out in about 7 weeks. A new run takes longer than that, so decide on a restock now.' },
]

export function friday(): Item[] {
  return [
    { on: today, tag: 'SUPPORT', kind: 'support', sentence: '13', title: 'Say yes to 13 customer replies', note: 'Mouse has drafted each one. Customers are waiting on all 13.', href: 'https://admin.cleocamp.com/support' },
    po('2387', 'L&L', '', '2026-11-20'),
    po('2412', 'Staples', 'Sparkle Tee', '2026-11-28'),
    po('2417', "Antonio's", 'Long Sleeve Cleo Tee', '2026-12-20', { tag: 'DRAFT', brief: "PO 2417 Antonio's, Long Sleeve Cleo Tee, still a draft since 5 Nov" }),
    todo('Jane: collect the first 21 Tutus from Staples (W7 B7 P7) on Fri 4 Dec', '2026-12-04', { pressing: true, note: 'This is PO 2424 coming due, so logging it in ticks off the PO too.' }),
    todo("Wilde's (Maddi and Natasha) want to order Tutus at the end of next week", '2026-12-04'),
    todo('Upload November 2026 sales data to Numeral (or mark none to upload)', '2026-12-04'),
    todo("Pay Devon's invoice (arriving 30 Nov)", '2026-11-30'),
    todo('Jane: get the 5to7 Skirt and Cleo Underwear patterns back from Staples', '2026-11-28'),
    todo("After the Wilde's pop-up: log which of the 6 extra Wilde's tees sold", '2026-11-27'),
    todo('Jane: follow up on the Harper Slate and Kat Typaldos pulls', '2026-11-26'),
    todo("Send the Uber package receipt when Simon Robins's pull comes back", '2026-11-25'),
    todo('Jane: check in with Lorena about the ETA on the Liberty Floral Bag', '2026-11-24'),
    todo('Cleo and Jane: check in with Karolyn Pho about her pull', '2026-11-23'),
    todo('Ask Lorena to make more Flower Hair Ties before the holiday sale (10 Dec)', '2026-11-20'),
    stockSummary(alerts, today)!,
  ]
}

test("Friday's 35 lines: three on top, in the fixed order", () => {
  const a = arrange(friday(), today)
  assert.deepEqual(a.top.map((i) => i.title), ['Say yes to 13 customer replies', 'Collect the first 21 Tutus from Staples (W7 B7 P7) on Fri 4 Dec', 'Decide restocks for 6 products'])
  assert.equal(a.top[1].who, 'Jane')
  assert.deepEqual(a.later.map((g) => [g.label, g.items.length]), [['Also due today', 2], ['Late deliveries', 3], ['Past due, newest first', 8]])
  // Newest first: the one that slipped this week is still live.
  assert.match(a.later[2].items[0].title!, /^Pay Devon/)
  assert.match(a.later[2].items[7].title!, /Flower Hair Ties/)
  assert.equal(headline(a.top.length, 13), '3 to do first. 13 more can wait.')
})

test('every stock alert becomes one restock line, read from the forecast\'s own words', () => {
  const s = stockSummary(alerts, today)!
  assert.equal(s.title, 'Decide restocks for 6 products')
  assert.equal(whenLabel(s, today), 'By Tue 8 Dec')
  assert.equal(s.note,
    'Bean Bag needs ordering by 8 Dec and You Dress by 10 Dec. ' +
    'The order-by date has passed for Cleo Bag — Black and Boy Belt - Black. ' +
    'Cleo Tee Shell / 1 runs out in about 12 days. ' +
    'Sold out: You Dress Black / 1, You Dress Black / 2, Boy Belt - Black Small, Cleo Bag — Silver and 1 more.')
  assert.equal(s.href, 'https://admin.cleocamp.com/products')
  assert.equal(stockSummary([], today), null)
  const one = stockSummary([alerts[3]], today)!
  assert.equal(one.title, 'Decide on a restock for Boy Belt - Black')
  assert.equal(whenLabel(one, today), 'This week')
})

test('deadlines read as a person says them', () => {
  const at = (s: string, extra: Partial<Item> = {}) => whenLabel({ on: d(s), tag: 'X', ...extra }, today)
  assert.equal(at('2026-12-04'), 'Today')
  assert.equal(at('2026-12-03'), 'Today') // a day late reads as today (Cleo, 17 Sept)
  assert.equal(at('2026-12-05'), 'Tomorrow')
  assert.equal(at('2026-12-08'), 'By Tue 8 Dec')
  assert.equal(at('2026-11-30'), '4 days late')
  assert.equal(at('2026-12-04', { tag: 'URGENT' }), 'Urgent')
  assert.equal(ageLabel(61), '2 months')
  assert.equal(ageLabel(53), '8 wks')
  assert.equal(ageLabel(22), '3 wks')
})

test('a to-do names whose it is, and reads mid-line without a capital verb', () => {
  assert.deepEqual(splitWho('Jane: resolve the hangtag inventory issues.'), { who: 'Jane', rest: 'Resolve the hangtag inventory issues.' })
  assert.deepEqual(splitWho('Cleo and Jane: check in with Karolyn Pho'), { who: 'Cleo and Jane', rest: 'Check in with Karolyn Pho' })
  assert.deepEqual(splitWho('At Staples: ask how much fabric is left'), { rest: 'At Staples: ask how much fabric is left' })
  assert.equal(midLine("Pay Devon's invoice."), "pay Devon's invoice")
  assert.equal(midLine("Wilde's want to order Tutus"), "Wilde's want to order Tutus")
  assert.equal(midLine("After the Wilde's pop-up: log the tees"), "after the Wilde's pop-up: log the tees")
})

test('a PO coming due and the to-do to collect it are one delivery', () => {
  const p = { day: '2026-12-04', source: 'po' as const, text: 'PO 2424 Staples Tutu', poNumber: '2424' }
  assert.ok(coversPo('Jane: collect the first 21 Tutus from Staples (W7 B7 P7) on Fri 4 Dec', p))
  assert.ok(!coversPo('Jane: collect the Sparkle Tees from Staples', p))
  assert.ok(!coversPo('Collect PO 2412 Tutus from Staples', p), 'names another PO')
  assert.ok(!coversPo('Chase L&L', { ...p, text: 'PO 2387 L&L this order', poNumber: '2387' }), 'a PO naming no products never matches on words')
  const drop = sameDayRepeats([{ day: p.day, source: 'todo', text: 'Collect the Tutus from Staples' }, p])
  assert.deepEqual([...drop], [1])
})

test('the email: headline first, three numbered, the rest folded, every app update in full', () => {
  const a = arrange(friday(), today)
  const news = [{ text: 'Support replies now know what is final sale.', href: 'https://admin.cleocamp.com/support' }, { text: 'Refunds within 10 days.' }]
  const r = render({
    dateLabel: 'Friday, 4 December', quote: { text: 'Style is primarily a matter of instinct.', who: 'Bill Blass' }, arranged: a,
    customers: ['Repeat buyer: Chris Feeney ordered again (#3531).'],
    stale: [{ text: 'order Liberty fabric for the next Story Dress run', age: '2 months', href: 'https://admin.cleocamp.com/items#rec-a' }],
    tidy: [{ text: '4 to-dos Mouse thinks are done', href: 'https://admin.cleocamp.com/' }], news, today,
  })
  assert.equal(r.subject, 'The Daily Cheese — Friday, 4 December')
  assert.match(r.text, /^The Daily Cheese — Friday, 4 December\n3 to do first\. 13 more can wait\./)
  assert.match(r.text, /1\. Say yes to 13 customer replies — Today/)
  assert.match(r.text, /2\. Collect the first 21 Tutus .* — Today \(Jane\)/)
  assert.match(r.text, /3\. Decide restocks for 6 products — By Tue 8 Dec/)
  assert.match(r.text, /- Late deliveries \(3\): PO 2412 Staples, Sparkle Tee; PO 2387 L&L; PO 2417 Antonio's/)
  // lib/whats-new.ts finds each update in an earlier edition's text to announce it once.
  for (const n of news) assert.ok(r.text.includes(n.text))
  assert.equal((r.html.match(/<details/g) ?? []).length, 3)
  assert.ok(!/<script/i.test(r.html))
  assert.match(r.html, /Still needed\? 1 old to-do/)
})

test('a quiet morning says so', () => {
  const r = render({ dateLabel: 'Monday, 7 December', quote: { text: 'q', who: 'w' }, arranged: arrange([], today), customers: [], stale: [], tidy: [], news: [], today })
  assert.match(r.text, /Nothing needs you today\./)
})
