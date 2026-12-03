import { lineFits } from '@/lib/bom'
import { unitsPerLineUnit } from '@/lib/po-units'
import { db } from '@/lib/db'
import { laMidnight } from '@/lib/dates'
import { planOrderByCalendar } from '@/lib/order-by-calendar'

/**
 * The forecast.
 *
 * Demand is DTC sales plus wholesale and gifts. Stylist pulls are excluded —
 * they leave the studio but nobody bought them, and counting them as sales
 * over-orders.
 *
 * Recent weeks are weighted far more heavily than old ones. Cleo Camp went from
 * $8k in April to $68k in August; a flat eight-week average would badly
 * under-forecast a curve like that.
 *
 * Components are consumed at PRODUCTION time, not at sale time. So sales drive
 * future production need, which drives component demand. Deducting components
 * straight from sales would count them twice.
 */

const HORIZON_DAYS = 84
const DAY = 864e5

export type Blocked = { reason: string }

/**
 * Sizes and colours that will run out before more could arrive, while the
 * product as a whole looks fine. Pure.
 *
 * The forecast judges a product as one pool, so a thin size hides behind
 * plenty of the others: Cleo Tee Black 2 and 3 (1 Nov 2026) and You Dress
 * Black 2 and 3 (17 Nov 2026, 4 left of each, selling about 9 a month, out
 * in weeks while the dress "had" 103 and an order date in January). Jane
 * spotted the second by eye.
 *
 * Then the Champagne Bean Bag (BC, 3 Dec 2026: "We are out of champagne bean
 * bags ... I thought she was already doing this"). It sold about 3 a month
 * in the shop and nothing ever warned, for three reasons, each fixed here:
 * - The floor was 3 a month on a rate weighted to the last fortnight, so one
 *   quiet September dropped a steady seller below it right as it ran down.
 *   The rate is now the higher of that and the flat 90-day pace (the caller
 *   passes it), and the floor is 2 a month.
 * - The window was the lead time alone, so a size only showed once it was
 *   already too late to restock. It now opens HEADS_UP_DAYS earlier: a
 *   WARNING while there is still time to order, URGENT inside the lead time.
 * - The warnings only sat on Home. They now go in the Daily Cheese too.
 * Slower ones, retired sizes and one-off wholesale colours are still noise.
 * Stock below zero (a pre-sale) counts as none left. Thinnest first.
 */
export const THIN_MIN_RATE = 2 / 30
export const HEADS_UP_DAYS = 30
export function thinVariants(
  variants: Array<{ id: string; label: string; onHand: number | null; ratePerDay: number; incoming: number }>,
  leadDays: number | null,
): Array<{ id: string; label: string; onHand: number; daysLeft: number; perMonth: number; urgent: boolean }> {
  const lead = leadDays && leadDays > 0 ? leadDays : 30
  return variants
    .filter((v) => v.onHand !== null && v.ratePerDay >= THIN_MIN_RATE)
    .map((v) => {
      const daysLeft = Math.max(0, ((v.onHand as number) + v.incoming) / v.ratePerDay)
      return { id: v.id, label: v.label, onHand: v.onHand as number, daysLeft, perMonth: Math.round(v.ratePerDay * 30), urgent: daysLeft <= lead }
    })
    .filter((v) => v.daysLeft < lead + HEADS_UP_DAYS)
    .sort((a, b) => a.daysLeft - b.daysLeft)
}

/**
 * The pace a size sells at, for thinVariants: the higher of the recent
 * weighted rate and the flat 90-day one, so a quiet fortnight does not hide
 * a steady seller. Pure.
 */
export function shopPace(rows: Array<{ date: Date; unitsSold: number }>, now = Date.now()): number {
  const since = now - 90 * DAY
  const flat = rows.filter((r) => r.date.getTime() >= since && r.date.getTime() < now).reduce((n, r) => n + r.unitsSold, 0) / 90
  return Math.max(ratePerDay(rows, now), flat)
}

/** One line for a note or alert: "Black / 2: 4 left, about 9 a month, out in about 2 weeks". Pure. */
export function thinText(v: { label: string; onHand: number; daysLeft: number; perMonth: number }): string {
  const when = v.daysLeft < 1 ? 'out now' : v.daysLeft < 14 ? `out in about ${Math.round(v.daysLeft)} days` : `out in about ${Math.round(v.daysLeft / 7)} weeks`
  const left = v.onHand < 0 ? `sold out with ${-v.onHand} on pre-order` : v.onHand === 0 ? 'sold out' : `${v.onHand} left`
  return `${v.label}: ${left}, about ${v.perMonth} a month${v.daysLeft < 1 ? '' : `, ${when}`}`
}

/** The alert for a product's thin sizes: what to do, then the lines. Pure. */
export function thinAlert(name: string, thin: Array<{ label: string; onHand: number; daysLeft: number; perMonth: number; urgent: boolean }>): string {
  const lines = thin.slice(0, 4).map(thinText).join('; ')
  const more = thin.length > 4 ? ` (and ${thin.length - 4} more)` : ''
  return thin.some((t) => t.urgent)
    ? `${name} is running out by size: ${lines}${more}. A new run takes longer than that, so decide on a restock now.`
    : `${name} is getting low by size: ${lines}${more}. There is still time to restock if it is ordered in the next few weeks.`
}

/** Weighted mean units per day. Last two weeks count triple, weeks three and four double. */
export function ratePerDay(rows: Array<{ date: Date; unitsSold: number }>, now = Date.now()): number {
  let num = 0
  let den = 0
  for (let d = 0; d < 56; d++) {
    const dayStart = now - (d + 1) * DAY
    const dayEnd = now - d * DAY
    const units = rows
      .filter((r) => r.date.getTime() >= dayStart && r.date.getTime() < dayEnd)
      .reduce((n, r) => n + r.unitsSold, 0)
    const w = d < 14 ? 3 : d < 28 ? 2 : 1
    num += units * w
    den += w
  }
  return den === 0 ? 0 : num / den
}

/**
 * Component.incomingQty is documented in the schema as "Derived from open
 * PurchaseOrderLines — do not set directly." Nothing derived it.
 *
 * Found 18 Sept 2026 chasing a complaint of Brandon's: Mouse had told him hang
 * tags were "genuinely uncounted" while an order for them sat open, and he was
 * right that it should have known. It could not have. Main label and Size label
 * each had 2,000 outstanding on a SENT PO and both read incomingQty 0, so every
 * consumer of that field — this forecast, planComponentKickoff's coverage
 * check, the "N incoming" note in Mouse's own catalogue — has been reading the
 * shelf and calling it the whole picture. The effect is always in the same
 * direction: things already on order look unordered, so Mouse asks for them
 * again.
 *
 * Recomputed wholesale from the open lines rather than adjusted per write:
 * self-healing, and it cannot drift the way an incremental counter does.
 */
export async function deriveIncomingQty(): Promise<number> {
  const [components, openLines] = await Promise.all([
    db.component.findMany({ select: { id: true, incomingQty: true } }),
    db.purchaseOrderLine.findMany({
      where: {
        componentId: { not: null },
        purchaseOrder: { status: { in: ['SENT', 'PARTIALLY_RECEIVED'] } },
      },
      select: { componentId: true, qtyOrdered: true, qtyReceived: true, unit: true, component: { select: { unitOfMeasure: true, purchaseUnit: true, unitsPerPurchaseUnit: true } } },
    }),
  ])

  const outstanding = new Map<string, number>()
  for (const l of openLines) {
    // What is still to come, not what was ordered — a partially received line
    // has already put some of its quantity on the shelf, where onHandQty counts
    // it. Counting the whole line again here would double it.
    // In the component's own unit: six rolls of 500 are 3,000 stickers
    // coming, not six (lib/po-units.ts).
    const left = Math.max(0, Number(l.qtyOrdered) - Number(l.qtyReceived)) * unitsPerLineUnit(l.unit, l.component)
    if (left > 0) outstanding.set(l.componentId!, (outstanding.get(l.componentId!) ?? 0) + left)
  }

  let changed = 0
  for (const c of components) {
    const next = outstanding.get(c.id) ?? 0
    if (Number(c.incomingQty) === next) continue
    await db.component.update({ where: { id: c.id }, data: { incomingQty: next } })
    changed++
  }
  return changed
}

export async function recomputeForecasts() {
  // Before anything reads incomingQty — which this function, and the component
  // cover it computes, both do.
  await deriveIncomingQty()
  // 90 days for the size-by-size pace (shopPace); ratePerDay itself reads only the last 56.
  const since = laMidnight(90)
  const [products, components, sales, movements, openPos, dyeHouses] = await Promise.all([
    db.product.findMany({
      where: { status: { in: ['ACTIVE', 'SAMPLING'] } },
      include: {
        variants: { include: { colorway: true } },
        colorways: true,
        bomLines: { include: { component: { include: { vendor: true } } } },
      },
    }),
    db.component.findMany({ where: { active: true }, include: { vendor: true } }),
    db.salesSnapshot.findMany({ where: { date: { gte: since } } }),
    db.inventoryEvent.findMany({
      where: { createdAt: { gte: since }, type: { in: ['WHOLESALE_SHIPPED', 'GIFTED'] } },
    }),
    // What is already on its way. Until 16 Sept 2026 the product forecast knew
    // only what was on the shelf, so an order placed days ago did nothing to
    // calm it: Cleo Bag Black, Silver, Olive, Chocolate Suede and the Bean Bag
    // all sat under "Order by" in red while every one of them was on an open
    // Lorena PO, two of them due that Friday. The alert was telling her to do
    // the thing she had already done.
    db.purchaseOrder.findMany({
      where: { status: { in: ['SENT', 'PARTIALLY_RECEIVED'] } },
      include: { lines: { include: { productVariant: { select: { productId: true } } } } },
    }),
    // For the dye leg below. Only one exists today (LA Dye Masters) but
    // nothing here assumes that stays true.
    db.vendor.findMany({ where: { role: 'DYE_HOUSE', active: true } }),
  ])
  const dyeLeadDays = Math.max(0, ...dyeHouses.map((v) => v.leadTimeDays ?? 0))
  const dyeHouseMissingLead = dyeHouses.length > 0 && dyeHouses.every((v) => v.leadTimeDays === null)

  const salesByVariant = new Map<string, Array<{ date: Date; unitsSold: number }>>()
  for (const s of sales) {
    const list = salesByVariant.get(s.productVariantId) ?? []
    list.push({ date: s.date, unitsSold: s.unitsSold })
    salesByVariant.set(s.productVariantId, list)
  }
  // The size-by-size check reads shop sales only: one wholesale shipment of a
  // made-to-order colour (Cannellini, Espresso) is not a steady rate of sale.
  const shopRate = new Map<string, number>()
  for (const [id, rows] of salesByVariant) shopRate.set(id, shopPace(rows))
  // Wholesale and gifts are demand too.
  for (const m of movements) {
    if (!m.productVariantId) continue
    const list = salesByVariant.get(m.productVariantId) ?? []
    list.push({ date: m.createdAt, unitsSold: Math.abs(Number(m.deltaQty)) })
    salesByVariant.set(m.productVariantId, list)
  }

  // Outstanding FINISHED GOODS per product, and when the soonest is due.
  //
  // Only two kinds of line count. A line naming a variant is finished goods by
  // definition. A described line with no component, in pieces, on an order
  // raised for a product is finished goods too — that is how "Bean Bag — Red /
  // Petite (new colourway, not yet in Shopify)" registers as coming before
  // anyone sets the variant up.
  //
  // Everything else is explicitly NOT cover. A first pass at this counted any
  // line on an order with a forProduct, which read PO 2361's 700 YARDS of fine
  // rib as 700 Cleo Tees and quietly cleared the tee's order-by alert — the
  // one product genuinely oversold, by a hundred units on Black size 1. A
  // component line is the cloth to make the thing, never the thing. "1 lot" of
  // hair ties is a yield nobody has counted yet, not one hair tie.
  const incoming = new Map<string, { qty: number; due: Date | null }>()
  // The same, per variant, for the size-by-size check (thinVariants).
  const incomingByVariant = new Map<string, number>()
  for (const po of openPos) {
    for (const l of po.lines) {
      const isFinishedGoods =
        l.productVariantId !== null ||
        (l.componentId === null && l.unit.toLowerCase().startsWith('pc'))
      if (!isFinishedGoods) continue
      const pid = l.productVariant?.productId ?? po.forProductId
      if (!pid) continue
      const outstanding = Number(l.qtyOrdered) - Number(l.qtyReceived)
      if (outstanding <= 0) continue
      if (l.productVariantId) incomingByVariant.set(l.productVariantId, (incomingByVariant.get(l.productVariantId) ?? 0) + outstanding)
      const cur = incoming.get(pid) ?? { qty: 0, due: null }
      cur.qty += outstanding
      if (po.expectedAt && (!cur.due || po.expectedAt < cur.due)) cur.due = po.expectedAt
      incoming.set(pid, cur)
    }
  }

  await db.forecastResult.deleteMany({})
  const results: Array<{ kind: 'product' | 'component'; id: string; name: string; note: string; blocked?: string; stockout?: Date; orderBy?: Date; thin?: ReturnType<typeof thinVariants>; thinOnly?: boolean }> = []

  // ── Products ──────────────────────────────────────────────
  const productDemand = new Map<string, number>() // units/day needing production
  // The same per variant, for recipe lines that only one size or colour uses
  // (the size 2 number sticker; the black silk in the Black Bean Bag only).
  const variantRate = new Map<string, number>()
  for (const p of products) {
    for (const v of p.variants) variantRate.set(v.id, ratePerDay(salesByVariant.get(v.id) ?? []))
    const rate = p.variants.reduce((n, v) => n + (variantRate.get(v.id) ?? 0), 0)
    const onHand = p.variants.reduce(
      (n, v) => (v.onHandQty === null ? n : n + Number(v.onHandQty)), 0)
    const anyUnknown = p.variants.some((v) => v.onHandQty === null)

    // Chain: components must arrive, then be made, then — for a colourway
    // that goes to an external dye house rather than being matched in-house
    // — dyed. Colorway.dyeHouseName is the signal (Colorway.inHouseMatch
    // means no external trip); the dye house's own leadTimeDays is a
    // SEPARATE stage on top of the manufacturer's, never inside it — see
    // the vendor's own note. This was a dead stub until 23 Sept 2026:
    // Cleo Tee's order-by date was landing about 3 weeks late for every
    // run that needed dyeing, silently.
    const compLead = Math.max(0, ...p.bomLines.map((b) => b.component.leadTimeDays ?? 0))
    const missingLead = p.bomLines.some((b) => b.component.leadTimeDays === null)
    const needsDyeing = p.colorways.some((c) => c.active && c.dyeHouseName && !c.inHouseMatch)
    const dye = needsDyeing ? dyeLeadDays : 0
    // Size by size first, so a product the pooled forecast cannot judge (a
    // count missing, no production lead time) still warns about a size
    // running out. Champagne Bean Bag, 3 Dec 2026.
    const totalLead = p.productionLeadTimeDays === null ? null : compLead + p.productionLeadTimeDays + dye
    const thin = thinVariants(p.variants.map((v) => ({
      id: v.id,
      label: [v.colorway?.customerName, v.size].filter(Boolean).join(' / ') || 'One size',
      onHand: v.onHandQty === null ? null : Number(v.onHandQty),
      ratePerDay: shopRate.get(v.id) ?? 0,
      incoming: incomingByVariant.get(v.id) ?? 0,
    })), totalLead)

    // Nothing selling lately in the pooled 56-day sense, but a size that
    // sold steadily until it ran out still has to be said (it sells nothing
    // while it is out, which is exactly when it matters).
    if (rate <= 0) {
      if (thin.length) results.push({ kind: 'product', id: p.id, name: p.name, note: '', thin, thinOnly: true })
      continue
    }
    productDemand.set(p.id, rate)

    if (anyUnknown) {
      results.push({ kind: 'product', id: p.id, name: p.name,
        note: `Selling about ${rate.toFixed(1)} a day.`,
        blocked: 'Some variants have no count, so days of cover cannot be worked out.', thin })
      continue
    }

    const onOrder = incoming.get(p.id) ?? { qty: 0, due: null }
    // Pieces kept back for stylist pulls are on the shelf but not for sale
    // (Brandon, 28 Sept 2026: 40 Cleo Tees), so cover runs out when the rest do.
    const reserve = Math.min(p.stylistReserveQty ?? 0, onHand)
    const sellable = onHand - reserve
    const daysLeft = (sellable + onOrder.qty) / rate
    const stockout = new Date(Date.now() + daysLeft * DAY)

    if (p.productionLeadTimeDays === null) {
      results.push({ kind: 'product', id: p.id, name: p.name, stockout,
        note: `About ${(daysLeft / 7).toFixed(1)} weeks of cover at ${rate.toFixed(1)} a day.`,
        blocked: 'No production lead time, so there is no date by which to order.', thin })
      continue
    }
    const orderBy = new Date(stockout.getTime() - totalLead! * DAY)
    results.push({
      kind: 'product', id: p.id, name: p.name, stockout, orderBy, thin,
      note:
        `Selling ${rate.toFixed(1)} a day, ${onHand} on hand` +
        (reserve ? ` (${reserve} of them kept for stylist pulls, so ${sellable} to sell)` : '') +
        (onOrder.qty
          ? ` plus ${onOrder.qty} already on order${onOrder.due ? `, due ${onOrder.due.toISOString().slice(0, 10)}` : ''}`
          : '') +
        ` — about ${(daysLeft / 7).toFixed(1)} weeks. ` +
        `Components take ${compLead}d and production ${p.productionLeadTimeDays}d` +
        (needsDyeing ? ` plus ${dye}d dyeing` : '') +
        `, so start by then.` +
        (missingLead ? ' One component has no lead time, so this may be optimistic.' : '') +
        (needsDyeing && dyeHouseMissingLead ? ' The dye house has no lead time on file, so this may be optimistic.' : '') +
        (thin.length ? ` But by size, these run low before or soon after a new run could land (${totalLead}d): ${thin.slice(0, 4).map(thinText).join('; ')}.` : ''),
    })
  }

  // ── Components ────────────────────────────────────────────
  // Shipping supplies: what shipping actually used, from the nightly packing
  // deduction (lib/packing.ts), not the recipe. The two would count the same
  // boxes and newsprint twice, and mailers, envelopes and tape are on no recipe.
  const { packingRates } = await import('@/lib/packing')
  const packed = await packingRates().catch(() => new Map<string, number>())
  for (const c of components) {
    const usedIn = packed.has(c.id) ? [] : products.filter((p) => p.bomLines.some((b) => b.componentId === c.id))
    let perDay = packed.get(c.id) ?? 0
    // Products that are selling and use this, with no quantity per unit on
    // file (0 means unknown). Leaving them out used to make the rate quietly
    // too low: on 24 Sept 2026 only the Story Dress counted toward size
    // labels, the Cleo Tee sat at 0, and the calendar said to reorder in the
    // year 2162. A date built on part of the usage is worse than no date.
    const unknownQty: string[] = []
    for (const p of usedIn) {
      // One component can have several lines on a product, one per size or
      // colour (the Bean Bag: 3.44 sq ft Petite, 4.48 sq ft Medium). Each
      // counts only the variants it fits.
      for (const line of p.bomLines.filter((b) => b.componentId === c.id)) {
        const qty = Number(line.qtyPerUnit)
        if (qty === 0) {
          if ((productDemand.get(p.id) ?? 0) > 0 && !unknownQty.includes(p.name)) unknownQty.push(p.name)
          continue
        }
        perDay += (line.size || line.colorway
          ? p.variants.filter((v) => lineFits(line, v)).reduce((n, v) => n + (variantRate.get(v.id) ?? 0), 0)
          : (productDemand.get(p.id) ?? 0)) * qty
      }
    }
    // Nothing known at all: no rate, no date, nothing misleading — as before.
    if (perDay <= 0) continue
    if (unknownQty.length) {
      results.push({
        kind: 'component', id: c.id, name: c.name,
        note: `Usage known only in part: about ${perDay.toFixed(1)} ${c.unitOfMeasure} a day, not counting ${unknownQty.join(', ')}.`,
        blocked: `${unknownQty.join(', ')} ${unknownQty.length === 1 ? 'uses' : 'use'} it and ${unknownQty.length === 1 ? 'is' : 'are'} selling, but how many per unit is not on file, so any date would be too late.`,
      })
      continue
    }

    const available = Number(c.onHandQty) + Number(c.incomingQty)
    if (!c.stockedInStudio) {
      // Bought per run: what matters is whether what is already at the makers
      // plus what is on order covers the horizon. What sits at a vendor counts
      // (Brandon, 2 Oct 2026: "even with surplus"); until then only the order did.
      const needed = perDay * HORIZON_DAYS
      results.push({
        kind: 'component', id: c.id, name: c.name,
        note:
          `A ${HORIZON_DAYS}-day run needs about ${Math.ceil(needed)} ${c.unitOfMeasure}. ` +
          `${Number(c.onHandQty)} on hand at the makers, ${Number(c.incomingQty)} on order.` +
          (available < needed ? ' That is short.' : ' Covered.'),
      })
      continue
    }

    const daysLeft = available / perDay
    const stockout = new Date(Date.now() + daysLeft * DAY)
    if (c.leadTimeDays === null) {
      results.push({ kind: 'component', id: c.id, name: c.name, stockout,
        note: `Using about ${perDay.toFixed(1)} ${c.unitOfMeasure} a day, ${available} available.`,
        blocked: `No lead time for ${c.vendor?.name ?? 'this supplier'}, so there is no date by which to order.` })
      continue
    }
    const orderBy = new Date(stockout.getTime() - c.leadTimeDays * DAY)
    results.push({
      kind: 'component', id: c.id, name: c.name, stockout, orderBy,
      note: `Using ${perDay.toFixed(1)} ${c.unitOfMeasure} a day, ${available} available — about ${(daysLeft / 7).toFixed(1)} weeks. Lead time ${c.leadTimeDays}d.`,
    })
  }

  for (const r of results) {
    if (r.thinOnly) continue
    await db.forecastResult.create({
      data: {
        productId: r.kind === 'product' ? r.id : null,
        componentId: r.kind === 'component' ? r.id : null,
        projectedStockoutDate: r.stockout ?? null,
        recommendedOrderDate: r.orderBy ?? null,
        note: r.note,
        blockedReason: r.blocked ?? null,
      },
    })
  }
  return results
}

/**
 * Recompute forecasts and bring the alert table into line with them.
 *
 * This used to live only in the nightly cron, so a fact that changed mid-day —
 * a PO sent, a run started, a count corrected — left the forecast and every
 * alert built on it stale until the next run. Cleo, 17 Sept 2026, looking at
 * an "Order Cleo Tee by 2026-08-25" alert hours after the order had actually
 * gone out: "it's still acting like a dumbo." The order-by alert was pinned
 * to whatever was true when it was first raised, sometimes weeks ago — the
 * SAME staleness already fixed once for the alert's own MESSAGE TEXT (16 Sept:
 * an alert refreshed its wording on every pass but never re-asked whether it
 * was still true until the cron's next run). Fixed the same way, moved earlier:
 * lib/mouse/agent.ts calls this once per chat turn that wrote something
 * forecast-relevant, so a correction is reflected before the next page load
 * instead of sitting wrong for up to a day.
 *
 * Idempotent and safe to call often: alerts dedupe on their key, a snoozed one
 * stays snoozed, and nothing here sends anything or costs money.
 */
export async function refreshForecastsAndAlerts(): Promise<{
  computed: number
  raised: number
  refreshed: number
  snoozed: number
  cleared: number
  calendar: { removed: number; created: number }
}> {
  const results = await recomputeForecasts()

  const soon = new Date(Date.now() + 7 * 864e5)
  const forecasts = await db.forecastResult.findMany({ include: { product: true, component: true } })
  let raised = 0
  let refreshed = 0
  let snoozedCount = 0
  const live = new Set<string>()

  const snoozeSince = new Date(Date.now() - 7 * 864e5)
  const snoozed = new Set(
    (await db.alert.findMany({
      where: { resolved: true, resolvedAt: { gte: snoozeSince } },
      select: { dedupeKey: true },
    })).map((a) => a.dedupeKey),
  )

  const raise = async (key: string, severity: 'WARNING' | 'URGENT', message: string) => {
    live.add(key)
    if (snoozed.has(key)) { snoozedCount++; return }
    try {
      await db.alert.create({ data: { dedupeKey: key, severity, message } })
      raised++
    } catch {
      await db.alert.updateMany({ where: { dedupeKey: key, resolved: false }, data: { severity, message } })
      refreshed++
    }
  }

  // A size or colour running out while the product as a whole looks fine,
  // raised a month before it is too late to restock (HEADS_UP_DAYS), URGENT
  // once inside the lead time.
  for (const r of results) {
    if (r.kind !== 'product' || !r.thin?.length) continue
    await raise(`thin:${r.id}`, r.thin.some((t) => t.urgent) ? 'URGENT' : 'WARNING', thinAlert(r.name, r.thin))
  }

  for (const f of forecasts) {
    const name = f.product?.name ?? f.component?.name ?? 'something'
    if (f.blockedReason) {
      await raise(`blocked:${f.productId ?? f.componentId}`, 'WARNING', `Can't forecast ${name} — ${f.blockedReason}`)
    } else if (f.recommendedOrderDate && f.recommendedOrderDate <= soon) {
      await raise(`order:${f.productId ?? f.componentId}`, 'URGENT',
        `Order ${name} by ${f.recommendedOrderDate.toISOString().slice(0, 10)}. ${f.note ?? ''}`.trim())
    }
  }

  const negativeVariants = await db.productVariant.findMany({
    where: { onHandQty: { lt: 0 } },
    include: { product: true, colorway: true },
  })
  for (const v of negativeVariants) {
    const label = [v.product.name, v.colorway?.customerName, v.size].filter(Boolean).join(' / ')
    await raise(`negative:${v.id}`, 'URGENT', `${label} is at ${v.onHandQty} — oversold.`)
    live.add(`negative:${v.id}`)
  }

  const cleared = await db.alert.updateMany({
    where: {
      resolved: false,
      dedupeKey: { notIn: [...live] },
      OR: [
        { dedupeKey: { startsWith: 'blocked:' } },
        { dedupeKey: { startsWith: 'order:' } },
        { dedupeKey: { startsWith: 'negative:' } },
        { dedupeKey: { startsWith: 'thin:' } },
      ],
    },
    data: { resolved: true, resolvedAt: new Date() },
  })

  const calendar = await syncOrderByCalendar()

  return { computed: results.length, raised, refreshed, snoozed: snoozedCount, cleared: cleared.count, calendar }
}

/**
 * Keep exactly one "Order X" calendar entry per forecast, at its current
 * date — see lib/order-by-calendar.ts for why this used to pile up. Runs
 * wherever the forecast is refreshed, so a date that moves mid-day moves on
 * the calendar too instead of waiting for tonight.
 */
export async function syncOrderByCalendar(): Promise<{ removed: number; created: number }> {
  const today = laMidnight(0)
  const [forecasts, existing] = await Promise.all([
    db.forecastResult.findMany({
      where: { recommendedOrderDate: { not: null } },
      include: { product: true, component: true },
    }),
    db.calendarEvent.findMany({
      where: { source: 'STUDIO_MOUSE', type: 'ORDER_BY', date: { gte: today } },
      select: { id: true, title: true, date: true },
    }),
  ])

  const wanted = forecasts.map((f) => ({
    title: `Order ${f.product?.name ?? f.component?.name ?? 'something'}`,
    date: f.recommendedOrderDate!,
    productId: f.productId,
    notes: f.note,
  }))
  const { remove, create } = planOrderByCalendar(wanted, existing, today)

  if (remove.length) await db.calendarEvent.deleteMany({ where: { id: { in: remove } } })
  for (const w of create) {
    await db.calendarEvent.create({
      data: { title: w.title, date: w.date, productId: w.productId, notes: w.notes, type: 'ORDER_BY', source: 'STUDIO_MOUSE' },
    })
  }
  return { removed: remove.length, created: create.length }
}
