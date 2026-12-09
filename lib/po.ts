import type { Component, ProductVariant, Product, Colorway } from '@/generated/prisma/client'

/** An unpriced line is unknown, never free. Round per line to whole cents. */
export function poLineAmount(qty: number, unitCostCents: number | null): number | null {
  return unitCostCents === null ? null : Math.round(qty * unitCostCents)
}

export function poAmounts(lines: Array<{ qtyOrdered: unknown; unitCostCents: number | null }>) {
  const amounts = lines.map(l => poLineAmount(Number(l.qtyOrdered), l.unitCostCents))
  return { knownCents: amounts.reduce<number>((sum, n) => sum + (n ?? 0), 0), incomplete: amounts.some(n => n === null) }
}

/**
 * Total quantity, grouped by unit rather than blindly summed. Brandon, 11
 * Sept: "I need total units at the bottom of these POs as well. Not just
 * total price." Every real PO on file so far orders in one unit throughout
 * — all "pcs", or all "yards" — but nothing enforces that, and 50 yards of
 * fabric plus 200 buttons is not "250" of anything. One line per unit
 * reads correctly either way: the common case prints exactly like a single
 * total ("2,230 pcs"), and a mixed order still says something true instead
 * of something wrong.
 */
export function poUnitTotals(lines: Array<{ qtyOrdered: unknown; unit: string }>): Array<{ unit: string; qty: number }> {
  const byUnit = new Map<string, number>()
  for (const l of lines) byUnit.set(l.unit, (byUnit.get(l.unit) ?? 0) + Number(l.qtyOrdered))
  return [...byUnit.entries()].map(([unit, qty]) => ({ unit, qty }))
}

/**
 * A purchase order line names either a component or a finished-goods variant
 * — see the comment on PurchaseOrderLine in schema.prisma. Every place that
 * summarises a line (the finances list, in-flight rows, the home page, the
 * nightly digest) needs to handle both, so it lives here once rather than
 * six times slightly differently.
 */
export function poLineLabel(l: {
  component: Component | null
  productVariant: (ProductVariant & { product: Product; colorway: Colorway | null }) | null
  description?: string | null
}): string {
  if (l.component) return l.component.name
  const v = l.productVariant
  // Not every line points at a catalogue row, and it should not have to. A
  // purchase order is often how a new thing first exists — a colour nobody
  // has dyed, a size nobody has cut. Those lines carry their own text.
  if (!v) return l.description || 'unknown item'
  // A catalogue line's own wording, when someone set it, is what it says
  // (13 Oct 2026: "Boy Belt / Small (90)" on PO 2403 was saved, reported as
  // updated, and printed nowhere). Same rule as a component's supplier wording.
  if (l.description?.trim()) return l.description.trim()
  return [v.product.name, v.colorway?.customerName, v.size].filter(Boolean).join(' / ')
}

/**
 * A PO price in the order's own currency. Every PO printed "$" until 23 Sept
 * 2026, whatever it was priced in — belts from Italy went out at "$35" when
 * the price was €35.
 */
export function poMoney(cents: number, currency: string = 'USD'): string {
  const symbol = currency === 'EUR' ? '\u20ac' : currency === 'GBP' ? '\u00a3' : currency === 'USD' ? '$' : `${currency} `
  return symbol + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Where a size sits in a run: XS, S, M, L, XL, then numbered sizes in order,
 * one size last. Anything unrecognised sorts after the known sizes, in the
 * order it was entered.
 */
export function sizeRank(size: string | null | undefined): number {
  const s = (size ?? '').trim().toLowerCase().replace(/[\s.-]+/g, ' ')
  if (!s) return 1000
  const named: Record<string, number> = {
    'xxs': 0, 'extra extra small': 0, 'xs': 1, 'extra small': 1, 's': 2, 'sm': 2, 'small': 2, 'm': 3, 'md': 3, 'medium': 3,
    'l': 4, 'lg': 4, 'large': 4, 'xl': 5, 'extra large': 5, 'xxl': 6, 'pt': 10, 'petite': 10, 'os': 900, 'one size': 900,
  }
  if (s in named) return named[s]
  if (s === '00') return 99
  if (/^\d+(\.\d+)?$/.test(s)) return 100 + Number(s)
  return 1000
}

type SortableLine = {
  productVariant?: { productId: string; colorwayId: string | null; size?: string | null } | null
  snapProductName?: string | null
  snapColorway?: string | null
  snapSize?: string | null
}

/**
 * Every line of one colour together, smallest size first (Brandon, 9 Dec
 * 2026: "all the colors should be together. not just in this PO but in all
 * POs"). PO 2427 printed Brown Small, Brown Large, then Black, then White,
 * and three new White sizes added later landed wherever their row ids put
 * them. A colour is a product and its colourway, so "Boy Belt - Black" and
 * "Boy Belt - White" are two groups even with no colourway set. Colours keep
 * the order they first appear in; lines that are not a catalogue variant
 * (components, written-out descriptions) stay where they were among them.
 * Pure: returns a new array.
 */
export function sortPoLines<T extends SortableLine>(lines: T[]): T[] {
  const key = (l: T, i: number) => {
    const v = l.productVariant
    if (v) return `v:${v.productId}|${v.colorwayId ?? ''}`
    if (l.snapProductName) return `s:${l.snapProductName}|${l.snapColorway ?? ''}`
    return `line:${i}`
  }
  const first = new Map<string, number>()
  const rows = lines.map((l, i) => {
    const k = key(l, i)
    if (!first.has(k)) first.set(k, i)
    return { l, i, group: first.get(k)!, rank: sizeRank(l.snapSize ?? l.productVariant?.size) }
  })
  return rows.sort((a, b) => a.group - b.group || a.rank - b.rank || a.i - b.i).map((r) => r.l)
}
