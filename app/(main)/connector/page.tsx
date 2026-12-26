import { db } from '@/lib/db'
import { Card, Empty, Fold, Page } from '@/app/ui/primitives'
import { FROM_CLAUDE_TITLE } from '@/lib/mcp/tell'
import { PageChat } from '@/app/ui/page-chat'
import { recentTold, replyQuote, SHOWN_DAYS } from '@/lib/mcp/told-view'
import { disconnect, revokeKey, setClientActive, setClientScope } from './actions'
import { SCOPES } from '@/lib/core/entities'
import { IssueKey } from './issue-key'

export const dynamic = 'force-dynamic'

const when = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/**
 * The read-only Claude connector (lib/mcp/): which apps are connected, and
 * every look-up they made. The log keeps the tool, the time and whether it
 * worked, never what was asked or answered.
 */
/** A chat-history read in a line: what was asked and how many came back. */
function chatLine(detail: unknown): string | null {
  if (!detail || typeof detail !== 'object') return null
  const d = detail as Record<string, unknown>
  const bits = [
    d.query ? `"${String(d.query)}"` : null,
    d.thread_id ? `conversation ${String(d.thread_id).slice(0, 10)}…` : null,
    d.date_from || d.date_to ? `${d.date_from ?? '…'} to ${d.date_to ?? '…'}` : null,
    d.person ? `person ${String(d.person)}` : null,
    typeof d.result_count === 'number' ? `${d.result_count} back` : null,
  ].filter(Boolean)
  return bits.length ? `Chat history: ${bits.join(' · ')}` : null
}

/** What each scope lets a client read, in the team's words. */
const SCOPE_LABELS: Record<(typeof SCOPES)[number], string> = {
  read: 'Records', contacts: 'Contact details', pii: 'Customers', correspondence: 'Email and texts',
  chats: 'Chat history', system: 'App logs', write: 'Make changes',
  apply: 'Changes apply without approval',
  send: 'Emails, customer orders and deletes apply when the team approved them in chat',
}

export default async function Connector() {
  const now = new Date()
  const [live, calls, people, told, clients] = await Promise.all([
    // Connected = holds a refresh token that is unspent, unrevoked and unexpired.
    db.mcpGrant.findMany({
      where: { kind: 'refresh', usedAt: null, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: { clientId: true, personId: true, createdAt: true, client: { select: { name: true } } },
    }),
    db.mcpCall.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
    db.person.findMany({ select: { id: true, name: true } }),
    // What Claude chats told Mouse (tell_mouse), and what Mouse said back.
    db.chatMessage.findMany({ where: { thread: { title: FROM_CLAUDE_TITLE } }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, threadId: true, role: true, content: true, createdAt: true } }),
    // Outside clients with their own keys (lib/core/auth.ts).
    db.apiClient.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, scopes: true, active: true, rateLimitPerMinute: true, personId: true, keys: { where: { revokedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, prefix: true, createdAt: true, createdById: true, lastUsedAt: true, claimHash: true, claimedAt: true, claimExpiresAt: true } } } }),
  ])
  const who = new Map(people.map((p) => [p.id, p.name]))
  const apps = [...new Map(live.map((g) => [g.clientId, g])).values()]
  const failed = calls.filter((c) => !c.ok).length
  // The last two weeks only; older exchanges stay in Mouse's conversation.
  const recent = recentTold(told, now)

  return (
    <Page title="Claude Connector" lede="Claude can read Studio Mouse through its connector: products, stock, prices, POs, vendors, open questions, notes and the daily brief. When you ask it to, it can also tell Mouse something (Mouse acts on it straight away) or leave a request for Claude Code.">
      <Card title={`Connected (${apps.length})`}>
        {apps.length === 0 ? <Empty>Nothing connected. In Claude: Settings → Connectors → Add custom connector, with https://admin.cleocamp.com/api/mcp.</Empty> : (
          <ul className="divide-y divide-line">
            {apps.map((a) => (
              <li key={a.clientId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
                <span>
                  <span className="font-medium">{a.client.name ?? 'Claude'}</span>
                  <span className="text-xs text-muted"> · allowed {when(a.createdAt)}{a.personId && who.get(a.personId) ? ` by ${who.get(a.personId)}` : ''}</span>
                </span>
                <form action={disconnect}>
                  <input type="hidden" name="clientId" value={a.clientId} />
                  <button type="submit" className="rounded-lg border border-line px-3 py-1.5 text-xs">Disconnect</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <Fold summary={
          <span className="flex items-center justify-between gap-3">
            <span className="font-serif text-[17px] italic text-accent">Claude told Mouse</span>
            <span className="text-xs text-muted">{recent.shown.length ? `${recent.shown.length} in the last ${SHOWN_DAYS} days · last ${when(told[0].createdAt)}` : 'nothing recent'}</span>
          </span>
        }>
          {recent.shown.length === 0 ? <Empty>{told.length ? `Nothing in the last ${SHOWN_DAYS} days.` : <>When you ask Claude to tell Mouse something, it shows here with Mouse&rsquo;s reply. Mouse acts on it straight away.</>}</Empty> : (
            <ul className="divide-y divide-line">
              {[...recent.shown].reverse().map((m) => (
                <li key={m.id} className="px-4 py-2.5 text-sm sm:px-5">
                  <p className="text-xs text-muted">{m.role === 'USER' ? 'Said to Mouse' : 'Mouse'} · {when(m.createdAt)}</p>
                  <p className="mt-0.5 whitespace-pre-wrap">{m.content}</p>
                  {m.role === 'USER' ? null : (
                    <details className="mt-1.5">
                      <summary className="cursor-pointer list-none text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">Reply to Mouse</summary>
                      <div className="mt-2">
                        <PageChat page="Claude Connector" placeholder="Your answer…" thread={m.threadId} replyingTo={replyQuote(m.content)} />
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {recent.hidden ? <p className="px-4 pb-3 text-xs text-muted sm:px-5">{recent.hidden} older {recent.hidden === 1 ? 'message' : 'messages'} not shown. Mouse still has them.</p> : null}
        </Fold>
      </Card>
      <Card title={`Agents with their own key (${clients.length})`}>
        <p className="px-4 pt-3 text-xs text-muted sm:px-5">They read Studio Mouse through /api/v1 or /api/mcp with a key issued here, by what each is allowed to see. Changes they ask for go through the Agent changes page. Switching one off, or revoking its key, touches no one else: Mouse and the app never use a key.</p>
        <ul className="divide-y divide-line">
          {clients.map((c) => (
            <li key={c.id} className="px-4 py-3 text-sm sm:px-5">
              <Fold summary={
                <span className="flex items-center justify-between gap-3">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-xs text-muted">{c.active ? `${c.keys.length} live ${c.keys.length === 1 ? 'key' : 'keys'}` : <span className="text-warn">switched off</span>}</span>
                </span>
              }>
                <div className="space-y-3 px-4 pb-3 sm:px-5">
                  <p className="text-xs text-muted">{c.personId && who.get(c.personId) ? `${who.get(c.personId)}'s own assistant. ` : ''}Up to {c.rateLimitPerMinute} calls a minute. Tap one to switch it on or off; the key keeps working for the rest.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SCOPES.map((s) => {
                      const on = c.scopes.includes(s)
                      return (
                        <form key={s} action={setClientScope}>
                          <input type="hidden" name="clientId" value={c.id} />
                          <input type="hidden" name="scope" value={s} />
                          <input type="hidden" name="on" value={on ? '0' : '1'} />
                          <button type="submit" className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-accent text-accent' : 'border-line text-muted line-through'}`}>
                            {SCOPE_LABELS[s]}
                          </button>
                        </form>
                      )
                    })}
                  </div>
                  {c.keys.length ? (
                    <ul className="space-y-1.5">
                      {c.keys.map((k) => (
                        <li key={k.id} className="flex items-center justify-between gap-3 text-xs">
                          <span><span className="font-mono">{k.prefix}…</span> <span className="text-muted">issued {when(k.createdAt)}{k.createdById && who.get(k.createdById) ? ` by ${who.get(k.createdById)}` : ''} · {k.lastUsedAt ? `last used ${when(k.lastUsedAt)}` : 'not used yet'}{k.claimHash ? (k.claimedAt ? ` · claimed ${when(k.claimedAt)}` : k.claimExpiresAt && k.claimExpiresAt > now ? ` · claim link open until ${when(k.claimExpiresAt)}` : ' · claim link expired') : ''}</span></span>
                          <form action={revokeKey}><input type="hidden" name="keyId" value={k.id} /><button type="submit" className="rounded-lg border border-line px-2.5 py-1 text-xs">Revoke</button></form>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-muted">No key yet.</p>}
                  <div className="flex flex-wrap items-start gap-2">
                    <IssueKey clientId={c.id} />
                    <form action={setClientActive}>
                      <input type="hidden" name="clientId" value={c.id} />
                      <input type="hidden" name="on" value={c.active ? '0' : '1'} />
                      <button type="submit" className="rounded-lg border border-line px-3 py-1.5 text-xs">{c.active ? 'Switch off' : 'Switch on'}</button>
                    </form>
                  </div>
                  <p className="text-xs text-muted">To change a key, issue a new one, put it in place, then revoke the old one.</p>
                </div>
              </Fold>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <Fold summary={
          <span className="flex items-center justify-between gap-3">
            <span className="font-serif text-[17px] italic text-accent">Look-ups</span>
            <span className="text-xs text-muted">{calls.length ? `last ${calls.length}` : 'none yet'}{failed ? <span className="text-warn"> · {failed} failed</span> : null}</span>
          </span>
        }>
          {calls.length === 0 ? <Empty>No look-ups yet.</Empty> : (
            <ul className="divide-y divide-line">
              {calls.map((c) => (
                <li key={c.id} className="flex items-baseline justify-between gap-3 px-4 py-2 text-sm sm:px-5">
                  <span className="font-mono text-xs">{c.tool}{clients.some((x) => x.id === c.clientId) ? <span className="font-sans text-muted"> · {clients.find((x) => x.id === c.clientId)!.name}</span> : null}{chatLine(c.detail) ? <span className="block font-sans text-muted">{chatLine(c.detail)}</span> : null}</span>
                  <span className="text-xs text-muted">
                    {c.ok ? 'ok' : <span className="text-warn">{c.errorKind ?? 'failed'}</span>} · {c.durationMs} ms · {when(c.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Fold>
      </Card>
    </Page>
  )
}
