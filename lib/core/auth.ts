import { createHash, randomBytes } from 'node:crypto'
import type { Db, Reader } from '@/lib/core/read'

/**
 * Keys for outside clients (13 Dec 2026). A key is `smk_` and 43 random
 * characters; only its SHA-256 hash is stored. It is shown once, to the
 * person who issues it on the Connector page, and never stored, logged or
 * sent anywhere else. Each client (an ApiClient row) has its own keys,
 * scopes and rate limit, so revoking one touches nothing else: the app's
 * pages and Mouse never use a key at all.
 */

export const KEY_PREFIX = 'smk_'
export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')

/** A fresh key, its hash and the prefix people see. The key itself goes to the screen once and nowhere else. */
export function newKey(): { key: string; hash: string; prefix: string } {
  const key = KEY_PREFIX + randomBytes(32).toString('base64url')
  return { key, hash: hashKey(key), prefix: key.slice(0, 12) }
}

/** The bearer token in a request, if it is shaped like one of our keys. */
export function bearerKey(authorization: string | null): string | null {
  // The key alone, or "Bearer" typed twice, is what someone gets who is asked
  // for "the header" and for "the key" in the same box; it is the same key.
  const m = /^(?:Bearer\s+)*(\S+)$/i.exec((authorization ?? '').trim())
  return m && m[1].startsWith(KEY_PREFIX) && m[1].length >= 40 ? m[1] : null
}

export type KeyCaller = Reader & { keyId: string; rateLimitPerMinute: number; clientName: string; worksFor: string | null }

/**
 * The client behind a key, or null: unknown key, revoked key, or a client
 * switched off. Marks when the key was last used (at most once a minute).
 */
export async function callerForKey(db: Db, key: string): Promise<KeyCaller | null> {
  const row = await db.apiKey.findUnique({
    where: { keyHash: hashKey(key) },
    select: { id: true, revokedAt: true, lastUsedAt: true, claimHash: true, claimedAt: true, claimExpiresAt: true, client: { select: { id: true, name: true, personId: true, active: true, scopes: true, rateLimitPerMinute: true } } },
  })
  if (!row || row.revokedAt || !row.client.active) return null
  // Made for a claim link nobody opened in time (lib/core/claim.ts): it was never handed over.
  if (row.claimHash && !row.claimedAt && (row.claimExpiresAt?.getTime() ?? 0) <= Date.now()) return null
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {})
  }
  const owner = row.client.personId ? await db.person.findUnique({ where: { id: row.client.personId }, select: { name: true } }) : null
  return { clientName: row.client.name, worksFor: owner?.name ?? null, clientId: row.client.id, personId: null, scopes: row.client.scopes, keyId: row.id, rateLimitPerMinute: row.client.rateLimitPerMinute }
}

/** Is this client over its limit? Counted from the call log over the last minute. */
export async function overLimit(db: Db, clientId: string, perMinute: number, now = new Date()): Promise<boolean> {
  const n = await db.mcpCall.count({ where: { clientId, createdAt: { gte: new Date(now.getTime() - 60_000) } } })
  return n >= perMinute
}

/** Log one call: what, when, how long, ok or not. Never the answer; arguments only as lib/core/chats.ts auditDetail gives them, for chat reads. */
export async function logCall(db: Db, c: { tool: string; ok: boolean; errorKind?: string | null; started: number; clientId: string; personId?: string | null; surface: 'mcp' | 'v1'; detail?: unknown }) {
  await db.mcpCall.create({
    data: { tool: c.tool, ok: c.ok, errorKind: c.errorKind ?? null, durationMs: Date.now() - c.started, clientId: c.clientId, personId: c.personId ?? null, surface: c.surface, ...(c.detail ? { detail: c.detail as never } : {}) },
  }).catch((e) => console.error('[api] could not log the call', e))
}
