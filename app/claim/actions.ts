'use server'
import { db } from '@/lib/db'
import { claimKey, claimState, type ClaimState } from '@/lib/core/claim'
import { sendEmail } from '@/lib/email'
import { currentPersonId } from '@/lib/session'

/** Is this link still good? Asked when the page opens; changes nothing. */
export async function checkClaim(code: string): Promise<{ state: ClaimState; until: string | null }> {
  const r = await claimState(db, String(code))
  return { state: r.state, until: r.expiresAt?.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric' }) ?? null }
}

/** The tap that hands the key over. Tells whoever issued it, by email, that it has gone. */
export async function takeKey(code: string): Promise<{ key: string } | { state: 'claimed' | 'gone' }> {
  const by = await currentPersonId()
  const r = await claimKey(db, String(code), by)
  if (!('key' in r)) return r
  try {
    const people = await db.person.findMany({ where: { id: { in: [r.issuedById, by].filter((x): x is string => !!x) } }, select: { id: true, name: true, email: true } })
    const issuer = people.find((p) => p.id === r.issuedById)
    const at = new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    const who = people.find((p) => p.id === by)?.name
    if (issuer?.email) {
      const sent = await sendEmail({
        to: [issuer.email],
        subject: `${r.clientName}: key claimed`,
        text: `The key for ${r.clientName} was claimed on ${at} (Los Angeles time)${who ? `, on a phone or computer signed in as ${who}` : ', on a device not signed in to Studio Mouse'}. The link no longer works.\n\nIf that wasn't expected, revoke the key on the Claude Connector page: https://admin.cleocamp.com/connector\n\n— Studio Mouse`,
      })
      if (!sent.sent) console.error('[claim] could not email the issuer', 'reason' in sent ? sent.reason : '')
    }
  } catch (e) {
    // The key is handed over whatever happens to the email: it cannot be shown again.
    console.error('[claim] could not tell the issuer', e)
  }
  return { key: r.key }
}
