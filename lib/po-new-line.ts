/**
 * A line added to an existing purchase order (2 Dec 2026). Until then lines
 * could only be changed, so Brandon's "add 2 L/XL Tutus per colour to PO
 * 2423" became a new PO 2424 superseding it: a number the vendor did not
 * hold, and the recorded deposit left on a cancelled order. A line names one
 * thing, exactly as on a new order: a component, a catalogue variant, or a
 * description for something the catalogue does not hold yet. Pure.
 */
export type NewPoLineInput = {
  componentId?: string; productVariantId?: string; description?: string; descriptionAlt?: string
  qty?: number; unit?: string; unitAlt?: string; unitCostCents?: number
}

export function newPoLineProblem(l: NewPoLineInput, n: number): string | null {
  const named = [l.componentId, l.productVariantId, l.description].filter(Boolean).length
  if (named !== 1) return `New line ${n} names ${named === 0 ? 'nothing' : `${named} things`}: give exactly one of componentId, productVariantId or description.`
  if (typeof l.qty !== 'number' || !(l.qty > 0)) return `New line ${n} needs a quantity above 0.`
  if (!l.unit?.trim()) return `New line ${n} needs a unit (pcs, yd, skins).`
  return null
}

/** The row to create. A component line falls back to the component's own cost; a finished unit never does. Pure. */
export function newPoLineData(l: NewPoLineInput, componentCostCents: number | null) {
  if (l.componentId) {
    return { componentId: l.componentId, qtyOrdered: String(l.qty), unit: l.unit!.trim(), unitAlt: l.unitAlt ?? null, unitCostCents: l.unitCostCents ?? componentCostCents ?? null }
  }
  return {
    productVariantId: l.productVariantId ?? null,
    description: l.productVariantId ? null : l.description!,
    descriptionAlt: l.productVariantId ? null : (l.descriptionAlt ?? null),
    qtyOrdered: String(l.qty), unit: l.unit!.trim(), unitAlt: l.unitAlt ?? null,
    unitCostCents: l.unitCostCents ?? null,
  }
}
