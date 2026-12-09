/**
 * What tick_off_po refuses (9 Dec 2026): marking a PO received without
 * adding stock, for a delivery counted before its receipt was logged. Every
 * item needs one target and a quantity, must be an open line on the PO, and
 * cannot exceed what the PO still owes; any problem ticks off nothing. Pure.
 */
export type TickItem = { productVariantId?: string; componentId?: string; qty?: number }

/** Without `owed`, only the shape of the request is checked (before any look-up). */
export function tickOffProblems(po: string, items: TickItem[], owed?: Array<number | null>): string[] {
  if (!po || !items.length) return ['Name the PO and what arrived on it.']
  const shape = items.find((x) => !(typeof x.qty === 'number' && x.qty > 0) || !!x.productVariantId === !!x.componentId)
  if (shape) return ['Each item needs exactly one of productVariantId or componentId, and a quantity above 0.']
  if (!owed) return []
  return items.flatMap((x, k) => {
    const id = x.productVariantId ?? x.componentId
    if (owed[k] === null || owed[k] === undefined) return [`${id} is not an open line on PO ${po}.`]
    return x.qty! > owed[k]! ? [`${id}: PO ${po} only owes ${owed[k]}, not ${x.qty}.`] : []
  })
}
