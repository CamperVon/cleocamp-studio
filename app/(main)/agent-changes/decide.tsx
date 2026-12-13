'use client'
import { useActionState } from 'react'
import { approve, reject, undo, type Decided } from './actions'

const btn = 'rounded-lg border border-line px-3 py-1.5 text-xs disabled:opacity-50'

function Said({ s }: { s: Decided | null }) {
  if (!s) return null
  return <p className={`text-xs ${s.error ? 'text-warn' : 'text-muted'}`}>{s.error ?? s.ok}</p>
}

/** Approve or reject a waiting change. */
export function Decide({ id }: { id: string }) {
  const [a, approveAction, approving] = useActionState(approve, null)
  const [r, rejectAction, rejecting] = useActionState(reject, null)
  return (
    <div className="space-y-2">
      <form className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={id} />
        <input name="note" placeholder="Note (optional)" className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs" />
        <button formAction={approveAction} disabled={approving || rejecting} className={`${btn} bg-accent text-white`}>Approve</button>
        <button formAction={rejectAction} disabled={approving || rejecting} className={btn}>Reject</button>
      </form>
      <Said s={a ?? r} />
    </div>
  )
}

/** Undo an applied change, where it has an undo. */
export function Undo({ id }: { id: string }) {
  const [u, action, pending] = useActionState(undo, null)
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="id" value={id} />
      <button disabled={pending} className={btn}>Undo</button>
      <Said s={u} />
    </form>
  )
}
