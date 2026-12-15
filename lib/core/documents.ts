import type { Db as FullDb } from '@/lib/core/read'

type Db = Pick<FullDb, 'purchaseOrder' | 'storedFile'>

/**
 * The documents Mouse makes, for an outside client (15 Dec 2026): a purchase
 * order as the vendor receives it, so an agent that drafted one can check it
 * reads right in both languages before anyone sends it, and any kept file.
 * The PDF is drawn by the same code as the app's own "PDF" button.
 */

export class DocumentError extends Error {
  constructor(public status: 403 | 404, public code: string, message: string) { super(message) }
}

const LANGS: Record<string, string> = { en: 'English', es: 'Spanish', it: 'Italian', en_es: 'English and Spanish side by side', en_it: 'English and Italian side by side', both: 'English and Spanish side by side' }

/** What prints on a PO, in each language it prints in, without the PDF. */
export async function purchaseOrderPrinted(db: Db, poNumber: string) {
  const n = poNumber.trim().replace(/^(?:PO\s*#?|#)\s*/i, '')
  const po = await db.purchaseOrder.findUnique({
    where: { poNumber: n },
    select: {
      id: true, poNumber: true, status: true, version: true, language: true, currency: true, orderedAt: true, expectedAt: true, deliverTo: true,
      paymentTerms: true, paymentTermsAlt: true, depositPercent: true, depositPaidAt: true, netDaysAfterDelivery: true, notes: true, notesAlt: true,
      vendor: { select: { id: true, name: true } }, forProduct: { select: { name: true } },
      lines: {
        orderBy: { id: 'asc' },
        select: {
          description: true, descriptionAlt: true, qtyOrdered: true, qtyReceived: true, unit: true, unitAlt: true, unitCostCents: true,
          snapProductName: true, snapColorway: true, snapSize: true,
          component: { select: { name: true } }, productVariant: { select: { sku: true, newSku: true, size: true, productId: true, colorwayId: true, product: { select: { name: true } }, colorway: { select: { customerName: true } } } },
        },
      },
    },
  })
  if (!po) throw new DocumentError(404, 'not_found', `No purchase order ${n}.`)
  const { sortPoLines } = await import('@/lib/po')
  // In the order the document prints them: one colour at a time, sizes in order.
  const lines = sortPoLines(po.lines).map((l, i) => {
    const qty = Number(l.qtyOrdered)
    const name = l.description ?? (l.productVariant ? [l.productVariant.product.name, l.productVariant.colorway?.customerName, l.productVariant.size].filter(Boolean).join(' / ') : l.component?.name ?? '')
    // Only words someone typed for this order need a second language; a catalogue name prints as it is.
    const ownWords = l.description != null || (!l.productVariant && !l.component)
    return {
      own_words: ownWords, line: i + 1, item: name, item_second_language: l.descriptionAlt, sku: l.productVariant ? (l.productVariant.newSku ?? l.productVariant.sku ?? null) : null, qty, unit: l.unit, unit_second_language: l.unitAlt,
      unit_cost_cents: l.unitCostCents, line_total_cents: l.unitCostCents == null ? null : Math.round(qty * l.unitCostCents), received: Number(l.qtyReceived),
    }
  })
  const total = lines.every((l) => l.line_total_cents != null) ? lines.reduce((s, l) => s + (l.line_total_cents ?? 0), 0) : null
  const deposit = total != null && po.depositPercent != null ? Math.round(total * po.depositPercent / 100) : null
  const bilingual = ['en_es', 'en_it', 'both'].includes(po.language)
  return {
    po_number: po.poNumber, id: po.id, status: po.status, version: po.version, vendor: po.vendor, for_product: po.forProduct?.name ?? null,
    language: po.language, language_reads: LANGS[po.language] ?? po.language, currency: po.currency,
    ordered_at: po.orderedAt, expected_at: po.expectedAt, deliver_to: po.deliverTo,
    payment_terms: po.paymentTerms, payment_terms_second_language: po.paymentTermsAlt,
    deposit_percent: po.depositPercent, deposit_cents: deposit, balance_cents: total != null && deposit != null ? total - deposit : null, deposit_paid_at: po.depositPaidAt,
    net_days_after_delivery: po.netDaysAfterDelivery, notes: po.notes, notes_second_language: po.notesAlt,
    lines, total_cents: total,
    // A bilingual order whose own words are missing their second language prints them once, in English only.
    missing_second_language: bilingual ? [
      ...(po.notes && !po.notesAlt ? ['notes'] : []), ...(po.paymentTerms && !po.paymentTermsAlt ? ['payment terms'] : []),
      ...lines.filter((l) => l.own_words && l.item && !l.item_second_language).map((l) => `line ${l.line} description`),
      ...lines.filter((l) => !l.unit_second_language).map((l) => `line ${l.line} unit`),
    ] : [],
  }
}

export async function purchaseOrderPdf(poNumber: string): Promise<Buffer | null> {
  const { renderPurchaseOrderPdf } = await import('@/lib/po-pdf')
  return renderPurchaseOrderPdf(poNumber.trim().replace(/^(?:PO\s*#?|#)\s*/i, ''))
}

/** A kept file's bytes, or its link. */
export async function keptFile(db: Db, id: string) {
  const f = await db.storedFile.findUnique({ where: { id }, select: { id: true, title: true, filename: true, mediaType: true, data: true, url: true, notes: true } })
  if (!f) throw new DocumentError(404, 'not_found', `No kept file ${id}.`)
  return f
}
