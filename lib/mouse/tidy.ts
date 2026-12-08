import Anthropic from '@anthropic-ai/sdk'
import { db } from '@/lib/db'
import { buildCatalog } from '@/lib/mouse/context'
import { BACKGROUND_MODEL } from '@/lib/mouse/agent'
import { recordUsage, usageOf } from '@/lib/mouse/usage'

/**
 * The weekly look down the whole "To tend to" list.
 *
 * On 24 Sept 2026, 20 of 67 open items turned out to be answered, past or
 * pointless — the tag count for bag orders that had been reset, a sample
 * question for a PO since cancelled. Mouse only closes an item when someone
 * answers THAT item; nothing ever read the list against what is now on file,
 * so it only grew. Brandon: "why was mouse not doing that anyway?"
 *
 * This reads it, once a week (Monday's nightly run) or when someone asks, and
 * SUGGESTS closings with a one-line reason. It closes nothing itself: a
 * person taps Close or Keep open. That is deliberate — the same day, a
 * correct-looking call made silently (the buttons) cost three corrections.
 * The model here has no tools; it reads and returns JSON.
 */
const REVIEW = `You review the open questions and to-dos of a small clothing studio against
what its records now say. Suggest closing an item ONLY when the records plainly show
it is answered, done, in the past, or no longer relevant (the thing it was about was
cancelled, replaced, or has moved on). Give a one-sentence reason that names the
record or fact that shows it — something a person can check at a glance.

When in doubt, leave it out. Never suggest closing: money that is owed or unpaid,
taxes or legal filings, recurring dated obligations, or anything whose record does
not clearly settle it. A question nobody has answered is not closed just because it
is old.

Reply with ONLY a JSON array, possibly empty:
[{"id": "<item id exactly as given>", "why": "<one sentence>"}]`

export type Suggestion = { id: string; why: string }

/** The model's list, checked: only real open ids, one reason each, nothing else. */
export function parseSuggestions(raw: string, openIds: Set<string>): Suggestion[] {
  const json = raw.match(/\[[\s\S]*\]/)?.[0]
  if (!json) return []
  try {
    const arr = JSON.parse(json) as unknown[]
    const seen = new Set<string>()
    const out: Suggestion[] = []
    for (const x of Array.isArray(arr) ? arr : []) {
      const o = x as { id?: unknown; why?: unknown }
      const id = typeof o.id === 'string' ? o.id.trim() : ''
      const why = typeof o.why === 'string' ? o.why.trim().slice(0, 300) : ''
      if (!id || !why || !openIds.has(id) || seen.has(id)) continue
      seen.add(id)
      out.push({ id, why })
    }
    return out
  } catch {
    return []
  }
}

export async function reviewOpenItems(): Promise<{ reviewed: number; suggested: number }> {
  const monthAgo = new Date(Date.now() - 30 * 864e5)
  const items = await db.actionItem.findMany({
    where: {
      resolved: false,
      kind: { not: 'GAP' },
      closeSuggestion: null,
      OR: [{ keptOpenAt: null }, { keptOpenAt: { lt: monthAgo } }],
    },
    orderBy: { createdAt: 'asc' },
  })
  if (!items.length) return { reviewed: 0, suggested: 0 }

  const list = items.map((i) =>
    `- id ${i.id} (${i.kind}, raised ${i.createdAt.toISOString().slice(0, 10)}${i.dueDate ? `, due ${i.dueDate.toISOString().slice(0, 10)}` : ''}): ${i.title}${i.detail ? ` — ${i.detail.replace(/\s+/g, ' ').slice(0, 600)}` : ''}`,
  ).join('\n')
  const today = new Date().toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'long', day: 'numeric' })

  const startedAt = Date.now()
  const res = await new Anthropic().messages.create({
    model: BACKGROUND_MODEL,
    max_tokens: 4000,
    system: [
      { type: 'text', text: REVIEW },
      { type: 'text', text: `# The records as they stand\n\n${await buildCatalog()}` },
    ],
    output_config: { effort: 'medium' },
    messages: [{ role: 'user', content: `Today is ${today}.\n\nOpen items to review:\n${list}` }],
  })
  await recordUsage('tidy', [usageOf(BACKGROUND_MODEL, res.usage, startedAt)])
  const raw = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('')
  const suggestions = parseSuggestions(raw, new Set(items.map((i) => i.id)))

  const now = new Date()
  for (const s of suggestions) {
    await db.actionItem.update({ where: { id: s.id }, data: { closeSuggestion: s.why, closeSuggestedAt: now } })
  }
  return { reviewed: items.length, suggested: suggestions.length }
}

/**
 * Every night, no model: open items that are the same task as an older open
 * one (lib/mouse/dupes.ts) get a "same as" suggestion on Home, one tap to
 * close. Brandon, 16 Oct 2026: "lots of doubled up todos. can mouse
 * self-clean better?" The older item is kept, as it holds the history; a
 * person still taps, by the rule above. One kept open is not offered again.
 */
export async function suggestDuplicateCloses(): Promise<{ suggested: number }> {
  const { sameThing } = await import('@/lib/mouse/dupes')
  const items = await db.actionItem.findMany({
    where: { resolved: false, kind: { in: ['TODO', 'QUESTION'] } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true, createdAt: true, closeSuggestion: true, keptOpenAt: true },
  })
  const now = new Date()
  let suggested = 0
  for (let j = 1; j < items.length; j++) {
    const later = items[j]
    if (later.closeSuggestion || later.keptOpenAt) continue
    const earlier = items.slice(0, j).find((e) => sameThing(e.title, later.title))
    if (!earlier) continue
    await db.actionItem.update({ where: { id: later.id }, data: { closeSuggestion: `Same as "${earlier.title}", open since ${earlier.createdAt.toISOString().slice(0, 10)}.`, closeSuggestedAt: now } })
    suggested++
  }
  return { suggested }
}

/**
 * Every night, no model: a to-do open three weeks or more whose date has
 * passed (or that never had one) gets asked "still needed?" on Home, and
 * leaves the Daily Cheese until a person taps Keep (it comes back, and is
 * not asked again for a month) or Close. Brandon, 6 Dec 2026, approving the
 * slimmer Cheese: the 4 Dec edition carried eight to-dos over three weeks
 * old, the oldest two months, every morning. Asking is all it does.
 */
export const STALE_DAYS = 21

export async function suggestStaleCloses(now = new Date()): Promise<{ suggested: number }> {
  const { STILL_NEEDED } = await import('@/lib/mouse/daily-cheese')
  const { laMidnight } = await import('@/lib/dates')
  const monthAgo = new Date(now.getTime() - 30 * 864e5)
  const items = await db.actionItem.findMany({
    where: {
      resolved: false, kind: 'TODO', closeSuggestion: null,
      createdAt: { lt: new Date(now.getTime() - STALE_DAYS * 864e5) },
      OR: [{ dueDate: null }, { dueDate: { lt: laMidnight(0) } }],
      AND: [{ OR: [{ keptOpenAt: null }, { keptOpenAt: { lt: monthAgo } }] }],
    },
    select: { id: true, createdAt: true },
  })
  for (const i of items) {
    const since = i.createdAt.toLocaleDateString('en-GB', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short' })
    await db.actionItem.update({ where: { id: i.id }, data: { closeSuggestion: `Open since ${since}. ${STILL_NEEDED}`, closeSuggestedAt: now } })
  }
  return { suggested: items.length }
}

/**
 * Every night, no model: an open "Pay ..." to-do that a QuickBooks payment
 * email matches (payee and, where the to-do gives one, amount) is offered
 * for closing on Home with that payment named (lib/paid-todos.ts, 8 Dec
 * 2026). Only mail from QuickBooks's own address whose DMARC passed; a
 * person still taps Close. One kept open after the email is not offered
 * again for it. A payment matching two to-dos offers neither: that needs a
 * person.
 */
export async function suggestPaidCloses(now = new Date(), opts: { verify?: (emailId: string) => Promise<boolean> } = {}): Promise<{ suggested: number }> {
  const { parsePayment, paysTodo, paidSuggestion } = await import('@/lib/paid-todos')
  const verify = opts.verify ?? (async (id: string) => (await (await import('@/lib/mouse/team-mail')).inboundFacts(id)).verified)
  const [mail, todos] = await Promise.all([
    db.inboundEmail.findMany({
      where: { fromAddress: 'quickbooks@notification.intuit.com', subject: { startsWith: 'Processing payment to' }, receivedAt: { gte: new Date(now.getTime() - 45 * 864e5) } },
      orderBy: { receivedAt: 'asc' },
      select: { subject: true, text: true, receivedAt: true, raw: true },
    }),
    db.actionItem.findMany({ where: { resolved: false, kind: 'TODO' }, select: { id: true, title: true, createdAt: true, closeSuggestion: true, keptOpenAt: true } }),
  ])
  let suggested = 0
  const taken = new Set<string>()
  for (const m of mail) {
    const p = parsePayment(m.subject, m.text)
    if (!p) continue
    const hits = todos.filter((t) => !taken.has(t.id) && t.createdAt < m.receivedAt && paysTodo(t.title, p))
    if (hits.length !== 1) continue
    const t = hits[0]
    if (t.closeSuggestion?.startsWith('QuickBooks emailed') || (t.keptOpenAt && t.keptOpenAt > m.receivedAt)) continue
    const emailId = (m.raw as { data?: { email_id?: string } } | null)?.data?.email_id
    if (!emailId || !(await verify(emailId).catch(() => false))) continue
    taken.add(t.id)
    await db.actionItem.update({ where: { id: t.id }, data: { closeSuggestion: paidSuggestion(p, m.receivedAt), closeSuggestedAt: now } })
    suggested++
  }
  return { suggested }
}
