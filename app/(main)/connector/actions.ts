'use server'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { revokeClient } from '@/lib/mcp/oauth'
import { newKey } from '@/lib/core/auth'
import { currentPersonId } from '@/lib/session'

/** Disconnect: every token the app holds stops working at once. Claude has to be connected again to read anything. */
export async function disconnect(formData: FormData) {
  const id = String(formData.get('clientId') ?? '')
  if (id) await revokeClient(db, id)
  revalidatePath('/connector')
}

/** Muse may read through the connector with its own key while this switch is on (lib/mcp/server.ts). */
export async function setMuse(formData: FormData) {
  const on = formData.get('on') === '1'
  if (on) await db.mcpClient.upsert({ where: { id: 'muse' }, create: { id: 'muse', name: 'Muse', redirectUris: [], tokenEndpointAuthMethod: 'muse-key' }, update: {} })
  else await db.mcpClient.deleteMany({ where: { id: 'muse' } })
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
