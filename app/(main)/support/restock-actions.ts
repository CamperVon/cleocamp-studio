'use server'
import { revalidatePath } from 'next/cache'
import { currentPersonId } from '@/lib/session'
import { notifyWaiting, removeWaiting } from '@/lib/restock'

type Result = { ok: true; message?: string } | { ok: false; error: string }

/** "Email them": the back-in-stock email to everyone waiting on one size. A person's tap, never automatic. */
export async function emailWaiting(shopifyVariantId: string): Promise<Result> {
  const r = await notifyWaiting(shopifyVariantId, await currentPersonId())
  revalidatePath('/support')
  if (!r.ok) return r
  const msg = `Emailed ${r.sent} ${r.sent === 1 ? 'person' : 'people'}.${r.failed ? ` ${r.failed} didn't go through and are still on the list.` : ''}`
  return r.failed && !r.sent ? { ok: false, error: msg } : { ok: true, message: msg }
}

export async function dropWaiting(id: string): Promise<Result> {
  await removeWaiting(id)
  revalidatePath('/support')
  return { ok: true }
}
