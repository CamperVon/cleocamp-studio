import { db } from '@/lib/db'
import { laMidnight } from '@/lib/dates'
import { quoteOfTheDay } from '@/lib/quotes'
import { URGENT_WINDOW_DAYS } from '@/lib/production-view'
import { coversPo, sameDayRepeats, type ListLine } from '@/lib/mouse/dupes'
import { updateAnchor } from '@/lib/whats-new'

/**
 * The Daily Cheese — Cleo, 17 Sept 2026, after workshopping it turn by turn:
 * brief, focused only on what is red (overdue or due within
 * URGENT_WINDOW_DAYS — same definition as Products in production, never a
 * second one), no backstory, full sentences telling the reader what to do
 * rather than narrating what happened, no questions section for now, and
 * a calendar entry only counts if Jane is specifically named in it — "Call
 * with Cosmo?" doesn't belong here because Jane isn't on that call.
 * OVERDUE itself has a two-day grace before the word is used at all — see
 * isReallyOverdue below.
 *
 * Deliberately NOT an LLM composition, unlike composeAmReport/composeDigest.
 * Cleo's own words: "no opus overwriting or explaining or exaggerations."
 * Every red thing here already has a mechanical reason (a date passed, a
 * date is close, someone said "urgent") — templating it keeps that reason
 * the whole sentence, instead of leaving prose free to invent tone that
 * was never asked for.
 */

const DAY = 864e5

/**
 * Where a line opens in the app. Brandon, 7 Oct 2026: tap a to-do in the
 * email and update it there. The team's phones are signed in, so a link
 * lands on the row itself (app/ui/jump.tsx opens a page at #rec-<id>).
 */
export const APP = 'https://admin.cleocamp.com'

/**
 * One thing that may need someone. `sentence` is the old one-line form, kept
 * for the plain-text fallbacks; `title` is the verb-first line for the top
 * three, `brief` the short form for "Later", `note` the line under a top one.
 */
export type Kind = 'support' | 'po' | 'run' | 'calendar' | 'todo' | 'stock' | 'wholesale'
export type Item = {
  on: Date; tag: string; sentence: string; href?: string; from?: ListLine
  kind?: Kind; title?: string; brief?: string; note?: string; who?: string
  /** Urgent with no date, or a todo about a delivery: ranks with what is due today. */
  pressing?: boolean
  /** For a stock line: the soonest order-by date, if any. */
  orderBy?: Date
  /** For a draft PO: the day it was made. A draft is unsent, never "late". */
  since?: Date
}

/**
 * The "New" block at the top of an edition: changes to the app no earlier
 * edition announced (lib/whats-new.ts), each as its few-word title linking
 * to its full write-up on the What's new page, then what came in from Shopify since
 * the last edition went out (lib/shopify-catchup.ts). Brandon, 8 Oct 2026:
 * "alert the team of this (and all new updates continually) in the daily
 * cheese". Fixed sentences, like everything here. Pure.
 */
export function newLines(app: Array<{ on: string; title: string }>, fromShopify: string[]): Array<{ text: string; href?: string }> {
  return [
    ...app.map((u) => ({ text: u.title, href: `${APP}/whats-new#${updateAnchor(u)}` })),
    ...fromShopify.map((t) => ({ text: `From Shopify: ${t}`, href: `${APP}/products` })),
  ]
}

// Cleo, 17 Sept 2026: "Overdue is so harsh. Let's only make something
// overdue if it's 2 days late. Otherwise make it today." A date that
// passed yesterday reads exactly like one due today — OVERDUE is reserved
// for something that has genuinely sat unresolved a while.
//
// `today` is always UTC-midnight-of-the-LA-day (laMidnight), but PurchaseOrder
// .expectedAt and ActionItem.dueDate are written as noon Pacific — 19:00 UTC,
// via `new Date(dateString + 'T12:00:00-07:00')` — so a raw millisecond diff
// between the two is off by most of a day and can round PO 2371 (genuinely 2
// days late on 17 Sept, due 15 Sept) down to 1. Reconstructing `on` at UTC
// midnight from its own ISO date first removes that offset before diffing.
/** The day a date belongs to, for matching lines on one list: noon-Pacific and UTC-midnight dates both land on their own ISO date. */
const isoDay = (on: Date) => on.toISOString().slice(0, 10)

function daysLate(on: Date, today: Date): number {
  const onMidnight = new Date(on.toISOString().slice(0, 10) + 'T00:00:00Z')
  return Math.round((today.getTime() - onMidnight.getTime()) / DAY)
}
const isReallyOverdue = (on: Date, today: Date) => daysLate(on, today) >= 2

function tag(on: Date, today: Date): string {
  const late = daysLate(on, today)
  if (late >= 2) return 'OVERDUE'
  if (late >= 0) return 'TODAY' // due today, or only 1 day late — same word either way
  const ahead = -late
  if (ahead === 1) return 'TOMORROW'
  return on.toISOString().slice(0, 10).toUpperCase()
}

function duePhrase(on: Date, today: Date): string {
  const late = daysLate(on, today)
  if (late >= 2) return 'It is overdue.'
  if (late >= 0) return 'It is due today.'
  const ahead = -late
  if (ahead === 1) return 'It is due tomorrow.'
  return `It is due ${on.toISOString().slice(0, 10)}.`
}

const period = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`)

// ── Short forms ──────────────────────────────────────────────

/** "Jane: collect the Tutus" → who "Jane", rest "Collect the Tutus". Names only the team's. Pure. */
export function splitWho(title: string): { who?: string; rest: string } {
  const m = title.match(/^((?:Cleo|Jane|Brandon)(?:(?:,\s*|\s+and\s+|\s*&\s*)(?:Cleo|Jane|Brandon))*)\s*:\s*(.+)$/)
  if (!m) return { rest: title.trim() }
  const rest = m[2].trim()
  return { who: m[1], rest: rest.charAt(0).toUpperCase() + rest.slice(1) }
}

// Verbs (and a few openers) a to-do starts with: lower-cased when it sits mid-line in "Later".
const VERBS = new Set(`after before when once add ask book call cancel chase check collect confirm decide drop email find fix follow get give log make mark order
pay pick post pull reorder resolve return say send ship sign tell update upload write`.split(/\s+/))

/** A title as it reads after a semicolon: verbs lower-cased, names left alone, no full stop. Pure. */
export function midLine(s: string): string {
  const t = s.trim().replace(/[.]$/, '')
  const first = t.split(/\s/)[0]
  return VERBS.has(first.toLowerCase()) ? first.toLowerCase() + t.slice(first.length) : t
}

const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
/** "Tue 8 Dec". */
const shortDate = (d: Date) => SHORT_DATE.format(new Date(isoDay(d) + 'T00:00:00Z')).replace(',', '')
/** "8 Dec". */
const dayMonth = (d: Date) => DAY_MONTH.format(new Date(isoDay(d) + 'T00:00:00Z'))

/** The deadline on a line: "Today", "Tomorrow", "By Tue 8 Dec", "5 days late". Pure. */
export function whenLabel(i: Pick<Item, 'on' | 'tag' | 'kind' | 'orderBy' | 'since'>, today: Date): string {
  if (i.tag === 'URGENT') return 'Urgent'
  if (i.tag === 'DRAFT') return i.since ? `Draft since ${dayMonth(i.since)}` : 'Draft'
  if (i.kind === 'support' || i.kind === 'wholesale') return 'Today'
  if (i.kind === 'stock') return i.orderBy && i.orderBy >= today ? `By ${shortDate(i.orderBy)}` : 'This week'
  const late = daysLate(i.on, today)
  if (late >= 2) return `${late} days late`
  if (late >= 0) return 'Today'
  if (late === -1) return 'Tomorrow'
  return `By ${shortDate(i.on)}`
}

/** "3 wks", "2 months". Pure. */
export function ageLabel(days: number): string {
  return days >= 60 ? `${Math.round(days / 30)} months` : `${Math.max(1, Math.round(days / 7))} wks`
}

// ── Stock: every restock and reorder warning as one line ─────

/**
 * Friday 4 Dec 2026 carried nine stock lines, and Bean Bag, You Dress and
 * Boy Belt each twice: once as "running out by size", once as "order by".
 * One decision, one line: which products, the soonest order-by date, the
 * soonest size to run out, and what is already sold out. Read from the
 * alerts' own fixed wording (lib/forecast.ts thinAlert, thinText and the
 * "Order X by" line), so it says nothing the forecast did not. Pure.
 */
export function stockSummary(alerts: Array<{ dedupeKey: string; severity: string; message: string }>, today: Date): Item | null {
  if (!alerts.length) return null
  const names: string[] = []
  const add = (n: string) => { if (!names.includes(n)) names.push(n) }
  const orders: Array<{ name: string; by: Date }> = []
  const soldOut: string[] = []
  let soonest: { label: string; days: number } | null = null
  let urgent = false
  for (const a of alerts) {
    if (a.severity === 'URGENT') urgent = true
    const order = a.message.match(/^Order (.+?) by (\d{4}-\d{2}-\d{2})\./)
    if (order) { add(order[1]); orders.push({ name: order[1], by: new Date(order[2] + 'T00:00:00Z') }); continue }
    const thin = a.message.match(/^(.+?) is (?:running out|getting low) by size: (.+?)(?: \(and \d+ more\))?\. (?:A new run|There is still time)/)
    if (!thin) { add(a.message.split(/[.:]/)[0].slice(0, 60)); continue }
    add(thin[1])
    for (const part of thin[2].split('; ')) {
      const [label, rest = ''] = part.split(/: ([^]*)/)
      // A one-colour product's only size is its colour: "Cleo Bag — Silver", not "Cleo Bag — Silver Silver".
      const what = thin[1].endsWith(label) ? thin[1] : `${thin[1]} ${label}`
      if (/^sold out/.test(rest)) { if (!soldOut.includes(what)) soldOut.push(what); continue }
      const d = rest.match(/out in about (\d+) (days|weeks)/)
      if (d) {
        const days = Number(d[1]) * (d[2] === 'weeks' ? 7 : 1)
        if (!soonest || days < soonest.days) soonest = { label: what, days }
      }
    }
  }
  const ahead = orders.filter((o) => o.by >= today).sort((a, b) => a.by.getTime() - b.by.getTime())
  const passed = orders.filter((o) => o.by < today).map((o) => o.name)
  const sentences: string[] = []
  if (ahead.length) {
    sentences.push(`${ahead[0].name} needs ordering by ${dayMonth(ahead[0].by)}` +
      ahead.slice(1, 3).map((o) => ` and ${o.name} by ${dayMonth(o.by)}`).join('') + '.')
  }
  if (passed.length) sentences.push(`The order-by date has passed for ${listAnd(upTo(passed, 3))}.`)
  if (soonest) sentences.push(`${soonest.label} runs out in about ${soonest.days < 14 ? `${soonest.days} days` : `${Math.round(soonest.days / 7)} weeks`}.`)
  if (soldOut.length) sentences.push(`Sold out: ${listAnd(upTo(soldOut, 4))}.`)
  const n = names.length
  return {
    on: ahead[0]?.by ?? today,
    tag: urgent ? 'RESTOCK' : 'LOW',
    kind: 'stock',
    orderBy: ahead[0]?.by,
    pressing: urgent || (!!ahead[0] && daysLate(ahead[0].by, today) >= -7),
    title: n === 1 ? `Decide on a restock for ${names[0]}` : `Decide restocks for ${n} products`,
    brief: listAnd(upTo(names, 5)),
    note: sentences.join(' '),
    sentence: `${n === 1 ? `Decide on a restock for ${names[0]}` : `Decide restocks for ${n} products: ${listAnd(names)}`}. ${sentences.join(' ')}`.trim(),
    href: `${APP}/products`,
  }
}

/** The first n, then "3 more" as the last item. */
const upTo = (xs: string[], n: number) => xs.length > n ? [...xs.slice(0, n), `${xs.length - n} more`] : xs
const listAnd = (xs: string[]) => xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`

// ── Ranking: three first, the rest folded ───────────────────

/**
 * Brandon, 6 Dec 2026: "the daily cheese is getting cluttered ... the todos
 * are getting muddy and too many." He approved a mockup with three to-dos on
 * top, each a verb and a deadline, and the rest folded into one line per
 * kind. The three are picked in a fixed order, never by judgement:
 * customers waiting; then anything urgent, or a delivery or a stock line due
 * today or tomorrow; then restocks whose order-by date is inside a week;
 * then other things due today or tomorrow; then late deliveries, newest
 * first; then late to-dos, newest first; then what is coming up.
 */
export const TOP = 3

function tier(i: Item, today: Date): number {
  const late = daysLate(i.on, today)
  const soon = late >= -1 && late <= 1
  const delivery = i.kind === 'po' || i.kind === 'run' || i.kind === 'wholesale'
  if (i.kind === 'support') return 0
  if (i.kind === 'stock') return i.pressing ? 2 : 6
  if (i.tag === 'URGENT' || (soon && (delivery || i.pressing))) return 1
  if (soon) return 3
  if (delivery && (late >= 2 || i.tag === 'DRAFT')) return 4
  if (late >= 2) return 5
  return 6
}

export type Arranged = {
  top: Item[]
  later: Array<{ label: string; items: Item[] }>
}

/** The three on top and the rest by kind. Pure. */
export function arrange(items: Item[], today: Date): Arranged {
  const ranked = items
    .map((i, n) => ({ i, n, t: tier(i, today) }))
    .sort((a, b) => a.t - b.t ||
      // A forgotten draft after deliveries that are actually late.
      Number(a.i.tag === 'DRAFT') - Number(b.i.tag === 'DRAFT') ||
      // Late things newest first: the one that slipped yesterday is still live.
      ((a.t === 4 || a.t === 5) ? b.i.on.getTime() - a.i.on.getTime() : a.i.on.getTime() - b.i.on.getTime()) ||
      a.n - b.n)
    .map((x) => x.i)
  const top = ranked.slice(0, TOP)
  const rest = ranked.slice(TOP)
  const isLate = (i: Item) => daysLate(i.on, today) >= 2 && i.tag !== 'URGENT'
  const delivery = (i: Item) => i.kind === 'po' || i.kind === 'run' || i.kind === 'wholesale'
  const comingUp = rest.filter((i) => i.kind !== 'stock' && (!isLate(i) || i.kind === 'support') && i.tag !== 'DRAFT')
  const allToday = comingUp.every((i) => daysLate(i.on, today) >= 0 || i.tag === 'URGENT')
  const groups = [
    { label: allToday ? 'Also due today' : 'Coming up', items: comingUp },
    { label: 'Restocks', items: rest.filter((i) => i.kind === 'stock') },
    // A draft has not gone to the vendor, so nothing about it can be late
    // (Brandon, 9 Dec 2026: PO 2427 sat under "Late deliveries" as a draft).
    { label: 'Late deliveries', items: rest.filter((i) => delivery(i) && isLate(i) && i.tag !== 'DRAFT') },
    { label: 'Draft POs not sent yet', items: rest.filter((i) => i.tag === 'DRAFT') },
    { label: 'Past due, newest first', items: rest.filter((i) => !delivery(i) && i.kind !== 'stock' && isLate(i)) },
  ]
  return { top, later: groups.filter((g) => g.items.length) }
}

/** The line under the date. Fixed wording. Pure. */
export function headline(top: number, later: number): string {
  if (!top) return 'Nothing needs you today.'
  return `${top} to do first.${later ? ` ${later} more can wait.` : ' That is all.'}`
}

// ── Gathering ────────────────────────────────────────────────

/**
 * The suffix on a "still needed?" suggestion (lib/mouse/tidy.ts
 * suggestStaleCloses). A to-do carrying it is out of the Cheese until a
 * person keeps it, and listed once under "Still needed?".
 */
export const STILL_NEEDED = 'Still needed?'

export async function buildDailyCheeseItems(): Promise<Item[]> {
  const today = laMidnight(0)
  const cutoff = laMidnight(-URGENT_WINDOW_DAYS)

  const [pos, runs, events, todos] = await Promise.all([
    db.purchaseOrder.findMany({
      where: { status: { in: ['DRAFT', 'SENT', 'PARTIALLY_RECEIVED'] } },
      include: {
        vendor: true,
        lines: { include: { component: true, productVariant: { include: { product: true, colorway: true } } } },
      },
    }),
    db.productionRun.findMany({
      where: { status: { notIn: ['RECEIVED', 'CANCELLED'] } },
      include: { product: true, vendor: true },
    }),
    // A three-day window, same as everything else that's "red" — a calendar
    // entry further out isn't today's problem yet.
    db.calendarEvent.findMany({ where: { date: { gte: today, lte: cutoff } } }),
    // A to-do asked about as "still needed?" waits for its tap on Home instead.
    db.actionItem.findMany({ where: { resolved: false, kind: 'TODO', NOT: { closeSuggestion: { endsWith: STILL_NEEDED } } } }),
  ])

  const out: Item[] = []
  const coveredProductIds = new Set<string>()

  // ── Orders ────────────────────────────────────────────────
  for (const po of pos) {
    const isPast = !!po.expectedAt && po.expectedAt < today && po.status !== 'PARTIALLY_RECEIVED'
    const dueSoon = !!po.expectedAt && po.expectedAt >= today && po.expectedAt <= cutoff
    // A draft is a normal working state, not a fault. Brandon, 18 Sept 2026:
    // "Sometimes they are going to be drafts for a minute as they are being
    // reviewed internally." A draft earns a mention once it has sat long
    // enough to look forgotten rather than in progress, on the same three
    // days everything else here uses. A draft whose own expected date is
    // close is still caught by dueSoon above, whatever its age.
    const staleDraft = po.status === 'DRAFT' && daysLate(po.createdAt, today) >= URGENT_WINDOW_DAYS
    if (!isPast && !dueSoon && !staleDraft) continue

    for (const l of po.lines) if (l.productVariant) coveredProductIds.add(l.productVariant.product.id)

    const products = [...new Set(po.lines.map((l) => l.productVariant?.product.name).filter(Boolean))] as string[]
    const what = products.length ? products.join(', ') : 'this order'
    // Boy Belt, Boy Belt - Black and Boy Belt - White read as one product.
    const short = listAnd(upTo(products, 2))
    const on = po.expectedAt ?? po.orderedAt ?? today
    const late = isPast && isReallyOverdue(on, today)
    const sentence = staleDraft
      ? `PO ${po.poNumber} (${po.vendor.name}, ${what}) has been a draft since ` +
        `${po.createdAt.toISOString().slice(0, 10)} and has not gone out.`
      : late
        ? `PO ${po.poNumber} (${po.vendor.name}, ${what}) is overdue. Confirm when it will ship.`
        : `PO ${po.poNumber} (${po.vendor.name}, ${what}). ${duePhrase(on, today)} Confirm it is on track.`
    const named = products.length ? ` (${what})` : ''
    out.push({
      on, tag: staleDraft ? 'DRAFT' : tag(on, today), sentence, kind: 'po',
      title: staleDraft ? `Send or drop draft PO ${po.poNumber} to ${po.vendor.name}${named}`
        : late ? `Chase PO ${po.poNumber} from ${po.vendor.name}${named}`
          : `Check PO ${po.poNumber} from ${po.vendor.name} is on track${named}`,
      brief: `PO ${po.poNumber} ${po.vendor.name}${products.length ? `, ${short}` : ''}`,
      ...(staleDraft ? { since: po.createdAt } : {}),
      href: `${APP}/po/${encodeURIComponent(po.poNumber)}`,
      from: { day: isoDay(on), source: 'po', text: `PO ${po.poNumber} ${po.vendor.name} ${what}`, poNumber: po.poNumber },
    })
  }

  // ── Runs at a maker ───────────────────────────────────────
  // Skip a run whose product is already covered by a red order above — a
  // run finishing and its cut-and-sew PO coming due are usually the same
  // shipment told twice.
  for (const r of runs) {
    if (!r.expectedReadyAt || coveredProductIds.has(r.productId)) continue
    const isPast = r.expectedReadyAt < today
    const dueSoon = r.expectedReadyAt >= today && r.expectedReadyAt <= cutoff
    if (!isPast && !dueSoon) continue
    const vendor = r.vendor?.name ?? 'the maker'
    const late = isPast && isReallyOverdue(r.expectedReadyAt, today)
    const sentence = late
      ? `${r.product.name} at ${vendor} is overdue. Confirm when it will be ready.`
      : `${r.product.name} at ${vendor}. ${duePhrase(r.expectedReadyAt, today)} Confirm it is ready.`
    out.push({
      on: r.expectedReadyAt, tag: tag(r.expectedReadyAt, today), sentence, kind: 'run',
      title: late ? `Chase ${r.product.name} at ${vendor}` : `Check ${r.product.name} is ready at ${vendor}`,
      brief: `${r.product.name} at ${vendor}`,
      href: `${APP}/products#rec-${r.productId}`,
      from: { day: isoDay(r.expectedReadyAt), source: 'run', text: `${r.product.name} ${vendor}` },
    })
  }

  // ── Calendar — only when Jane is actually named ────────────
  // Cleo, 17 Sept: "don't pick up things from the calendar unless Jane is
  // specifically mentioned. Jane is not on that call."
  for (const e of events) {
    const mentionsJane = /\bjane\b/i.test(e.title) || (!!e.notes && /\bjane\b/i.test(e.notes))
    if (!mentionsJane) continue
    const sentence = `${period(e.title)} ${duePhrase(e.date, today)}`
    const { who, rest } = splitWho(e.title)
    // The calendar lives on Home; there is no page per entry.
    out.push({ on: e.date, tag: tag(e.date, today), sentence, kind: 'calendar', title: rest.replace(/[.]$/, ''), who, href: `${APP}/`, from: { day: isoDay(e.date), source: 'calendar', text: e.title } })
  }

  // ── Todos ─────────────────────────────────────────────────
  // Cleo, 17 Sept 2026: a todo scoped to a VENDOR is a pricing or
  // relationship conversation, not a production or shipping task — that's
  // Cleo and Brandon's to carry, not this report's.
  for (const i of todos.filter((i) => i.entityType !== 'VENDOR')) {
    const isPast = !!i.dueDate && i.dueDate < today
    const window = laMidnight(-(i.remindDaysBefore ?? URGENT_WINDOW_DAYS))
    const dueSoon = !!i.dueDate && i.dueDate >= today && i.dueDate <= window
    const urgentNoDate = i.urgent && !i.dueDate
    if (!isPast && !dueSoon && !urgentNoDate) continue
    const on = urgentNoDate ? today : (i.dueDate ?? i.createdAt)
    const sentence = isPast && isReallyOverdue(i.dueDate!, today)
      ? `${period(i.title)} It is overdue.`
      : urgentNoDate
        ? `${period(i.title)} This is urgent.`
        : `${period(i.title)} ${duePhrase(i.dueDate!, today)}`
    const { who, rest } = splitWho(i.title)
    out.push({
      on, tag: urgentNoDate ? 'URGENT' : tag(on, today), sentence, kind: 'todo',
      title: rest.replace(/[.]$/, ''), who,
      pressing: i.urgent || ['PURCHASE_ORDER', 'PRODUCTION_RUN'].includes(i.entityType),
      href: `${APP}/items#rec-${i.id}`,
      from: { day: isoDay(on), source: 'todo', text: i.title },
    })
  }

  // A PO coming due and the to-do to collect it are one delivery: keep the
  // to-do, which says what to do, and say which PO it settles.
  for (let p = out.length - 1; p >= 0; p--) {
    const po = out[p]
    if (po.kind !== 'po' || po.tag === 'DRAFT' || !po.from?.poNumber) continue
    const by = out.find((t) => (t.kind === 'todo' || t.kind === 'calendar') && t.from!.day === po.from!.day && coversPo(t.from!.text, po.from!))
    if (!by) continue
    by.pressing = true
    by.note = [by.note, `This is PO ${po.from.poNumber} coming due, so logging it in ticks off the PO too.`].filter(Boolean).join(' ')
    out.splice(p, 1)
  }

  // Wholesale boxes nobody marked as shipped (Brandon, 25 Oct 2026: Cosimo's
  // first order went out and sat two weeks unmarked, so stock looked higher
  // than it was). Paid orders only, a week old; each box is marked as it goes.
  const { slowWholesaleShipments } = await import('@/lib/shipments')
  for (const o of await slowWholesaleShipments(7).catch(() => [])) {
    const when = new Date(o.createdAt).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' })
    out.push({
      on: today, tag: 'SHIPPED?', kind: 'wholesale',
      sentence: `Wholesale order ${o.name}${o.customer ? ` (${o.customer})` : ''}, paid ${when}, has ${o.units} item${o.units === 1 ? '' : 's'} not marked shipped in Shopify${o.partly ? ' after part of it went' : ''}. If any went out, tell Mouse what was in the box.`,
      title: `Mark wholesale order ${o.name} shipped in Shopify`,
      note: `${o.customer ? `${o.customer}, paid` : 'Paid'} ${when}. ${o.units} item${o.units === 1 ? '' : 's'} not marked shipped${o.partly ? ' after part of it went' : ''}. If any went out, tell Mouse what was in the box.`,
      brief: `wholesale ${o.name}${o.customer ? ` (${o.customer})` : ''} not marked shipped`,
      href: `https://admin.shopify.com/store/cleocamp/orders?query=${encodeURIComponent(o.name)}`,
      from: { day: isoDay(today), source: 'todo', text: `wholesale ${o.name} shipped` },
    })
  }

  // One event, one line (Brandon, 16 Oct 2026: "lots of doubled up todos").
  const repeats = sameDayRepeats(out.map((i) => i.from!))
  for (let n = out.length - 1; n >= 0; n--) if (repeats.has(n)) out.splice(n, 1)

  // Stock running low, from the forecast's own alerts (lib/forecast.ts), so
  // the email and Home never disagree. Since 6 Dec 2026, one line for all of
  // them. A snoozed alert stays out.
  const stockAlerts = await db.alert.findMany({
    where: { resolved: false, OR: [{ dedupeKey: { startsWith: 'thin:' } }, { dedupeKey: { startsWith: 'order:' } }] },
    orderBy: { createdAt: 'asc' },
  })
  const stock = stockSummary(stockAlerts, today)
  if (stock) out.push(stock)

  // Customer replies Mouse has drafted, waiting on a person's tap. Brandon,
  // 24 Sept 2026: a customer is waiting on each one.
  const waiting = await db.supportCase.count({ where: { status: 'OPEN', category: { not: 'SPAM' }, draftReply: { not: null } } })
  if (waiting) {
    out.unshift({
      on: today, tag: 'SUPPORT', kind: 'support',
      sentence: `${waiting} customer ${waiting === 1 ? 'reply is' : 'replies are'} drafted and waiting for a yes on the Support page.`,
      title: `Say yes to ${waiting} customer ${waiting === 1 ? 'reply' : 'replies'}`,
      note: waiting === 1 ? 'Mouse has drafted it. A customer is waiting on it.' : `Mouse has drafted each one. Customers are waiting on all ${waiting}.`,
      brief: `${waiting} customer ${waiting === 1 ? 'reply' : 'replies'} to say yes to`,
      href: `${APP}/support`,
    })
  }

  // Shoppers who asked to hear when a sold-out size came back, now that
  // Shopify has it again (16 Dec 2026). Emailing them is a tap on Support.
  try {
    const { waitingList } = await import('@/lib/restock')
    const { groups } = await waitingList()
    for (const g of groups.filter((x) => (x.stock ?? 0) > 0)) {
      const n = g.people.length
      const what = `${g.productTitle}${g.variantTitle && g.variantTitle !== 'Default Title' ? ` ${g.variantTitle}` : ''}`
      out.push({
        on: today, tag: 'SUPPORT', kind: 'support',
        sentence: `${what} is back in stock and ${n} ${n === 1 ? 'shopper is' : 'shoppers are'} waiting to hear. Email them from the Support page.`,
        title: `Tell ${n} ${n === 1 ? 'shopper' : 'shoppers'} ${what} is back`,
        note: `${n === 1 ? 'They' : `All ${n}`} asked to be told on the product page.`,
        brief: `${what} back for ${n} waiting`,
        href: `${APP}/support`,
      })
    }
  } catch (e) {
    console.error('daily cheese: restock list failed', e)
  }
  return out
}

/** Housekeeping for the one "Tidy-up" line: none of it is anyone's job today. */
export async function tidyUp(): Promise<Array<{ text: string; href: string }>> {
  const out: Array<{ text: string; href: string }> = []
  // The weekly review's suggestions (Monday) and duplicates, until someone taps them.
  const looksDone = await db.actionItem.count({ where: { resolved: false, closeSuggestion: { not: null }, NOT: { closeSuggestion: { endsWith: STILL_NEEDED } } } })
  if (looksDone) out.push({ text: `${looksDone} to-do${looksDone === 1 ? '' : 's'} Mouse thinks ${looksDone === 1 ? 'is' : 'are'} done`, href: `${APP}/` })
  // Components on no product never show on Products and the forecast cannot
  // count them (Brandon, 7 Oct 2026). A day's grace.
  const orphans = await db.component.count({
    where: { active: true, offProducts: false, category: { not: 'PACKAGING' }, usedIn: { none: {} }, createdAt: { lt: new Date(Date.now() - DAY) } },
  })
  if (orphans) out.push({ text: `${orphans} component${orphans === 1 ? '' : 's'} on no product`, href: `${APP}/components` })
  // The style system's loose ends (8 Oct 2026); the full list is on Products.
  const { styleReport } = await import('@/lib/style-report')
  const styleLines = await styleReport().catch(() => [] as string[])
  if (styleLines.length && !styleLines[0].startsWith('Style system: nothing')) {
    out.push({ text: `${styleLines.length} style number${styleLines.length === 1 ? '' : 's'} to settle`, href: `${APP}/products` })
  }
  return out
}

export type Stale = { text: string; age: string; href: string }

/**
 * Brandon, 9 Dec 2026, of 32 old to-dos run together as one paragraph of
 * links: "this is garbage and useless". The email names only the old ones
 * that cost something if they are forgotten: money we owe or are owed,
 * then a product about to run out. Everything else is a count and one link
 * to Home, where each is kept or closed. Picked by fixed words, never by a
 * model, oldest first within each kind. Pure.
 */
export const STALE_SHOWN = 3
const MONEY = /\bpay\b|\bpaid\b|\bpayment\b|\binvoice\b|\$\d/i
const STOCK = /running low|\breorder\b|\brestock\b|sold out|on hand is down|runs? out/i
export function pickStale(stale: Stale[]): { shown: Array<Stale & { why: 'Money' | 'Stock' }>; moreMoney: number } {
  const money = stale.filter((s) => MONEY.test(s.text))
  const stock = stale.filter((s) => !MONEY.test(s.text) && STOCK.test(s.text))
  const shown = [
    ...money.map((s) => ({ ...s, why: 'Money' as const })),
    ...stock.map((s) => ({ ...s, why: 'Stock' as const })),
  ].slice(0, STALE_SHOWN)
  return { shown, moreMoney: money.length - shown.filter((s) => s.why === 'Money').length }
}

/** The to-dos waiting on "still needed?", oldest first. */
async function stillNeeded(today: Date): Promise<Stale[]> {
  const rows = await db.actionItem.findMany({
    where: { resolved: false, closeSuggestion: { endsWith: STILL_NEEDED } },
    orderBy: { createdAt: 'asc' }, select: { id: true, title: true, createdAt: true },
  })
  return rows.map((r) => ({
    text: midLine(splitWho(r.title).rest),
    age: ageLabel(Math.round((today.getTime() - r.createdAt.getTime()) / DAY)),
    href: `${APP}/items#rec-${r.id}`,
  }))
}

/**
 * One Cheese line for a stock alert. Pure. `thin:<productId>` is a size
 * running low, `order:<id>` a whole product or component to reorder soon.
 * The Cheese itself now folds every alert into stockSummary; this stays for
 * anything that lists them one by one.
 */
export function stockItem(a: { dedupeKey: string; severity: string; message: string }, today: Date): Item {
  const [kind, id] = a.dedupeKey.split(':')
  const urgent = a.severity === 'URGENT'
  // A component's forecast note reads "Using ... a day"; a product's "Selling".
  const href = kind === 'order' && a.message.includes(' Using ')
    ? `${APP}/components#rec-${id}`
    : `${APP}/products#rec-${id}`
  return {
    on: today,
    tag: kind === 'order' ? 'REORDER' : urgent ? 'RESTOCK' : 'LOW',
    sentence: a.message,
    href,
    from: { day: isoDay(today), source: 'todo', text: a.message.slice(0, 60) },
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const attr = (s: string) => escapeHtml(s).replace(/"/g, '&quot;')

/** A line's sentence, as a link when it has somewhere to open. Pure. */
export function sentenceHtml(i: Item): string {
  return i.href
    ? `<a href="${attr(i.href)}" style="color:#3A342A;text-decoration:underline;text-decoration-color:#D9A79C;">${escapeHtml(i.sentence)}</a>`
    : escapeHtml(i.sentence)
}

// ── The email ────────────────────────────────────────────────

export type Edition = {
  dateLabel: string
  quote: { text: string; who: string }
  arranged: Arranged
  customers: string[]
  stale: Stale[]
  tidy: Array<{ text: string; href: string }>
  news: Array<{ text: string; href?: string }>
  today: Date
}

/** The plain-text and HTML of one edition from what was gathered. Pure. */
export function render(e: Edition): { subject: string; text: string; html: string } {
  const { top, later } = e.arranged
  const laterCount = later.reduce((n, g) => n + g.items.length, 0)
  const head = headline(top.length, laterCount)
  const subject = `The Daily Cheese — ${e.dateLabel}`
  const when = (i: Item) => whenLabel(i, e.today)
  const label = (i: Item) => i.title ?? i.sentence
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
  const brief = (i: Item) => cap(midLine(i.brief ?? i.title ?? i.sentence))
  const picked = pickStale(e.stale)
  const n = e.stale.length
  const staleHead = `${n} old to-do${n === 1 ? '' : 's'} to keep or close`
  const others = n - picked.shown.length
  const staleRest = picked.shown.length
    ? `${others ? `${others} more${picked.moreMoney ? `, ${picked.moreMoney} of them about money` : ''}. ` : ''}Keep or close each on Home:`
    : `Open 3 weeks or more. Keep or close each on Home:`

  const text = [
    `The Daily Cheese — ${e.dateLabel}`,
    head,
    `"${e.quote.text}" — ${e.quote.who}`,
    '',
    ...(top.length ? ['Do these first:', ...top.map((i, n) =>
      `${n + 1}. ${label(i)} — ${when(i)}${i.who ? ` (${i.who})` : ''}${i.note ? `\n   ${i.note}` : ''}${i.href ? `\n   ${i.href}` : ''}`), ''] : []),
    ...(e.customers.length ? ['Customers:', ...e.customers.map((c) => `- ${c}`), ''] : []),
    ...(later.length ? [`Later: ${laterCount} more`, ...later.flatMap((g) => [`${g.label} (${g.items.length}):`,
      ...g.items.map((i) => `- ${brief(i)} — ${when(i)}`), '']), ''] : []),
    ...(e.stale.length ? [staleHead, ...picked.shown.map((s) => `- ${s.why}: ${cap(s.text)} (${s.age} old)`), `${staleRest} ${APP}/#still-needed`, ''] : []),
    ...(e.tidy.length ? ['Tidy-up when you have a minute:', ...e.tidy.map((t) => `- ${t.text}`), ''] : []),
    // Each update's link carries its anchor: lib/whats-new.ts announces a line once by finding it in an earlier edition's text.
    ...(e.news.length ? [`New in the app (${e.news.length}):`, ...e.news.map((n) => `- ${n.text}${n.href ? `\n  ${n.href}` : ''}`), `What each one does: ${APP}/whats-new`, ''] : []),
    '— Studio Mouse',
  ].join('\n').replace(/\n{3,}/g, '\n\n')

  const pill = (i: Item) => {
    const w = when(i)
    const soft = w.startsWith('By ') || w === 'This week' || w.startsWith('Draft')
    return `<span style="display:inline-block;font-size:11.5px;font-weight:700;white-space:nowrap;border-radius:6px;padding:3px 7px;${soft ? 'color:#AE3527;background:#fff;border:1px solid #E3B0A6;' : 'color:#fff;background:#AE3527;'}">${escapeHtml(w)}</span>`
  }
  // Tables, not flexbox: Gmail and Outlook drop display:flex and gap
  // (Brandon, 21 Sept 2026: "the overdue stamps are crowding the text").
  const topHtml = top.map((i, n) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
           style="border-collapse:separate;border-radius:12px;background:#FBECE9;border:1px solid #EFC8C0;margin-top:8px;">
      <tr>
        <td valign="top" width="34" style="padding:12px 0 12px 12px;">
          <span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:12px;background:#AE3527;color:#fff;font-weight:700;font-size:13px;text-align:center;">${n + 1}</span>
        </td>
        <td valign="top" style="padding:12px 6px ${i.who || i.note ? '0' : '12px'} 4px;">
          ${i.href ? `<a href="${attr(i.href)}" style="color:#2a241c;font-weight:700;font-size:15px;line-height:1.35;text-decoration:underline;text-decoration-color:#D9A79C;">${escapeHtml(label(i))}</a>` : `<b style="font-size:15px;color:#2a241c;">${escapeHtml(label(i))}</b>`}
        </td>
        <td valign="top" align="right" style="padding:12px 12px 0 6px;white-space:nowrap;">${pill(i)}</td>
      </tr>
      ${i.who || i.note ? `<tr><td></td><td colspan="2" style="padding:3px 12px 12px 4px;color:#5d554a;font-size:13px;line-height:1.45;">${i.who ? `<b style="color:#AE3527;">${escapeHtml(i.who)}.</b> ` : ''}${i.note ? escapeHtml(i.note) : ''}</td></tr>` : ''}
      </tr>
    </table>`).join('')

  const section = (t: string, first = false) => `<div style="font-size:12px;font-weight:700;color:#726B5E;margin:${first ? '18' : '22'}px 0 6px;">${escapeHtml(t)}</div>`
  // <details> folds in Apple Mail; Gmail shows it open, which still reads as short lines.
  const fold = (summary: string, body: string, open: boolean) => `
    <details${open ? ' open' : ''} style="border-top:1px solid #EDE8DB;margin-top:16px;padding-top:4px;">
      <summary style="cursor:pointer;font-size:14px;font-weight:700;color:#3A342A;padding:10px 0;">${escapeHtml(summary)}</summary>
      ${body}
    </details>`
  const sub = (t: string) => `<div style="font-size:12px;font-weight:700;color:#726B5E;margin:10px 0 2px;">${escapeHtml(t)}</div>`
  // One thing per row, what to open on the left, how late or how old on the
  // right (Brandon, 9 Dec 2026: the run-together links could not be read).
  const rows = (rs: Array<{ text: string; href?: string; meta?: string; red?: boolean; tag?: string }>) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${rs.map((r) => `
      <tr>
        <td valign="top" style="padding:7px 8px 7px 0;border-bottom:1px solid #F1EDE3;font-size:13.5px;line-height:1.4;color:#3A342A;">${r.tag ? `<b style="color:#AE3527;">${escapeHtml(r.tag)}.</b> ` : ''}${r.href
          ? `<a href="${attr(r.href)}" style="color:#3A342A;text-decoration:underline;text-decoration-color:#D9CFC0;">${escapeHtml(r.text)}</a>`
          : escapeHtml(r.text)}</td>
        ${r.meta ? `<td valign="top" align="right" style="padding:7px 0;border-bottom:1px solid #F1EDE3;white-space:nowrap;font-size:12px;font-weight:${r.red ? '700' : '400'};color:${r.red ? '#AE3527' : '#8F887A'};">${escapeHtml(r.meta)}</td>` : ''}
      </tr>`).join('')}
    </table>`

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F1EDE3;color:#1C1B19;font-family:Arial,Helvetica,sans-serif;padding:20px 10px;">
  <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E2DCCC;border-radius:16px;overflow:hidden;">
   <div style="padding:20px 18px 22px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-bottom:1px solid #EDE8DB;width:100%;">
      <tr>
        <td width="52" style="padding:0 12px 14px 0;"><img src="https://admin.cleocamp.com/mouse/studio-mouse-email.jpg" width="40" height="53" alt="Studio Mouse" style="display:block;border-radius:8px;border:0;"></td>
        <td style="padding:0 0 14px;"><div style="font-weight:700;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#3A342A;">The Daily Cheese</div>
          <div style="font-size:13px;color:#8F887A;">${escapeHtml(e.dateLabel)}</div></td>
      </tr>
    </table>
    <div style="font-size:20px;line-height:1.3;font-weight:700;margin:16px 0 4px;">${escapeHtml(head)}</div>
    <div style="font-size:13.5px;color:#726B5E;margin:0 0 4px;">&ldquo;${escapeHtml(e.quote.text)}&rdquo; ${escapeHtml(e.quote.who)}</div>
    ${top.length ? `${section('Do these first', true)}${topHtml}` : ''}
    ${e.customers.length ? `${section('Customers')}${e.customers.map((c) => `
      <div style="background:#F4F1EA;border:1px solid #E2DCCC;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.45;color:#3A342A;margin-top:6px;">${escapeHtml(c)}</div>`).join('')}` : ''}
    ${later.length ? fold(`Later: ${laterCount} more`, later.map((g) =>
      sub(`${g.label} (${g.items.length})`) + rows(g.items.map((i) => ({ text: brief(i), href: i.href, meta: when(i), red: /late$/.test(when(i)) })))).join(''), true) : ''}
    ${e.stale.length ? `<div style="border-top:1px solid #EDE8DB;margin-top:16px;padding-top:12px;">
      <div style="font-size:14px;font-weight:700;color:#3A342A;margin:0 0 4px;">${escapeHtml(staleHead)}</div>
      ${picked.shown.length ? rows(picked.shown.map((s) => ({ text: cap(s.text), href: s.href, meta: `${s.age} old`, tag: s.why }))) : ''}
      <p style="font-size:13px;line-height:1.5;color:#5d554a;margin:8px 0 0;">${escapeHtml(staleRest.replace(/:$/, '.'))}</p>
      <a href="${APP}/#still-needed" style="display:inline-block;margin-top:8px;padding:8px 14px;border-radius:8px;background:#3A342A;color:#fff;font-size:13px;font-weight:700;text-decoration:none;">Go through ${n === 1 ? 'it' : `all ${n}`} on Home</a>
    </div>` : ''}
    ${e.tidy.length ? `<div style="border-top:1px solid #EDE8DB;margin-top:16px;padding-top:12px;">
      <div style="font-size:14px;font-weight:700;color:#3A342A;margin:0 0 4px;">Tidy-up when you have a minute</div>
      ${rows(e.tidy.map((t) => ({ text: cap(t.text), href: t.href })))}
    </div>` : ''}
    ${e.news.length ? `<div style="border-top:1px solid #EDE8DB;margin-top:16px;padding-top:12px;">
      <div style="font-size:14px;font-weight:700;color:#3A342A;margin:0 0 4px;">New in the app (${e.news.length})</div>
      ${rows(e.news.map((n) => ({ text: n.text, href: n.href })))}
      <a href="${APP}/whats-new" style="display:inline-block;margin-top:10px;font-size:13px;font-weight:700;color:#3A342A;text-decoration:underline;text-decoration-color:#D9CFC0;">What each one does &rarr;</a>
    </div>` : ''}
    <div style="margin-top:18px;padding-top:12px;border-top:1px solid #EDE8DB;font-size:13px;color:#8F887A;">Studio Mouse</div>
   </div>
  </div>
</body></html>`

  return { subject, text, html }
}

export async function composeDailyCheese(): Promise<{ subject: string; text: string; html: string }> {
  const today = laMidnight(0)
  // Earlier editions, to announce each change once and to say what is new since the last.
  const earlier = await db.sentEmail.findMany({
    where: { sentBy: 'daily-cheese cron', createdAt: { lt: today } },
    orderBy: { createdAt: 'desc' }, take: 30, select: { body: true, createdAt: true },
  })
  const { WHATS_NEW, unannounced } = await import('@/lib/whats-new')
  const sinceLast = earlier[0]?.createdAt ?? new Date(Date.now() - 3 * DAY)
  const arrived = await import('@/lib/shopify-catchup').then((m) => m.arrivedFromShopify(sinceLast)).catch(() => [] as string[])
  const news = newLines(unannounced(WHATS_NEW, earlier.map((e) => e.body)), arrived)
  const [items, tidy, stale] = await Promise.all([buildDailyCheeseItems(), tidyUp(), stillNeeded(today)])
  // Who ordered since the last Cheese and is notable (Brandon, 30 Sept 2026).
  // A failure leaves the section out rather than the whole email.
  const customers = await import('@/lib/customers').then((m) => m.customerNews()).catch(() => [] as string[])
  // quoteOfTheDay reads the real clock itself: `today` is already shifted to
  // UTC-midnight-of-the-LA-day and would land on yesterday's quote.
  const quote = quoteOfTheDay()
  const dateLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
  }).format(today).replace(' ', ', ')
  return render({ dateLabel, quote, arranged: arrange(items, today), customers, stale, tidy, news, today })
}
