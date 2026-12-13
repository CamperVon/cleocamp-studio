'use server'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { approveWrite, rejectWrite, undoWrite, WriteError } from '@/lib/core/write'
import { currentPersonId } from '@/lib/session'

/**
 * A person deciding on an outside assistant's change (lib/core/write.ts).
 * Each needs a personal sign-in, so the record says who decided; approving
 * runs Mouse's own tool as that person.
 */

export type Decided = { ok?: string; error?: string }

const NEED_SIGN_IN = 'Open Studio Mouse from your own sign-in link (not the shared password), so the change says who decided.'

async function decide(fn: (personId: string) => Promise<string>): Promise<Decided> {
  const personId = await currentPersonId()
  if (!personId) return { error: NEED_SIGN_IN }
  try {
    const ok = await fn(personId)
    revalidatePath('/agent-changes')
    return { ok }
  } catch (e) {
    if (e instanceof WriteError) return { error: e.message }
    throw e
  }
}

export async function approve(_prev: Decided | null, form: FormData): Promise<Decided> {
  const id = String(form.get('id') ?? '')
  return decide(async (personId) => {
    const r = await approveWrite({ db }, id, personId, String(form.get('note') ?? ''))
    if (r.status === 'APPLIED') return 'Approved and done.'
    if (r.status === 'STALE') return 'Not applied: the record changed since the assistant read it. Nothing was changed.'
    const why = (r.result as { error?: string } | undefined)?.error
    return `Mouse refused it${why ? `: ${why}` : '.'}`
  })
}

export async function reject(_prev: Decided | null, form: FormData): Promise<Decided> {
  const id = String(form.get('id') ?? '')
  return decide(async (personId) => { await rejectWrite(db, id, personId, String(form.get('note') ?? '')); return 'Rejected. Nothing was changed.' })
}

export async function undo(_prev: Decided | null, form: FormData): Promise<Decided> {
  const id = String(form.get('id') ?? '')
  return decide((personId) => undoWrite({ db }, id, personId))
}
