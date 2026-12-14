/**
 * What a PO email did to the order, in words Mouse repeats. Pure.
 *
 * 14 Dec 2026: Jane asked for a copy of PO 2430, sent to Antonio's on 9 Dec.
 * The send kept the order's date, as it always has (orderedAt ?? today), but
 * its reply said "Marked SENT, ordered today", so Mouse told Jane the copy
 * had moved the order date to the 14th and logged it as a bug. The reply now
 * says what actually happened: a draft is marked sent today; an order
 * already sent keeps its status and date.
 */
export function poSentState(statusBefore: string, orderedAtBefore: Date | null, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' })
  if (statusBefore === 'DRAFT') return orderedAtBefore ? `Marked SENT; its order date stays ${day(orderedAtBefore)}.` : `Marked SENT, ordered ${day(now)}.`
  const when = orderedAtBefore ? `, ordered ${day(orderedAtBefore)}` : ''
  return `It was already ${statusBefore.toLowerCase().replace(/_/g, ' ')}${when}: this copy changed nothing on the order, its date included.`
}
