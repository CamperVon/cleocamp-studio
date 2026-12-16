'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { dropWaiting, emailWaiting } from '@/app/(main)/support/restock-actions'

/** "Email them" for one size: confirms first, since it emails customers. */
export function EmailWaiting({ variantId, count, label }: { variantId: string; count: number; label: string }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const router = useRouter()
  return (
    <span className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg disabled:opacity-40"
        onClick={() => {
          if (!window.confirm(`Email ${count} ${count === 1 ? 'person' : 'people'} that ${label} is back in stock?`)) return
          start(async () => {
            const r = await emailWaiting(variantId)
            setMsg(r.ok ? { text: r.message ?? 'Sent.', bad: false } : { text: r.error, bad: true })
            router.refresh()
          })
        }}
      >
        {pending ? 'Sending…' : `Email ${count === 1 ? 'them' : `all ${count}`}`}
      </button>
      {msg ? <span className={`text-xs ${msg.bad ? 'font-medium text-urgent' : 'text-muted'}`}>{msg.text}</span> : null}
    </span>
  )
}

/** Take one email off the list. */
export function DropWaiting({ id }: { id: string }) {
  const [pending, start] = useTransition()
  const router = useRouter()
  return (
    <button type="button" disabled={pending} className="text-xs text-faint underline disabled:opacity-40" onClick={() => start(async () => { await dropWaiting(id); router.refresh() })}>
      {pending ? '…' : 'remove'}
    </button>
  )
}
