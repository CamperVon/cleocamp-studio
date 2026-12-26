import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import type { Db } from '@/lib/core/read'
import { newKey } from '@/lib/core/auth'

/**
 * A one-time link that hands a client key to someone who is not at the
 * Connector page (Brandon, 26 Dec 2026, for Cleo's Muse while he is away).
 *
 * The key is made and tested before the link is sent, so it has to exist
 * somewhere until it is claimed. It is kept encrypted under the link's own
 * random code, and only a hash of that code is stored: the database alone
 * cannot give the key back, and neither can a log, because the code sits
 * after the # in the link, which browsers never send. Claiming wipes the
 * encrypted copy. A link nobody claims in time takes its key with it
 * (callerForKey refuses it).
 */

export const CLAIM_DAYS = 7

const lookup = (code: string) => createHash('sha256').update(`claim:${code}`).digest('hex')
const sealingKey = (code: string) => Buffer.from(hkdfSync('sha256', code, '', 'studio-mouse key claim', 32))

function seal(key: string, code: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', sealingKey(code), iv)
  const body = Buffer.concat([c.update(key, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url')
}

function unseal(sealed: string, code: string): string {
  const b = Buffer.from(sealed, 'base64url')
  const d = createDecipheriv('aes-256-gcm', sealingKey(code), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}

/**
 * Make a key for a client and the code that claims it. Any earlier link for
 * the client that nobody claimed stops working, key and all. `key` is for the
 * caller to test with, never to show.
 */
export async function createClaim(db: Db, clientId: string, issuedById: string, now = new Date()) {
  const { key, hash, prefix } = newKey()
  const code = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + CLAIM_DAYS * 864e5)
  const [, row] = await db.$transaction([
    db.apiKey.updateMany({ where: { clientId, claimHash: { not: null }, claimedAt: null, revokedAt: null }, data: { revokedAt: now, claimSealed: null } }),
    db.apiKey.create({ data: { clientId, keyHash: hash, prefix, createdById: issuedById, claimHash: lookup(code), claimSealed: seal(key, code), claimExpiresAt: expiresAt }, select: { id: true } }),
  ])
  return { keyId: row.id, key, code, expiresAt }
}

export type ClaimState = 'ready' | 'claimed' | 'gone'

const find = (db: Db, code: string) => db.apiKey.findUnique({
  where: { claimHash: lookup(code) },
  select: { id: true, claimSealed: true, claimExpiresAt: true, claimedAt: true, revokedAt: true, createdById: true, client: { select: { name: true, active: true } } },
})
type Found = NonNullable<Awaited<ReturnType<typeof find>>>
const stateOf = (r: Found | null, now: Date): ClaimState =>
  !r || r.revokedAt || !r.client.active ? 'gone' : r.claimedAt ? 'claimed' : !r.claimSealed || !r.claimExpiresAt || r.claimExpiresAt <= now ? 'gone' : 'ready'

/** What a link is good for. Changes nothing. */
export async function claimState(db: Db, code: string, now = new Date()): Promise<{ state: ClaimState; expiresAt: Date | null }> {
  const r = await find(db, code)
  const state = stateOf(r, now)
  return { state, expiresAt: state === 'ready' ? r!.claimExpiresAt : null }
}

/** Hand the key over, once. Of two taps at the same moment, one gets it. */
export async function claimKey(db: Db, code: string, claimedById: string | null, now = new Date()): Promise<{ key: string; clientName: string; issuedById: string | null } | { state: Exclude<ClaimState, 'ready'> }> {
  const r = await find(db, code)
  const state = stateOf(r, now)
  if (state !== 'ready') return { state }
  const key = unseal(r!.claimSealed!, code)
  const won = await db.apiKey.updateMany({ where: { id: r!.id, claimedAt: null, revokedAt: null }, data: { claimedAt: now, claimedById, claimSealed: null } })
  return won.count ? { key, clientName: r!.client.name, issuedById: r!.createdById } : { state: 'claimed' }
}
