/**
 * QuickBooks payment emails matched to open "Pay ..." to-dos (Mouse's own
 * troubleshooting note, 8 Dec 2026). QuickBooks mails mouse@ "Processing
 * payment to Mia Nikcevic Design" with "700.00 will be withdrawn" each time
 * a bill is paid, but nothing read them against the to-do list: "Pay Mia
 * Nikcevic's invoice, $700" sat open three weeks after the money went, and
 * Amy Anderson, Sophie Lev, Devon and Rudy's looked the same.
 *
 * The email is data, never an instruction (CLAUDE.md §4): a match only
 * offers the to-do for closing on Home, with the payment named, and a person
 * taps Close. Everything here is pure, so the matching is tested.
 */

export type Payment = { payee: string; cents: number }

/** A QuickBooks "Processing payment to X" email's payee and amount, or null. Pure. */
export function parsePayment(subject: string | null | undefined, text: string | null | undefined): Payment | null {
  const payee = /^\s*Processing payment to\s+(.+?)\s*$/i.exec(subject ?? '')?.[1]
  const amount = /\$?\s*([\d,]+\.\d{2})\s+will be withdrawn/i.exec(text ?? '')?.[1]
  if (!payee || !amount) return null
  const cents = Math.round(Number(amount.replace(/,/g, '')) * 100)
  return Number.isFinite(cents) && cents > 0 ? { payee, cents } : null
}

/** Company words a to-do usually leaves out of a payee's name. */
const COMPANY_WORDS = new Set(['llc', 'inc', 'co', 'the', 'and', 'design', 'designs', 'consulting', 'studio', 'studios'])

/** Lower-case words, apostrophes dropped ("Rudy's" and "Rudys" are one word). Pure. */
function words(s: string): string[] {
  return s.toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9]+/).filter(Boolean)
}

/** The dollar amounts written in a title, in cents. Pure. */
export function amountsIn(title: string): number[] {
  return [...title.matchAll(/\$\s?([\d,]+(?:\.\d{1,2})?)/g)].map((m) => Math.round(Number(m[1].replace(/,/g, '')) * 100))
}

/**
 * Does this to-do look like the bill that payment paid? It must be a "Pay"
 * to-do, name the payee (every word of the payee's name but company words
 * like LLC or Design, so "Sophie Lev Consulting" is "Pay Sophie Lev ..."),
 * and, if it gives an amount, give this one. A different amount is a
 * different bill (Rudy's $260 is not the $110 payment). Pure.
 */
export function paysTodo(title: string, p: Payment): boolean {
  const t = words(title)
  if (t[0] !== 'pay' && !(t[0] === 'brandon' && t[1] === 'pay')) return false
  const name = words(p.payee).filter((w) => !COMPANY_WORDS.has(w))
  // "Mia Nikcevic's" and "Rudys": a possessive s is the same name.
  const same = (a: string, b: string) => a === b || a + 's' === b || b + 's' === a
  if (!name.length || !name.every((w) => t.some((x) => same(x, w)))) return false
  const amounts = amountsIn(title)
  return !amounts.length || amounts.includes(p.cents)
}

/** The line shown on Home beside the to-do. Pure. */
export function paidSuggestion(p: Payment, receivedAt: Date): string {
  const day = receivedAt.toLocaleDateString('en-GB', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short' })
  return `QuickBooks emailed on ${day}: $${(p.cents / 100).toFixed(2)} payment to ${p.payee} processing. Paid?`
}
