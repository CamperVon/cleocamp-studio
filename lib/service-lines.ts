import type { SaleLine } from '@/lib/live-sale'

/**
 * Charges for work, not goods, on a customer invoice (Jane, 14 Dec 2026: a
 * $75 custom tee dye could not be invoiced, because an invoice took only
 * catalogue sizes, and standing a real one in would take stock that never
 * moved). Each line is the words and price the person gave; nothing is
 * guessed. Pure.
 */
export function serviceLines(raw: unknown): { ok: true; lines: SaleLine[] } | { ok: false; reason: string } {
  if (raw == null) return { ok: true, lines: [] }
  if (!Array.isArray(raw)) return { ok: false, reason: 'serviceItems is a list of { description, price }.' }
  const lines: SaleLine[] = []
  for (const r of raw as Array<{ description?: unknown; price?: unknown; quantity?: unknown }>) {
    const label = String(r?.description ?? '').trim()
    if (!label) return { ok: false, reason: 'A service line needs words for the invoice. Ask what to call it.' }
    const price = Number(r?.price)
    if (r?.price == null || !Number.isFinite(price) || price <= 0) return { ok: false, reason: `"${label}" needs the price the person named. Ask for it; never set one.` }
    const quantity = Math.max(1, Math.round(Number(r?.quantity ?? 1)) || 1)
    lines.push({ shopifyVariantId: '', label, quantity, priceOverride: Math.round(price * 100) / 100, noStock: true, service: true, note: null })
  }
  return { ok: true, lines }
}
