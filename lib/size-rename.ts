/**
 * Size-specific materials lines that would collide once sizes are renamed:
 * the same component and colour already has a line under the new name.
 * Renaming would break the one-line-per-component-size-colour rule, so the
 * whole rename is refused instead. Pure.
 */
export function bomRenameClashes(
  lines: Array<{ componentId: string; size: string | null; colorway: string | null }>,
  renames: Array<{ from: string; to: string }>,
): string[] {
  const out: string[] = []
  for (const { from, to } of renames) {
    for (const l of lines.filter((x) => x.size === from)) {
      if (lines.some((o) => o.size === to && o.componentId === l.componentId && o.colorway === l.colorway)) {
        out.push(`a line for the same material in size "${to}"${l.colorway ? ` (${l.colorway})` : ''}`)
      }
    }
  }
  return [...new Set(out)]
}

/**
 * Why a variant cannot be removed, or null when it can: only one that nothing
 * has ever touched. Not on Shopify, no stock, no ledger entry, no order or
 * run line, no count, no stylist loan. Anything else has a history and stays.
 * Pure.
 */
export function variantRemovalProblem(v: {
  label: string
  shopifyVariantId: string | null
  onHandQty: number | null
  counts: { events: number; poLines: number; runLines: number; snapshots: number; stylistStock: number }
}): string | null {
  if (v.shopifyVariantId) return `${v.label} is on Shopify; delete it with edit_shopify_listing (delete_variants), which removes it here too.`
  if (v.onHandQty) return `${v.label} has ${v.onHandQty} in stock.`
  const used = Object.entries(v.counts).filter(([, n]) => n > 0).map(([k]) => ({ events: 'stock entries', poLines: 'purchase order lines', runLines: 'production run lines', snapshots: 'sales snapshots', stylistStock: 'stylist pulls' } as Record<string, string>)[k])
  if (used.length) return `${v.label} has ${used.join(', ')} pointing at it.`
  return null
}
