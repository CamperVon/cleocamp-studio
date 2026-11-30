/**
 * A date given for a purchase order field (expectedAt, depositPaidAt, ...),
 * read as noon in Los Angeles. "" clears it: on 30 Nov 2026 Brandon wanted
 * PO 2423's arrival TBD, Mouse passed expectedAt "", and the update threw on
 * an Invalid Date, so the draft kept a 26 Jan date nobody had set. Anything
 * that is not a date is refused in words rather than reaching the database.
 * Pure.
 */
export function poDate(v: unknown): { ok: true; value: Date | null } | { ok: false; error: string } {
  const s = String(v ?? '').trim()
  if (!s) return { ok: true, value: null }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00-07:00` : s
  const d = new Date(day)
  if (Number.isNaN(d.getTime())) return { ok: false, error: `"${s}" is not a date. Give it as YYYY-MM-DD, or "" to clear it.` }
  return { ok: true, value: d }
}
