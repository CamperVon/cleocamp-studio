/**
 * Stock already held is taken off a material or trim order before it is
 * drafted (9 Dec 2026).
 *
 * PO 2429 went to RichLine for the full 700 yd of rib a 1,000-tee run needs,
 * while the records held 300 yd of the same rib (four leftover rolls) at
 * Antonio's, counted on 5 Oct. Nothing in the drafting path looked: the
 * figure was in Mouse's context, and a 700 yd order still went out as a
 * draft. Brandon: "you need to build something so that mouse does not make
 * that mistake again on any product."
 *
 * So code checks, not the prompt alone. A component line on a new order, a
 * line added to an order, or a raised quantity is refused while that
 * component is held anywhere (the studio or any vendor), unless the line says
 * either
 *   - totalNeeded: what the job needs before stock, in the line's unit; the
 *     order may then be at most that need less everything held, rounded up
 *     to a whole line unit, or
 *   - keepStockReason: why the stock held is not being used (spoken for by
 *     another run, the wrong colour, a person asked for the full amount
 *     knowing it is there).
 * Mouse never sizes an order: a smaller quantity always passes, and the need
 * itself is the person's. The deduction is said back to them and kept as an
 * internal note on the order (never in the vendor-facing notes).
 *
 * A count older than STALE_DAYS is still taken off, since it is the best
 * figure there is, but is flagged to be checked with whoever holds it before
 * the order goes out.
 */
import { unitsPerLineUnit } from '@/lib/po-units'

export const STALE_DAYS = 30

export type Holding = { place: string; qty: number; countedAt: Date | null }

export type GateComponent = {
  name: string
  unitOfMeasure: string
  purchaseUnit?: string | null
  unitsPerPurchaseUnit?: unknown
  holdings: Holding[]
  /** Still owed on other open orders, in the counting unit. Information only. */
  onOrder?: number
}

export type GateLine = {
  qty: number
  unit: string
  totalNeeded?: number | null
  keepStockReason?: string | null
}

export type GateResult =
  | { error: string }
  | { ok: true; summary: string | null; stale: string[]; deducted: number }

const r3 = (n: number) => Math.round(n * 1000) / 1000
const fmt = (n: number) => r3(n).toLocaleString('en-US')

const laDay = (d: Date) =>
  d.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'short', year: 'numeric' })

/** Days between a count and today, whole days. */
export function ageDays(countedAt: Date | null, today: Date): number | null {
  if (!countedAt) return null
  return Math.floor((today.getTime() - countedAt.getTime()) / 864e5)
}

function holdingLabel(h: Holding, unit: string, today: Date): string {
  const age = ageDays(h.countedAt, today)
  const when = h.countedAt ? `, last counted ${laDay(h.countedAt)}` : ', never dated'
  const old = age === null || age > STALE_DAYS ? ` (${age === null ? 'no date' : `${age} days ago`}, check it is still there)` : ''
  return `${fmt(h.qty)} ${unit} at ${h.place}${when}${old}`
}

/** The holdings that count: above zero. A place below zero is a shortage, not stock. */
export function heldHoldings(c: GateComponent): Holding[] {
  return c.holdings.filter((h) => h.qty > 0)
}

/**
 * Whether a component line may be ordered at this quantity, given what is
 * already held. Pure: the caller loads the holdings.
 */
export function onHandGate(c: GateComponent, line: GateLine, today: Date = new Date()): GateResult {
  const held = heldHoldings(c)
  const total = r3(held.reduce((n, h) => n + h.qty, 0))
  const per = unitsPerLineUnit(line.unit, c)
  const unit = c.unitOfMeasure
  const stale = held
    .filter((h) => { const a = ageDays(h.countedAt, today); return a === null || a > STALE_DAYS })
    .map((h) => holdingLabel(h, unit, today))
  const onOrder = c.onOrder && c.onOrder > 0 ? ` A further ${fmt(c.onOrder)} ${unit} is still owed on other open orders.` : ''
  if (total <= 0) return { ok: true, summary: null, stale: [], deducted: 0 }

  const heldText = held.map((h) => holdingLabel(h, unit, today)).join('; ')
  const reason = line.keepStockReason?.trim()
  if (reason) {
    return {
      ok: true, stale, deducted: 0,
      summary: `${c.name}: ordered ${fmt(line.qty)} ${line.unit} without taking off the ${fmt(total)} ${unit} already held (${heldText}), because: ${reason}.${onOrder}`,
    }
  }

  const need = line.totalNeeded
  if (need === undefined || need === null || !(Number(need) > 0)) {
    return {
      error:
        `${c.name} is already held: ${fmt(total)} ${unit} (${heldText}).${onOrder} ` +
        `Nothing was drafted. Take it off before ordering: give totalNeeded on this line (what the job needs ` +
        `in ${line.unit} before any stock) and order no more than that less the ${fmt(total)} ${unit} held. ` +
        `If the stock held cannot be used (spoken for, wrong colour, or the person asked for the full amount ` +
        `knowing it is there), give keepStockReason instead. If you do not know which, ask.`,
    }
  }

  const needStock = Number(need) * per
  const netStock = Math.max(0, needStock - total)
  // Rounded up to a whole line unit: rolls do not come in fractions.
  const maxLine = Math.ceil(r3(netStock / per))
  const qtyStock = line.qty * per
  if (netStock <= 0) {
    return {
      error:
        `${c.name}: the job needs ${fmt(Number(need))} ${line.unit} and ${fmt(total)} ${unit} is already held (${heldText}), ` +
        `which covers it. Nothing was drafted. Use the stock held, or give keepStockReason if it cannot be used.`,
    }
  }
  if (line.qty > maxLine) {
    return {
      error:
        `${c.name}: the job needs ${fmt(Number(need))} ${line.unit} and ${fmt(total)} ${unit} is already held (${heldText}), ` +
        `so at most ${fmt(maxLine)} ${line.unit} is left to order, not ${fmt(line.qty)}. Nothing was drafted. ` +
        `Order ${fmt(maxLine)} or less, or give keepStockReason if the stock held cannot be used.`,
    }
  }
  const used = Math.min(total, needStock)
  return {
    ok: true, stale, deducted: r3(used),
    summary:
      `${c.name}: needed ${fmt(Number(need))} ${line.unit}, ${fmt(used)} ${unit} already held taken off ` +
      `(${heldText}), ordering ${fmt(line.qty)} ${line.unit}` +
      (qtyStock < netStock - 1e-9 ? ` (less than the ${fmt(r3(netStock / per))} left to cover; the person's call)` : '') +
      `.${onOrder}`,
  }
}

/** The line Mouse is told and the internal note on the order. Pure. */
export function stockCheckText(results: Array<{ summary: string | null; stale: string[] }>): { tell: string; note: string } | null {
  const sums = results.map((r) => r.summary).filter((s): s is string => !!s)
  if (!sums.length) return null
  const stale = results.flatMap((r) => r.stale)
  const tell =
    `Stock already held: ${sums.join(' ')}` +
    (stale.length ? ` CHECK BEFORE SENDING, these counts are old: ${stale.join('; ')}. Ask whoever holds it to confirm.` : '')
  return { tell, note: `Stock check when drafted. ${tell}` }
}

/**
 * Loads what each component holds, where, and when each place was last
 * counted or moved, plus what is still owed on other open orders.
 */
export async function loadGateComponents(componentIds: string[], excludePoId?: string): Promise<Map<string, GateComponent>> {
  const out = new Map<string, GateComponent>()
  const ids = [...new Set(componentIds)]
  if (!ids.length) return out
  const { db } = await import('@/lib/db')
  const [comps, events, owed] = await Promise.all([
    db.component.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, name: true, unitOfMeasure: true, purchaseUnit: true, unitsPerPurchaseUnit: true,
        locationStock: { select: { qty: true, updatedAt: true, locationId: true, atVendorId: true, location: { select: { name: true } }, atVendor: { select: { name: true } } } },
      },
    }),
    db.inventoryEvent.groupBy({
      by: ['componentId', 'locationId', 'atVendorId'],
      where: { componentId: { in: ids } },
      _max: { createdAt: true },
    }),
    db.purchaseOrderLine.findMany({
      where: {
        componentId: { in: ids },
        purchaseOrder: { status: { in: ['DRAFT', 'SENT', 'PARTIALLY_RECEIVED'] }, ...(excludePoId ? { id: { not: excludePoId } } : {}) },
      },
      select: { componentId: true, qtyOrdered: true, qtyReceived: true, unit: true },
    }),
  ])
  for (const c of comps) {
    const holdings: Holding[] = c.locationStock.map((s) => {
      const ev = events.find((e) => e.componentId === c.id && e.locationId === s.locationId && e.atVendorId === s.atVendorId)
      return {
        place: s.location?.name ?? s.atVendor?.name ?? 'an unnamed place',
        qty: Number(s.qty),
        countedAt: ev?._max.createdAt ?? s.updatedAt ?? null,
      }
    })
    const onOrder = owed
      .filter((l) => l.componentId === c.id)
      .reduce((n, l) => n + Math.max(0, Number(l.qtyOrdered) - Number(l.qtyReceived)) * unitsPerLineUnit(l.unit, c), 0)
    out.set(c.id, { name: c.name, unitOfMeasure: c.unitOfMeasure, purchaseUnit: c.purchaseUnit, unitsPerPurchaseUnit: c.unitsPerPurchaseUnit, holdings, onOrder: r3(onOrder) })
  }
  return out
}

/**
 * Every component line on one request, checked together. The first refusal
 * stops the whole write, so nothing is half-drafted.
 */
export async function checkComponentLines(
  lines: Array<GateLine & { componentId: string }>,
  excludePoId?: string,
  today: Date = new Date(),
): Promise<{ error: string } | { results: Array<{ summary: string | null; stale: string[] }> }> {
  if (!lines.length) return { results: [] }
  const comps = await loadGateComponents(lines.map((l) => l.componentId), excludePoId)
  const results: Array<{ summary: string | null; stale: string[] }> = []
  for (const l of lines) {
    const c = comps.get(l.componentId)
    if (!c) continue
    const r = onHandGate(c, l, today)
    if ('error' in r) return r
    results.push(r)
  }
  return { results }
}

/**
 * A line written out as a description would slip past the check above, so a
 * description that names a component held somewhere (its full name, or its
 * supplier style number as a word) is treated as that component. Pure.
 */
export function describedComponent(
  description: string,
  held: Array<{ id: string; name: string; vendorSku: string | null }>,
): { id: string; name: string } | null {
  const d = ` ${description.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `
  for (const c of held) {
    const name = c.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (name.length >= 6 && d.includes(` ${name} `)) return { id: c.id, name: c.name }
    const sku = c.vendorSku?.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (sku && sku.length >= 3 && d.includes(` ${sku} `)) return { id: c.id, name: c.name }
  }
  return null
}

/** Refuses a described line that is really a held component, unless it gives keepStockReason. */
export async function checkDescribedLines(lines: Array<{ description?: string | null; keepStockReason?: string | null }>): Promise<{ error: string } | null> {
  const described = lines.filter((l) => l.description && !l.keepStockReason?.trim())
  if (!described.length) return null
  const { db } = await import('@/lib/db')
  const held = await db.component.findMany({
    where: { active: true, locationStock: { some: { qty: { gt: 0 } } } },
    select: { id: true, name: true, vendorSku: true },
  })
  for (const l of described) {
    const c = describedComponent(String(l.description), held)
    if (c) {
      return {
        error:
          `"${l.description}" is ${c.name} [${c.id}], which is already held somewhere. Nothing was drafted. ` +
          `Order it as componentId ${c.id} with totalNeeded, so what is held comes off, or give keepStockReason ` +
          `on this line if the stock held cannot be used.`,
      }
    }
  }
  return null
}
