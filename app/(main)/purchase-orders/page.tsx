import { db } from '@/lib/db'
import { poLineLabel, sortPoLines } from '@/lib/po'
import { asSkuDisplayMode, lineView } from '@/lib/po-snapshot'
import { paymentStages } from '@/lib/payments'
import { Page, Card, Chip, Empty, Money, Stat } from '@/app/ui/primitives'

export const dynamic = 'force-dynamic'

/**
 * Every purchase order, findable regardless of status — the gap that sent
 * Brandon looking for a "Purchase Orders" tab that didn't exist (3 Sept
 * 2026). Home and Finances deliberately only show SENT/PARTIALLY_RECEIVED —
 * this is the one place a DRAFT you made yesterday is still where you left it.
 *
 * RECEIVED is deliberately about goods only, not "Completed" — asked for
 * once, and PO 2357 is exactly why not: delivered 3 Sept, but it's Net 60
 * with the balance genuinely not due till 2 Nov. Calling that "Completed"
 * would have been wrong on the very order used to ask for it. Goods status
 * and payment status are shown as two separate facts instead, reusing the
 * same paymentStages() the Finances page already trusts.
 */
const STATUS: Record<string, { label: string; tone: 'neutral' | 'accent' | 'warn' | 'urgent' }> = {
  DRAFT: { label: 'Draft — not sent', tone: 'warn' },
  SENT: { label: 'Sent', tone: 'accent' },
  PARTIALLY_RECEIVED: { label: 'Partially received', tone: 'accent' },
  RECEIVED: { label: 'Received', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
}

export default async function PurchaseOrders() {
  const pos = await db.purchaseOrder.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      vendor: true, forProduct: true,
      lines: { orderBy: { id: 'asc' }, include: { component: true, productVariant: { include: { product: true, colorway: true } } } },
    },
  })
  for (const p of pos) p.lines = sortPoLines(p.lines)
  const defaults = await db.documentDefaults.findUnique({ where: { id: 'singleton' }, select: { skuDisplayMode: true } })
  const skuMode = asSkuDisplayMode(defaults?.skuDisplayMode)

  const groups: Array<{ key: string; title: string; items: typeof pos }> = [
    { key: 'DRAFT', title: 'Drafts — not sent', items: pos.filter((p) => p.status === 'DRAFT') },
    {
      key: 'OPEN', title: 'Sent, in flight',
      items: pos.filter((p) => p.status === 'SENT' || p.status === 'PARTIALLY_RECEIVED'),
    },
    { key: 'DONE', title: 'Received', items: pos.filter((p) => p.status === 'RECEIVED') },
    { key: 'CANCELLED', title: 'Cancelled', items: pos.filter((p) => p.status === 'CANCELLED') },
  ].filter((g) => g.items.length)

  // What is still owed across everything not yet finished — draft, sent, and
  // partially received. RECEIVED is deliberately excluded: goods landing
  // does not mean the balance is paid (PO 2357 was Net 60 from delivery), but
  // that is a settled question of WHEN it is due, tracked on the order
  // itself — this stat is about orders still actively moving. Reuses
  // paymentStages() rather than a second way of reading terms, same reason
  // the row-level display below does.
  const outstandingCents = pos
    .filter((p) => p.status === 'DRAFT' || p.status === 'SENT' || p.status === 'PARTIALLY_RECEIVED')
    .reduce((sum, p) => {
      const total = p.lines.reduce((n, l) => n + Number(l.qtyOrdered) * (l.unitCostCents ?? 0), 0)
      const stages = paymentStages(p, total)
      return sum + stages.filter((s) => !s.paid).reduce((n, s) => n + s.amountCents, 0)
    }, 0)

  const row = (p: (typeof pos)[number]) => {
    const total = p.lines.reduce((n, l) => n + Number(l.qtyOrdered) * (l.unitCostCents ?? 0), 0)
    // Cancelled and never-sent orders have nothing to owe on yet.
    const stages = p.status === 'CANCELLED' || p.status === 'DRAFT' ? [] : paymentStages(p, total)
    return (
      <li key={p.id} className="px-4 py-3.5 sm:px-5">
        <a href={`/po/${p.poNumber}`} target="_blank" rel="noreferrer" className="block hover:underline">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">PO {p.poNumber} &middot; {p.vendor.name}</p>
              <Chip tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Chip>
            </div>
            <Money cents={total} currency={p.currency} />
          </div>
        </a>
        <p className="mt-1 truncate text-sm text-muted">
          {p.lines.map((l) => { const sku = l.productVariant ? lineView(l, skuMode)?.sku : null; return sku ? `${poLineLabel(l)} (${sku})` : poLineLabel(l) }).join(', ')}
          {p.forProduct ? ` · for the ${p.forProduct.name}` : ''}
        </p>
        <p className="mt-0.5 text-xs text-faint">
          {p.createdAt.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' })}
          {p.expectedAt
            ? ` · expected ${p.expectedAt.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })}`
            : ''}
        </p>
        {stages.length ? (
          <p className="mt-0.5 text-xs">
            {stages.map((s, i) => (
              <span key={i}>
                {i > 0 ? '  ·  ' : ''}
                <span className="text-faint">{s.label} </span>
                <span className={s.paid ? 'text-muted' : s.overdue ? 'text-urgent' : 'text-faint'}>
                  {s.paid ? `paid` : s.due}
                </span>
              </span>
            ))}
          </p>
        ) : null}
      </li>
    )
  }

  return (
    <Page title="Purchase Orders" lede="Every order Studio Mouse has drafted or sent, whatever its status.">
      {pos.length ? (
        <div className="flex flex-wrap gap-3">
          <Stat
            label="Outstanding payments owed"
            value={<Money cents={outstandingCents} />}
            sub="draft, sent and partially received — unpaid stages"
          />
        </div>
      ) : null}
      {pos.length === 0 ? (
        <Card><Empty>No purchase orders yet.</Empty></Card>
      ) : (
        groups.map((g) => (
          <Card key={g.key} title={`${g.title} (${g.items.length})`}>
            <ul className="divide-y divide-line">{g.items.map(row)}</ul>
          </Card>
        ))
      )}
    </Page>
  )
}
