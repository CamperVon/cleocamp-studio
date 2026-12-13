/**
 * Emails that go out later (13 Dec 2026). Cleo asked Mouse on Sat 12 Dec to
 * email Jane on Monday morning about the Greta Lee pull, and Mouse could only
 * offer to send it right away: send_email had no way to wait.
 *
 * Resend holds the email and sends it at the time given (up to 30 days
 * ahead), so nothing here depends on the once-a-day Hobby cron. The time is
 * always read as Los Angeles wall-clock time (CLAUDE.md §5), never UTC.
 *
 * There is deliberately no new column: the production database cannot be
 * migrated from where this was built, so the scheduled time rides on the
 * SentEmail row's `sentBy` text as " · scheduled for <ISO>", and a
 * cancellation as " · canceled". Pure: no imports.
 */

const TZ = 'America/Los_Angeles'
/** Resend's own limit is 30 days; a little under, so the edge never fails at the provider. */
export const MAX_AHEAD_MS = 29.5 * 864e5
/** Sooner than this and it may as well go now; it also stops a past time slipping through. */
export const MIN_AHEAD_MS = 2 * 60e3

function laParts(d: Date) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(d)
  const get = (t: string) => Number(p.find((x) => x.type === t)!.value)
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute') }
}

/** The UTC instant of a Los Angeles wall-clock time. Null for a time the clocks skip. */
export function laWallToUtc(y: number, mo: number, d: number, h: number, mi: number): Date | null {
  const want = Date.UTC(y, mo - 1, d, h, mi)
  let guess = want + 8 * 3600e3 // PST; corrected below for PDT
  for (let n = 0; n < 3; n++) {
    const p = laParts(new Date(guess))
    const seen = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi)
    if (seen === want) return new Date(guess)
    guess += want - seen
  }
  return null
}

/**
 * Reads "2026-12-14 08:00" (or with a T, or "8:00 AM") as Los Angeles time.
 * Only a full date and time is accepted: "Monday morning" is for Mouse to
 * turn into a time and say back, not for code to guess.
 */
export function parseSendAt(input: string, now: Date = new Date()): { at: Date } | { problem: string } {
  const s = input.trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i)
  if (!m) {
    return { problem: `"${s}" is not a date and time I can read. Give it as YYYY-MM-DD HH:MM in Los Angeles time, e.g. 2026-12-14 08:00.` }
  }
  let h = Number(m[4])
  const ap = m[6]?.toLowerCase()
  if (ap) {
    if (h < 1 || h > 12) return { problem: `"${s}" has an hour that doesn't fit am/pm.` }
    h = (h % 12) + (ap === 'pm' ? 12 : 0)
  }
  const [y, mo, d, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[5])]
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return { problem: `"${s}" is not a real date and time.` }
  const at = laWallToUtc(y, mo, d, h, mi)
  if (!at || laParts(at).d !== d) return { problem: `"${s}" is not a real Los Angeles time (the clocks skip it, or the day doesn't exist).` }
  const ahead = at.getTime() - now.getTime()
  if (ahead < MIN_AHEAD_MS) return { problem: `${describeSendAt(at)} is not in the future. Send it now instead, or pick a later time.` }
  if (ahead > MAX_AHEAD_MS) return { problem: `${describeSendAt(at)} is more than 29 days away; an email can only be held that long. Make a to-do to send it nearer the time.` }
  return { at }
}

/** "Mon 14 Dec, 8:00 AM Pacific" */
export function describeSendAt(at: Date): string {
  const day = at.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
  const time = at.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
  return `${day.replace(/,/g, '')}, ${time} Pacific`
}

export const scheduledTag = (at: Date) => ` · scheduled for ${at.toISOString()}`
export const CANCELED_TAG = ' · canceled'

/** What a SentEmail row's sentBy says about a scheduled send. */
export function scheduleState(sentBy: string | null | undefined, now: Date = new Date()):
  | { scheduled: false }
  | { scheduled: true; at: Date; status: 'waiting' | 'sent' | 'canceled' } {
  const m = (sentBy ?? '').match(/ · scheduled for (\S+)/)
  if (!m) return { scheduled: false }
  const at = new Date(m[1])
  if (Number.isNaN(at.getTime())) return { scheduled: false }
  const status = (sentBy ?? '').includes(CANCELED_TAG) ? 'canceled' : at.getTime() > now.getTime() ? 'waiting' : 'sent'
  return { scheduled: true, at, status }
}
