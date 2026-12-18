import { db } from '@/lib/db'

/**
 * Inbox tidying before anything reads the mail. Nothing here records figures:
 * QuickBooks and the Finances page were removed (Brandon, 18 Dec 2026), and
 * the old balances-email intake that wrote FinancialSnapshot went with them.
 * What stays only marks stray machine reports read so the nightly pass never
 * reasons about them; everything else is left unread for that pass.
 */

/**
 * Machine senders that post a standing REPORT rather than correspondence. Two
 * of these for the same subject on the same day are a repeat of one fact, not
 * two facts, so only the newest is left for the nightly pass to reason about.
 *
 * Kept to an explicit list on purpose. A person who emails twice under one
 * subject is having a conversation, and dropping the earlier half of it would
 * lose real content.
 */
const MACHINE_REPORTERS = [/^quickbooks@(send\.)?cleocamp\.com$/i]

/**
 * "QuickBooks figures" emails are retired. The app stopped taking figures by
 * email on 23 Sept 2026 and dropped QuickBooks figures altogether on 18 Dec
 * 2026, but an old scheduled task nobody can find still emails Mouse
 * on Monday mornings. On 9 Nov 2026 its run had no QuickBooks connector and
 * its "pull FAILED" email made Mouse flag a missing night that was not
 * missing. These are kept and marked read, never reasoned about. Intuit's own
 * notices from the same address (payments scheduled, bank details) still go
 * through. Pure.
 */
export function isRetiredFiguresEmail(m: { fromAddress: string; subject: string | null }): boolean {
  return MACHINE_REPORTERS.some((re) => re.test(m.fromAddress)) && /^quickbooks figures\b/i.test(m.subject ?? '')
}

/** Mark the retired figures emails read before anything reads the mail. */
export async function retireFiguresEmails(): Promise<number> {
  const unread = await db.inboundEmail.findMany({ where: { processedAt: null, fromAddress: { contains: 'quickbooks@', mode: 'insensitive' } }, select: { id: true, fromAddress: true, subject: true } })
  const ids = unread.filter(isRetiredFiguresEmail).map((m) => m.id)
  if (ids.length) await db.inboundEmail.updateMany({ where: { id: { in: ids } }, data: { processedAt: new Date() } })
  return ids.length
}

/**
 * On 15 Sept 2026 two QuickBooks pulls arrived twelve hours apart, both titled
 * "QuickBooks figures — 15 September 2026". Both were correct; the books had
 * moved between them. But the nightly pass reads all unread mail at once, so it
 * met them as two rival claims about one day and opened Mouse's Corner asking
 * which to believe. Nobody needed to arbitrate: the later one simply supersedes
 * the earlier.
 *
 * KEYED ON SENDER AND DAY ALONE — subject is deliberately not part of the key.
 * It was, at first, and that missed the actual recurring case: a second,
 * unretired sender (still running pre-12-Sept instructions, never found —
 * see the standing todo to track it down in claude.ai) posts its own
 * "QuickBooks figures" email most mornings under a subject that does not
 * match the real nightly pull's — worse, once the nightly prompt started
 * putting a timestamp in ITS subject (to tell two same-day pulls apart for a
 * reader), the two subjects were guaranteed to never coincide again, so the
 * old subject-inclusive key stopped catching this pair entirely and Mouse's
 * Corner kept reopening the same "two pulls disagree" question most nights.
 * A pure machine reporter — this list is never a person — cannot be having a
 * back-and-forth conversation under varying subjects, so nothing is lost by
 * dropping subject from the key: two emails from the same reporter on the
 * same Pacific day are the same report family regardless of wording, and
 * only the newest is worth a human or nightlyPass reading.
 *
 * The rows are kept and marked read, not deleted — the earlier figures are
 * still a true record of what the books said at that hour.
 */
async function supersedeRepeatReports(): Promise<number> {
  const unread = await db.inboundEmail.findMany({
    where: { processedAt: null },
    orderBy: { receivedAt: 'desc' },
  })
  const laDay = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d)

  const seen = new Set<string>()
  const superseded: string[] = []
  for (const m of unread) {
    if (!MACHINE_REPORTERS.some((re) => re.test(m.fromAddress))) continue
    const key = `${m.fromAddress.toLowerCase()}|${laDay(m.receivedAt)}`
    if (seen.has(key)) superseded.push(m.id)
    else seen.add(key)
  }
  if (!superseded.length) return 0
  await db.inboundEmail.updateMany({
    where: { id: { in: superseded } },
    data: { processedAt: new Date() },
  })
  return superseded.length
}

export async function processInbox() {
  // Before anything reads the mail: drop the retired figures emails, then
  // collapse repeat reports to the newest.
  const retiredFigures = await retireFiguresEmails()
  const supersededReports = await supersedeRepeatReports()
  return { retiredFigures, supersededReports }
}
