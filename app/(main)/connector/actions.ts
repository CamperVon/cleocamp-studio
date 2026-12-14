'use server'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { revokeClient } from '@/lib/mcp/oauth'
import { newKey } from '@/lib/core/auth'
import { SCOPES } from '@/lib/core/entities'
import { currentPersonId } from '@/lib/session'

/** Disconnect: every token the app holds stops working at once. Claude has to be connected again to read anything. */
export async function disconnect(formData: FormData) {
  const id = String(formData.get('clientId') ?? '')
  if (id) await revokeClient(db, id)
  revalidatePath('/connector')
}

/**
 * Issue a key for an outside client (lib/core/auth.ts). The key goes back to
 * the screen of the person who pressed the button, once; only its hash is
 * kept. Needs a personal sign-in, so the record says who issued it.
 */
export async function issueKey(_prev: IssueResult | null, formData: FormData): Promise<IssueResult> {
  const clientId = String(formData.get('clientId') ?? '')
  const personId = await currentPersonId()
  if (!personId) return { error: 'Open Studio Mouse from your own sign-in link (not the shared password) to issue a key, so it says who issued it.' }
  const client = await db.apiClient.findUnique({ where: { id: clientId }, select: { id: true, name: true, active: true } })
  if (!client) return { error: 'No such client.' }
  const { key, hash, prefix } = newKey()
  await db.apiKey.create({ data: { clientId: client.id, keyHash: hash, prefix, createdById: personId } })
  revalidatePath('/connector')
  return { key, clientName: client.name }
}

export type IssueResult = { key?: string; clientName?: string; error?: string }

/** Revoke one key at once. The client's other keys, and everyone else, keep working. */
export async function revokeKey(formData: FormData) {
  const id = String(formData.get('keyId') ?? '')
  if (id) await db.apiKey.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } })
  revalidatePath('/connector')
}

/** Switch a client off (every key stops) or back on. */
export async function setClientActive(formData: FormData) {
  const id = String(formData.get('clientId') ?? '')
  const on = formData.get('on') === '1'
  if (id) await db.apiClient.updateMany({ where: { id }, data: { active: on } })
  revalidatePath('/connector')
}

/**
 * Switch one thing a client may read on or off (14 Dec 2026: chat history has
 * to be revocable on its own). Its keys keep working for everything else.
 * Needs a personal sign-in, like issuing a key; the change log records who.
 */
export async function setClientScope(formData: FormData) {
  const id = String(formData.get('clientId') ?? '')
  const scope = String(formData.get('scope') ?? '')
  const on = formData.get('on') === '1'
  if (!(await currentPersonId())) return
  if (!id || !(SCOPES as readonly string[]).includes(scope)) return
  const client = await db.apiClient.findUnique({ where: { id }, select: { scopes: true } })
  if (!client) return
  const scopes = on ? [...new Set([...client.scopes, scope])] : client.scopes.filter((s) => s !== scope)
  await db.apiClient.update({ where: { id }, data: { scopes } })
  revalidatePath('/connector')
}
