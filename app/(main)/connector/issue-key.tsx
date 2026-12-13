'use client'
import { useActionState } from 'react'
import { issueKey, type IssueResult } from './actions'

/**
 * The button that issues a client key, and the one place the key is ever
 * shown: here, once, until the page is left. Copy it straight into the
 * client's own secret store.
 */
export function IssueKey({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState<IssueResult | null, FormData>(issueKey, null)
  return (
    <div>
      <form action={action}>
        <input type="hidden" name="clientId" value={clientId} />
        <button type="submit" disabled={pending} className="rounded-lg border border-line px-3 py-1.5 text-xs">{pending ? 'Issuing…' : 'Issue key'}</button>
      </form>
      {state?.error ? <p className="mt-2 text-xs text-warn">{state.error}</p> : null}
      {state?.key ? (
        <div className="mt-2 rounded-lg border border-line bg-sunk p-3 text-xs">
          <p className="font-medium">Copy this key into {state.clientName}&rsquo;s secret store now. It will not be shown again.</p>
          <input readOnly value={state.key} onFocus={(e) => e.currentTarget.select()} className="mt-2 w-full rounded border border-line bg-white px-2 py-1.5 font-mono text-[11px]" />
        </div>
      ) : null}
    </div>
  )
}
