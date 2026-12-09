import { db } from '@/lib/db'
import { Card, Empty, Fold, Page } from '@/app/ui/primitives'
import { FROM_CLAUDE_TITLE } from '@/lib/mcp/tell'
import { museKey } from '@/lib/muse'
import { PageChat } from '@/app/ui/page-chat'
import { recentTold, replyQuote, SHOWN_DAYS } from '@/lib/mcp/told-view'
import { disconnect, setMuse } from './actions'

export const dynamic = 'force-dynamic'

const when = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/**
 * The read-only Claude connector (lib/mcp/): which apps are connected, and
 * every look-up they made. The log keeps the tool, the time and whether it
 * worked, never what was asked or answered.
 */
export default async function Connector() {
  const now = new Date()
  const [live, calls, people, muse, told] = await Promise.all([
    // Connected = holds a refresh token that is unspent, unrevoked and unexpired.
    db.mcpGrant.findMany({
      where: { kind: 'refresh', usedAt: null, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: { clientId: true, personId: true, createdAt: true, client: { select: { name: true } } },
    }),
    db.mcpCall.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
    db.person.findMany({ select: { id: true, name: true } }),
    db.mcpClient.findUnique({ where: { id: 'muse' }, select: { createdAt: true } }),
    // What Claude chats told Mouse (tell_mouse), and what Mouse said back.
    db.chatMessage.findMany({ where: { thread: { title: FROM_CLAUDE_TITLE } }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, threadId: true, role: true, content: true, createdAt: true } }),
  ])
  // Shape only, never the value (CLAUDE.md §2).
  const museKeySet = museKey().length >= 32
  const who = new Map(people.map((p) => [p.id, p.name]))
  const apps = [...new Map(live.map((g) => [g.clientId, g])).values()].filter((g) => g.clientId !== 'muse')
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
      <Card title="Muse">
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
          <span>
            {muse ? <>Muse can read products, stock, prices, POs, vendors and the style system <span className="text-xs text-muted">· on since {when(muse.createdAt)}</span></> : 'Muse cannot read through the connector.'}
            <span className="block text-xs text-muted">Never notes, open questions or the daily brief: what Muse sees leaves the company.{museKeySet ? '' : ' Muse has no key set, so it cannot connect either way.'}</span>
          </span>
          <form action={setMuse}>
            <input type="hidden" name="on" value={muse ? '0' : '1'} />
            <button type="submit" className="rounded-lg border border-line px-3 py-1.5 text-xs">{muse ? 'Disconnect' : 'Connect'}</button>
          </form>
        </div>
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
                  <span className="font-mono text-xs">{c.tool}{c.clientId === 'muse' ? <span className="font-sans text-muted"> · Muse</span> : null}</span>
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
