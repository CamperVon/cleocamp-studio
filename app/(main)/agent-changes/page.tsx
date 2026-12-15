import { db } from '@/lib/db'
import { Card, Empty, Fold, Page } from '@/app/ui/primitives'
import { OPERATIONS } from '@/lib/core/write'
import { Decide, Undo } from './decide'

export const dynamic = 'force-dynamic'

const when = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const OP_LABEL: Record<string, string> = {
  add_note: 'Note', raise_question: 'Question', create_todo: 'To-do', update_todo: 'To-do change', resolve_item: 'Closed an item',
  record_order: 'Purchase recorded', update_order_record: 'Purchase update', update_purchase_order: 'PO change',
  log_inventory_event: 'Stock movement', update_component: 'Component change',
  ask_research_question: 'Research question', post_research_report: 'Research report',
}
const STATUS: Record<string, string> = { APPLIED: 'done', PROPOSED: 'waiting', REJECTED: 'rejected', STALE: 'stale', FAILED: 'refused', UNDONE: 'undone', WITHDRAWN: 'withdrawn by the assistant' }

/** What the change asks for, in a line: its main fields, nothing long. */
function gist(input: unknown): string {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  return Object.entries(o)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
    .map(([k, v]) => `${k}: ${String(v).slice(0, 80)}`)
    .slice(0, 4).join(' · ')
}

/**
 * Changes outside assistants (Poke, Claude Code) made or asked to make
 * through the service layer (lib/core/write.ts). Waiting ones need a tap;
 * the rest are the record of what was done, with Undo where it can be.
 */
export default async function AgentChangesPage() {
  const [waiting, recent, clients, people] = await Promise.all([
    db.writeRequest.findMany({ where: { status: 'PROPOSED' }, orderBy: { createdAt: 'asc' }, take: 100 }),
    db.writeRequest.findMany({ where: { status: { not: 'PROPOSED' } }, orderBy: { createdAt: 'desc' }, take: 60 }),
    db.apiClient.findMany({ select: { id: true, name: true } }),
    db.person.findMany({ select: { id: true, name: true } }),
  ])
  const who = new Map(clients.map((c) => [c.id, c.name]))
  const person = new Map(people.map((p) => [p.id, p.name]))
  const label = (op: string) => OP_LABEL[op] ?? op
  return (
    <Page title="Agent changes" lede="What outside assistants changed in Studio Mouse, or are asking to. Anything that could reach a vendor, Shopify or a cost waits here for a tap, unless that assistant is allowed to apply it (Claude Connector page).">
      <div className="space-y-4">
        <Card title={`Waiting for you (${waiting.length})`}>
          {waiting.length === 0 ? <Empty>Nothing waiting.</Empty> : (
            <ul className="divide-y divide-line">
              {waiting.map((w) => (
                <li key={w.id}>
                  <Fold summary={<span className="text-sm"><b>{label(w.operation)}</b> · {who.get(w.clientId) ?? w.clientId} · <span className="text-muted">{w.reason.slice(0, 90)}</span></span>}>
                    <div className="space-y-3 px-4 pb-4 text-sm sm:px-5">
                      <p className="text-xs text-muted">{when(w.createdAt)}{w.recordEntity ? ` · ${w.recordEntity} as it stood at version ${w.recordVersion}` : ''}{w.sourceRef ? ` · from ${w.sourceRef}` : ''}</p>
                      <p>{w.reason}</p>
                      <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-sunk p-3 text-xs">{JSON.stringify(w.input, null, 2)}</pre>
                      <p className="text-xs text-faint">{OPERATIONS[w.operation]?.summary}</p>
                      <Decide id={w.id} />
                    </div>
                  </Fold>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recent">
          {recent.length === 0 ? <Empty>No changes from outside assistants yet.</Empty> : (
            <ul className="divide-y divide-line">
              {recent.map((w) => (
                <li key={w.id}>
                  <Fold summary={<span className="text-sm"><b>{label(w.operation)}</b> · {STATUS[w.status] ?? w.status} · <span className="text-muted">{who.get(w.clientId) ?? w.clientId}, {when(w.createdAt)}</span></span>}>
                    <div className="space-y-3 px-4 pb-4 text-sm sm:px-5">
                      <p>{w.reason}</p>
                      {gist(w.input) ? <p className="text-xs text-muted">{gist(w.input)}</p> : null}
                      {w.decidedById ? <p className="text-xs text-muted">{STATUS[w.status]} by {person.get(w.decidedById) ?? 'someone'}{w.decisionNote ? `: ${w.decisionNote}` : ''}</p> : null}
                      {w.status === 'FAILED' || w.status === 'STALE' ? <p className="text-xs text-warn">{(w.result as { error?: string } | null)?.error}</p> : null}
                      {w.status === 'UNDONE' ? <p className="text-xs text-muted">Undone by {person.get(w.undoneById ?? '') ?? 'someone'}. {w.decisionNote}</p> : null}
                      {w.status === 'APPLIED' && OPERATIONS[w.operation]?.undo ? <Undo id={w.id} /> : null}
                    </div>
                  </Fold>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  )
}
