import { costSummary, productCosts } from '@/lib/product-cost'
import { reorderTable } from '@/lib/reorder'
import type { LiveStock } from '@/lib/mcp/live-stock'
import { ReadError, type Reader, type Tx } from '@/lib/core/read'

/**
 * The questions the team actually asks, answered by code, not by a model
 * (13 Dec 2026). Where Mouse already has the calculation, this calls the very
 * same function, so any client asking gets Mouse's numbers: reorder math is
 * lib/reorder.ts (Mouse's reorder_math tool), cost and margin are
 * lib/product-cost.ts. Material and trim needs (how much leather to send
 * Lorena) stay Mouse's work, from what the maker reports and what Mouse has
 * learned; component_stock only reads what Mouse has recorded.
 *
 * Money is in cents with its currency; quantities are numbers in the unit
 * the record uses. Everything here reads; nothing writes.
 */

export type SummaryContext = { liveStock?: LiveStock; today?: Date }
type Summary = {
  description: string
  params: Record<string, string>
  run: (tx: Tx, p: URLSearchParams, reader: Reader, ctx: SummaryContext) => Promise<unknown>
}

const DAY = 864e5
const num = (v: unknown) => (v == null ? null : Number(v))
const list = (s: string | null) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean)
/** Calendar dates are stored at UTC midnight of the day meant (lib/mcp/tools.ts). */
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
/** Today in Los Angeles, as UTC midnight of that calendar day, to compare with stored dates. */
function laToday(now: Date): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now)
  return new Date(`${ymd}T00:00:00Z`)
}

const OPEN_PO = ['SENT', 'PARTIALLY_RECEIVED'] as const

export const SUMMARIES: Record<string, Summary> = {
  reorder: {
    description:
      'Reorder math per colour and size, exactly as Mouse\'s reorder_math: retail units sold over the history (a year, or since the first sale), ' +
      'the rate per month and over the last 30 days, on hand, still owed on open POs, and the units needed to cover each number of months ' +
      '(rate × months − on hand − on order, rounded up; null when stock is unknown). Store orders and gifts are shown beside it, not in it. ' +
      'It never chooses a quantity: Cleo decides.',
    params: { products: 'Product names, comma-separated (a part is enough: "Cleo Tee")', months: 'Months to cover, comma-separated (default 3)', window_days: 'History window (default 365)' },
    run: async (_tx, p, _r, ctx) => {
      const names = list(p.get('products'))
      if (!names.length) throw new ReadError(400, 'bad_params', 'Name at least one product: products=Cleo Tee')
      const months = list(p.get('months')).map(Number).filter((n) => n > 0 && n <= 36)
      const windowDays = Number(p.get('window_days') ?? 365) || 365
      return reorderTable(names, months.length ? months : [3], windowDays, ctx.today ?? new Date(), _tx)
    },
  },

  inventory_position: {
    description:
      'Finished-goods position per variant: on hand (Shopify\'s live count, which already nets out orders not yet shipped; the app\'s copy if ' +
      'Shopify does not answer, said in on_hand_source), incoming (still owed on open POs), the product\'s stylist reserve, and available.',
    params: { product: 'Part of a product name (optional; all active products when left out)' },
    run: async (tx, p, _r, ctx) => {
      const name = p.get('product')?.trim()
      const products = await tx.product.findMany({
        where: { status: { in: ['ACTIVE', 'SAMPLING'] }, ...(name ? { name: { contains: name, mode: 'insensitive' as const } } : {}) },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, stylistReserveQty: true, variants: { select: { id: true, size: true, sku: true, newSku: true, shopifyVariantId: true, onHandQty: true, colorway: { select: { customerName: true } } } } },
      })
      const ids = products.flatMap((x) => x.variants.map((v) => v.id))
      const lines = await tx.purchaseOrderLine.findMany({
        where: { productVariantId: { in: ids }, purchaseOrder: { status: { in: [...OPEN_PO] } } },
        select: { productVariantId: true, qtyOrdered: true, qtyReceived: true, purchaseOrder: { select: { poNumber: true, expectedAt: true } } },
      })
      let live: Map<string, number> | null = null
      if (ctx.liveStock) {
        try { live = await ctx.liveStock(products.flatMap((x) => x.variants.map((v) => v.shopifyVariantId).filter((s): s is string => !!s))) } catch { live = null }
      }
      return products.map((x) => {
        const variants = x.variants.map((v) => {
          const owed = lines.filter((l) => l.productVariantId === v.id).map((l) => ({ po: l.purchaseOrder.poNumber, qty: Math.max(0, Number(l.qtyOrdered) - Number(l.qtyReceived)), expected: day(l.purchaseOrder.expectedAt) })).filter((l) => l.qty > 0)
          const liveQty = v.shopifyVariantId && live?.has(v.shopifyVariantId) ? live.get(v.shopifyVariantId)! : null
          const onHand = liveQty ?? num(v.onHandQty)
          return {
            variant_id: v.id, sku: v.newSku ?? v.sku, colour: v.colorway?.customerName ?? null, size: v.size,
            on_hand: onHand, on_hand_source: liveQty != null ? 'shopify-live' : 'app-copy',
            incoming: owed.reduce((n, l) => n + l.qty, 0), incoming_by_po: owed,
          }
        })
        const onHand = variants.some((v) => v.on_hand == null) ? null : variants.reduce((n, v) => n + (v.on_hand ?? 0), 0)
        return {
          product_id: x.id, product: x.name, on_hand: onHand, incoming: variants.reduce((n, v) => n + v.incoming, 0),
          stylist_reserve: x.stylistReserveQty ?? 0,
          available: onHand == null ? null : onHand - (x.stylistReserveQty ?? 0),
          variants,
        }
      })
    },
  },

  open_purchase_orders: {
    description:
      'Purchase orders not yet fully received (SENT or PARTIALLY_RECEIVED; DRAFT too with include_drafts=true): what is still owed per line, ' +
      'the value still to come, the expected date, and whether it is late (expected before today in Los Angeles).',
    params: { vendor: 'Part of a vendor name (optional)', include_drafts: 'true to include drafts' },
    run: async (tx, p, _r, ctx) => {
      const today = laToday(ctx.today ?? new Date())
      const vendor = p.get('vendor')?.trim()
      const statuses = p.get('include_drafts') === 'true' ? ['DRAFT', ...OPEN_PO] : [...OPEN_PO]
      const pos = await tx.purchaseOrder.findMany({
        where: { status: { in: statuses as never }, ...(vendor ? { vendor: { name: { contains: vendor, mode: 'insensitive' as const } } } : {}) },
        orderBy: [{ expectedAt: 'asc' }, { poNumber: 'asc' }],
        select: {
          id: true, poNumber: true, status: true, orderedAt: true, expectedAt: true, currency: true, vendor: { select: { id: true, name: true } },
          lines: { select: { id: true, description: true, snapProductName: true, snapColorway: true, snapSize: true, unit: true, qtyOrdered: true, qtyReceived: true, unitCostCents: true, component: { select: { name: true } } } },
        },
      })
      return pos.map((po) => {
        const lines = po.lines.map((l) => {
          const owed = Math.max(0, Number(l.qtyOrdered) - Number(l.qtyReceived))
          return {
            line_id: l.id,
            item: l.component?.name ?? ([l.snapProductName, l.snapColorway, l.snapSize].filter(Boolean).join(' / ') || l.description),
            unit: l.unit, ordered: Number(l.qtyOrdered), received: Number(l.qtyReceived), owed,
            unit_cost_cents: l.unitCostCents, owed_value_cents: l.unitCostCents == null ? null : Math.round(owed * l.unitCostCents),
          }
        })
        const late = !!po.expectedAt && po.expectedAt < today && po.status !== 'DRAFT'
        return {
          purchase_order_id: po.id, po_number: po.poNumber, status: po.status, vendor: po.vendor.name, vendor_id: po.vendor.id,
          ordered: day(po.orderedAt), expected: day(po.expectedAt), late,
          days_late: late ? Math.round((today.getTime() - po.expectedAt!.getTime()) / DAY) : 0,
          currency: po.currency,
          owed_value_cents: lines.reduce((n, l) => n + (l.owed_value_cents ?? 0), 0),
          value_incomplete: lines.some((l) => l.owed > 0 && l.unit_cost_cents == null),
          lines,
        }
      })
    },
  },

  component_costs: {
    description:
      'What a component costs: the cost of record on the component and its vendor, and the most recent purchase-order lines for it (price, ' +
      'vendor, PO, date), newest first.',
    params: { component: 'Part of a component name', limit: 'PO lines per component (default 5)' },
    run: async (tx, p) => {
      const q = p.get('component')?.trim()
      if (!q) throw new ReadError(400, 'bad_params', 'Name a component: component=silver leather')
      const take = Math.min(Number(p.get('limit') ?? 5) || 5, 50)
      const words = q.split(/\s+/)
      const comps = await tx.component.findMany({
        where: { AND: words.map((w) => ({ name: { contains: w, mode: 'insensitive' as const } })) },
        orderBy: { name: 'asc' }, take: 25,
        select: {
          id: true, name: true, active: true, unitOfMeasure: true, unitCostCents: true, vendor: { select: { id: true, name: true } },
          poLines: {
            where: { unitCostCents: { not: null }, purchaseOrder: { status: { not: 'CANCELLED' } } },
            orderBy: { purchaseOrder: { createdAt: 'desc' } }, take,
            select: { unitCostCents: true, unit: true, qtyOrdered: true, purchaseOrder: { select: { poNumber: true, status: true, orderedAt: true, createdAt: true, currency: true, vendor: { select: { name: true } } } } },
          },
        },
      })
      return comps.map((c) => ({
        component_id: c.id, component: c.name, active: c.active, unit: c.unitOfMeasure,
        cost_of_record_cents: c.unitCostCents, vendor_of_record: c.vendor?.name ?? null,
        recent_purchases: c.poLines.map((l) => ({
          po_number: l.purchaseOrder.poNumber, status: l.purchaseOrder.status, vendor: l.purchaseOrder.vendor.name,
          date: day(l.purchaseOrder.orderedAt ?? l.purchaseOrder.createdAt), unit_cost_cents: l.unitCostCents, currency: l.purchaseOrder.currency,
          unit: l.unit, qty: Number(l.qtyOrdered),
        })),
      }))
    },
  },

  component_stock: {
    description:
      'Components and materials where they sit, as Mouse has recorded them: the running count at each place (the studio or a maker such as ' +
      'Lorena), the total, still owed on open POs, and the reorder threshold. A read of Mouse\'s records; working out what to send a maker ' +
      'stays Mouse\'s job.',
    params: { component: 'Words in the component name (optional)', category: 'MATERIAL, TRIM, PACKAGING… (optional)', held_at: 'Part of a place or vendor name (optional)' },
    run: async (tx, p) => {
      const words = (p.get('component') ?? '').trim().split(/\s+/).filter(Boolean)
      const category = p.get('category')?.trim().toUpperCase()
      const held = p.get('held_at')?.trim()
      const comps = await tx.component.findMany({
        where: {
          active: true,
          ...(words.length ? { AND: words.map((w) => ({ name: { contains: w, mode: 'insensitive' as const } })) } : {}),
          ...(category ? { category: category as never } : {}),
          ...(held ? { locationStock: { some: { qty: { not: 0 }, OR: [{ atVendor: { name: { contains: held, mode: 'insensitive' as const } } }, { location: { name: { contains: held, mode: 'insensitive' as const } } }] } } } : {}),
        },
        orderBy: { name: 'asc' }, take: 200,
        select: {
          id: true, name: true, category: true, unitOfMeasure: true, onHandQty: true, incomingQty: true, reorderThreshold: true, vendor: { select: { name: true } },
          locationStock: { orderBy: { qty: 'desc' }, select: { qty: true, updatedAt: true, location: { select: { name: true } }, atVendor: { select: { name: true } } } },
        },
      })
      return comps.map((c) => ({
        component_id: c.id, component: c.name, category: c.category, unit: c.unitOfMeasure, vendor: c.vendor?.name ?? null,
        total: num(c.onHandQty), incoming: num(c.incomingQty), reorder_threshold: num(c.reorderThreshold),
        by_place: c.locationStock.filter((s) => Number(s.qty) !== 0).map((s) => ({ place: s.atVendor?.name ?? s.location?.name ?? 'unknown', qty: Number(s.qty), last_changed: s.updatedAt.toISOString() })),
      }))
    },
  },

  vendor_spend: {
    description:
      'What was ordered from each vendor in a period: the value of purchase-order lines on POs ordered in the window (not drafts or cancelled), ' +
      'by currency. Committed spend, not payments: payments are in QuickBooks, which the app does not read.',
    params: { from: 'Start date, YYYY-MM-DD (default a year ago)', to: 'End date, YYYY-MM-DD (default today)' },
    run: async (tx, p, _r, ctx) => {
      const now = ctx.today ?? new Date()
      const from = p.get('from') ? new Date(`${p.get('from')}T00:00:00Z`) : new Date(laToday(now).getTime() - 365 * DAY)
      const to = p.get('to') ? new Date(`${p.get('to')}T23:59:59Z`) : now
      if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new ReadError(400, 'bad_params', 'from and to are dates: YYYY-MM-DD.')
      const pos = await tx.purchaseOrder.findMany({
        where: { status: { in: ['SENT', 'PARTIALLY_RECEIVED', 'RECEIVED'] }, OR: [{ orderedAt: { gte: from, lte: to } }, { orderedAt: null, createdAt: { gte: from, lte: to } }] },
        select: { poNumber: true, currency: true, vendor: { select: { id: true, name: true } }, lines: { select: { qtyOrdered: true, unitCostCents: true } } },
      })
      const by = new Map<string, { vendor_id: string; vendor: string; currency: string; ordered_cents: number; purchase_orders: number; unpriced_lines: number }>()
      for (const po of pos) {
        const key = `${po.vendor.id}|${po.currency}`
        const row = by.get(key) ?? { vendor_id: po.vendor.id, vendor: po.vendor.name, currency: po.currency, ordered_cents: 0, purchase_orders: 0, unpriced_lines: 0 }
        row.purchase_orders += 1
        for (const l of po.lines) {
          if (l.unitCostCents == null) row.unpriced_lines += 1
          else row.ordered_cents += Math.round(Number(l.qtyOrdered) * l.unitCostCents)
        }
        by.set(key, row)
      }
      return { from: day(from), to: day(to), vendors: [...by.values()].sort((a, b) => b.ordered_cents - a.ordered_cents) }
    },
  },

  margins: {
    description:
      'Cost and margin per product, from the same cost calculation the app\'s product pages use (lib/product-cost.ts): the recipe priced at ' +
      'each component\'s cost of record plus the maker\'s latest charge, low and high across variants, against retail and wholesale. ' +
      'complete=false means some part has no price yet, so the cost is a floor.',
    params: { product: 'Part of a product name (optional)' },
    run: async (tx, p) => {
      const name = p.get('product')?.trim()
      const [costs, products] = await Promise.all([
        productCosts(tx),
        tx.product.findMany({ where: { status: { not: 'DISCONTINUED' as never }, ...(name ? { name: { contains: name, mode: 'insensitive' as const } } : {}) }, orderBy: { name: 'asc' }, select: { id: true, name: true, status: true, retailPriceCents: true, wholesalePriceCents: true } }),
      ])
      return products.map((x) => {
        const s = costSummary(costs.get(x.id) ?? [])
        const pct = (price: number | null) => (price && s ? Math.round(((price - s.highCents) / price) * 1000) / 10 : null)
        return {
          product_id: x.id, product: x.name, status: x.status, retail_cents: x.retailPriceCents, wholesale_cents: x.wholesalePriceCents,
          cost_low_cents: s?.lowCents ?? null, cost_high_cents: s?.highCents ?? null, cost_complete: s?.complete ?? false,
          maker_charged_in: s?.foreignMaker?.currency ?? 'USD',
          retail_margin_pct: pct(x.retailPriceCents), wholesale_margin_pct: pct(x.wholesalePriceCents),
        }
      })
    },
  },

  cash_inputs: {
    description:
      'The inputs to a cash and runway view: the latest QuickBooks figures the nightly routine recorded (cash, receivables, payables, revenue ' +
      'and expenses month and year to date), the value still owed on open POs, and wholesale shipments not yet marked paid.',
    params: {},
    run: async (tx) => {
      const [fin, pos, unpaid] = await Promise.all([
        tx.financialSnapshot.findFirst({ orderBy: { forDate: 'desc' } }),
        tx.purchaseOrder.findMany({ where: { status: { in: [...OPEN_PO] } }, select: { currency: true, depositPercent: true, depositPaidAt: true, lines: { select: { qtyOrdered: true, qtyReceived: true, unitCostCents: true } } } }),
        tx.wholesaleShipment.findMany({ where: { paid: false }, select: { id: true, invoiceName: true, sentAt: true, account: { select: { name: true } } } }),
      ])
      const owed = new Map<string, number>()
      for (const po of pos) {
        const v = po.lines.reduce((n, l) => n + (l.unitCostCents == null ? 0 : Math.max(0, Number(l.qtyOrdered) - Number(l.qtyReceived)) * l.unitCostCents), 0)
        owed.set(po.currency, (owed.get(po.currency) ?? 0) + Math.round(v))
      }
      return {
        quickbooks: fin ? {
          for_date: day(fin.forDate), cash_cents: fin.cashCents, receivables_cents: fin.arCents, payables_cents: fin.apCents,
          revenue_mtd_cents: fin.revenueMtdCents, revenue_ytd_cents: fin.revenueYtdCents, expenses_mtd_cents: fin.expensesMtdCents,
        } : null,
        open_po_owed_cents: Object.fromEntries(owed),
        unpaid_wholesale: unpaid.map((s) => ({ shipment_id: s.id, account: s.account.name, invoice: s.invoiceName, sent: day(s.sentAt) })),
      }
    },
  },
}

export async function runSummary(tx: Tx, name: string, params: URLSearchParams, reader: Reader, ctx: SummaryContext = {}) {
  const s = SUMMARIES[name]
  if (!s) throw new ReadError(404, 'unknown_summary', `No summary called "${name}". There are: ${Object.keys(SUMMARIES).join(', ')}.`)
  if (!reader.scopes.includes('read')) throw new ReadError(403, 'scope', 'Summaries need the "read" scope.')
  return s.run(tx, params, reader, ctx)
}
