import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { isConfigured, shopifyGraphQL } from '@/lib/integrations/shopify'
import { shopifyLiveStock } from '@/lib/mcp/live-stock'
import { SUPPORT_FROM, SUPPORT_REPLY_TO } from '@/lib/support/reply'

/**
 * "Notify me when it's back" for a sold-out size (Brandon, 16 Dec 2026:
 * "can we place a waitlist / notify me on certain items when the sell out
 * (like the sweater)?", then "can you build w/o a 3rd party app").
 *
 * The product page posts an email and a variant id to /api/restock, which
 * anyone on the internet can call. So:
 *  - nothing is sent at signup (the form cannot be used to mail someone);
 *  - the variant must be a real, active Shopify listing, read from Shopify;
 *  - the email to shoppers is fixed text filled in by code, never a model;
 *  - it goes only when a person taps "Email them" on Support, and only when
 *    Shopify's live count for that size is above zero at the tap.
 * Each row is claimed before its email goes, so a double tap sends once.
 */

/** Shopper-facing origins allowed to post the form. */
export const RESTOCK_ORIGINS = ['https://cleocamp.com', 'https://www.cleocamp.com', 'https://cleocamp.myshopify.com']

/** Lower-cased email, or null if it does not look like one. Pure. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const e = raw.trim().toLowerCase()
  if (e.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/.test(e)) return null
  return e
}

/** "gid://shopify/ProductVariant/123" or "123" → "123"; anything else null. Pure. */
export function cleanVariantId(raw: unknown): string | null {
  const s = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : ''
  const m = /^(?:gid:\/\/shopify\/ProductVariant\/)?(\d{1,20})$/.exec(s)
  return m ? m[1] : null
}

/** The product page opened on that size. Pure. */
export function variantUrl(productUrl: string | null, variantId: string): string {
  const base = productUrl || 'https://cleocamp.com'
  return productUrl ? `${base}${base.includes('?') ? '&' : '?'}variant=${variantId}` : base
}

/** The one email a shopper gets. Fixed words; only the names and link are filled in. Pure. */
export function restockEmail(r: { productTitle: string; variantTitle: string; productUrl: string | null; shopifyVariantId: string }) {
  const what = r.variantTitle && r.variantTitle !== 'Default Title' ? `${r.productTitle} in ${r.variantTitle}` : r.productTitle
  return {
    subject: `Back in stock: ${what}`,
    text: [
      'Hi,',
      '',
      `You asked us to let you know when the ${what} came back. It's back in stock now:`,
      '',
      variantUrl(r.productUrl, r.shopifyVariantId),
      '',
      "This is the only email you'll get about it.",
      '',
      'Kindly,',
      'Cleo Studio',
    ].join('\n'),
  }
}

/** More than this many new signups in an hour, store-wide, is someone filling the form by script. */
export const HOURLY_CAP = 300
/** One shopper waiting on more sizes than this at once is not a shopper. */
export const PER_EMAIL_CAP = 20

const VARIANT_QUERY = `query($id: ID!) { productVariant(id: $id) { id title product { id title status onlineStoreUrl } } }`

type VariantRead = { productVariant: { id: string; title: string; product: { id: string; title: string; status: string; onlineStoreUrl: string | null } } | null }

export type SignupResult = { ok: true } | { ok: false; error: string; status: number }

/** A shopper's signup from the product page. */
export async function signUp(input: { email: unknown; variantId: unknown }): Promise<SignupResult> {
  const email = cleanEmail(input.email)
  if (!email) return { ok: false, error: 'Please enter a valid email address.', status: 400 }
  const variantId = cleanVariantId(input.variantId)
  if (!variantId) return { ok: false, error: 'Please choose a size first.', status: 400 }
  if (!isConfigured()) return { ok: false, error: 'Sorry, that did not go through. Please try again later.', status: 503 }

  const [recent, mine] = await Promise.all([
    db.restockRequest.count({ where: { createdAt: { gte: new Date(Date.now() - 3600_000) } } }),
    db.restockRequest.count({ where: { email, notifiedAt: null, cancelledAt: null } }),
  ])
  if (recent >= HOURLY_CAP || mine >= PER_EMAIL_CAP) return { ok: false, error: 'Sorry, that did not go through. Please try again later.', status: 429 }

  const d = await shopifyGraphQL<VariantRead>(VARIANT_QUERY, { id: `gid://shopify/ProductVariant/${variantId}` })
  const v = d.productVariant
  if (!v || v.product.status !== 'ACTIVE') return { ok: false, error: 'That item is not available.', status: 404 }

  const data = {
    shopifyProductId: v.product.id.split('/').pop()!,
    productTitle: v.product.title,
    variantTitle: v.title,
    productUrl: v.product.onlineStoreUrl,
  }
  // Signing up again after an earlier email (or after a person removed it)
  // puts them back on the list.
  await db.restockRequest.upsert({
    where: { email_shopifyVariantId: { email, shopifyVariantId: variantId } },
    create: { email, shopifyVariantId: variantId, ...data },
    update: { ...data, notifiedAt: null, notifiedById: null, cancelledAt: null },
  })
  return { ok: true }
}

export type WaitingGroup = {
  shopifyVariantId: string
  productTitle: string
  variantTitle: string
  productUrl: string | null
  people: Array<{ id: string; email: string; since: string }>
  /** Shopify's live count; null when Shopify did not answer. */
  stock: number | null
}

/** Everyone still waiting, by size, with Shopify's live count. Back-in-stock sizes first. */
export async function waitingList(): Promise<{ groups: WaitingGroup[]; stockKnown: boolean }> {
  const rows = await db.restockRequest.findMany({ where: { notifiedAt: null, cancelledAt: null }, orderBy: { createdAt: 'asc' } })
  const by = new Map<string, WaitingGroup>()
  for (const r of rows) {
    const g = by.get(r.shopifyVariantId) ?? { shopifyVariantId: r.shopifyVariantId, productTitle: r.productTitle, variantTitle: r.variantTitle, productUrl: r.productUrl, people: [], stock: null }
    g.people.push({ id: r.id, email: r.email, since: r.createdAt.toISOString() })
    by.set(r.shopifyVariantId, g)
  }
  const groups = [...by.values()]
  let stockKnown = true
  try {
    const live = await shopifyLiveStock(groups.map((g) => g.shopifyVariantId))
    for (const g of groups) g.stock = live.get(g.shopifyVariantId) ?? null
  } catch {
    stockKnown = false
  }
  groups.sort((a, b) => Number((b.stock ?? 0) > 0) - Number((a.stock ?? 0) > 0) || a.productTitle.localeCompare(b.productTitle) || a.variantTitle.localeCompare(b.variantTitle))
  return { groups, stockKnown }
}

export type NotifyResult = { ok: true; sent: number; failed: number } | { ok: false; error: string }

/** A person's tap: email everyone waiting on this size, once each, only if Shopify shows it in stock now. */
export async function notifyWaiting(shopifyVariantId: string, personId: string | null): Promise<NotifyResult> {
  const id = cleanVariantId(shopifyVariantId)
  if (!id) return { ok: false, error: 'Unknown size.' }
  let stock: number | undefined
  try {
    stock = (await shopifyLiveStock([id])).get(id)
  } catch {
    return { ok: false, error: "Shopify didn't answer, so nothing was sent. Try again in a minute." }
  }
  if (!stock || stock <= 0) return { ok: false, error: 'Shopify shows this size at 0, so nothing was sent.' }

  const rows = await db.restockRequest.findMany({ where: { shopifyVariantId: id, notifiedAt: null, cancelledAt: null } })
  let sent = 0
  let failed = 0
  for (const r of rows) {
    // Claim first: a second tap, or one racing this, finds nothing to send.
    const claimed = await db.restockRequest.updateMany({ where: { id: r.id, notifiedAt: null, cancelledAt: null }, data: { notifiedAt: new Date(), notifiedById: personId } })
    if (!claimed.count) continue
    const { subject, text } = restockEmail(r)
    const res = await sendEmail({ from: SUPPORT_FROM, replyTo: SUPPORT_REPLY_TO, to: [r.email], subject, text }).catch(() => ({ sent: false as const }))
    if (!res.sent) {
      failed++
      await db.restockRequest.update({ where: { id: r.id }, data: { notifiedAt: null, notifiedById: null } })
    } else {
      sent++
    }
  }
  return { ok: true, sent, failed }
}

/** Take one person off the list (a person's tap). */
export async function removeWaiting(id: string): Promise<void> {
  await db.restockRequest.updateMany({ where: { id, notifiedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } })
}
