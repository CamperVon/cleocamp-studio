/**
 * Shared body of the Shopify pull, used by both the nightly cron and the
 * one-off `npm run sync:shopify` script. Shopify is the master for finished
 * goods, so this is a one-way read: nothing here writes back.
 *
 * Variants are matched on shopifyVariantId; anything Shopify has that we
 * don't is reported rather than silently invented — a new variant usually
 * means Cleo added a colourway and Studio Mouse should ask about its bill of
 * materials rather than guess.
 */
import type { PrismaClient } from '@/generated/prisma/client'
import { fetchAllVariants, fetchLocations, fetchSoldLines, keptOutOfApp } from './shopify'

/**
 * Shopify variant ids that sold before a listing was rebuilt, and the id that
 * replaced each. The Black and White Cleo Tees were relisted in May 2026; the
 * old ids carried every sale from April into June (201 tees), and with nothing
 * matching them those sales never reached the sales history, so Mouse counted
 * 1,525 tees for the year when Shopify said 1,826 (29 Sept 2026). Old sales
 * now count against the size they always were.
 */
export const LEGACY_VARIANT_IDS: Record<string, string> = {
  '46933801566461': '47536483238141', // Black / 1
  '46933824241917': '47536483270909', // Black / 2
  '46933824307453': '47536483303677', // Black / 3
  '46933801599229': '47536483336445', // White / 1
  '46933824274685': '47536483369213', // White / 2
  '46933824340221': '47536483401981', // White / 3
}

/** Shopify's plain-text description, tidied: no stray whitespace, empty is null. Pure. */
export function shopifyText(description: string | null | undefined): string | null {
  const t = (description ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  return t || null
}

export type ShopifySyncResult = {
  location: string | null
  variantsUpdated: number
  variantsUnknown: string[]
  /** The Shopify listings behind variantsUnknown, one each, for lib/shopify-catchup.ts. */
  unknownListings: Array<{ shopifyProductId: string; title: string; status: string }>
  salesWritten: number
  salesSkipped: number
  unitsSold: number
  onHandCounted: number
  onHandTotal: number
  /** Sizes renamed here because Shopify's now read differently ("Shadow Sweater: S → S/M"). */
  sizesRenamed: string[]
  /** Variants Shopify no longer has: removed here, or unlinked and kept for their history. */
  variantsGone: string[]
  /** Gone from Shopify but still holding stock here, or a rename that would clash: left for a person. */
  syncProblems: string[]
}

/**
 * @param sinceISO Earliest order date to pull sales for (store-timezone bare
 *   date, e.g. "2026-03-01"). The nightly cron passes a short trailing
 *   window — a few weeks is enough to catch corrections and late
 *   fulfilments without re-reading the whole order history every night.
 */
export async function syncShopify(db: PrismaClient, sinceISO: string): Promise<ShopifySyncResult> {
  // ── locations ───────────────────────────────────────────────
  const locations = await fetchLocations()
  const stocked = locations.find((l) => /shop location/i.test(l.name)) ?? locations[0]
  let location: string | null = null
  if (stocked) {
    await db.location.updateMany({
      where: { name: 'Studio' },
      data: { shopifyLocationId: stocked.id },
    })
    location = stocked.name
  }

  // ── variants and on-hand ────────────────────────────────────
  const variants = await fetchAllVariants()
  let variantsUpdated = 0
  const variantsUnknown: string[] = []
  const unknownListings = new Map<string, { shopifyProductId: string; title: string; status: string }>()

  // onHandQty must add up from the ledger (CLAUDE.md §3). Until 25 Sept 2026
  // this sync overwrote it with Shopify's number and wrote no event, so every
  // sale, fulfilment or edit made in Shopify opened a gap: 46 of 98 variants
  // no longer summed, and each needed a backfilled starting balance. Now any
  // change Shopify reports is written as a COUNTED event beside the new
  // number, in the same transaction, measured against the ledger itself.
  const ledger = new Map(
    (await db.inventoryEvent.groupBy({
      by: ['productVariantId'], where: { productVariantId: { not: null } }, _sum: { deltaQty: true },
    })).map((g) => [g.productVariantId!, Number(g._sum.deltaQty ?? 0)]),
  )

  // Each product's Shopify description, for the line sheet. Several Shopify
  // listings can feed one product here (the Cleo Tee's include the
  // Neverworns Edition, whose copy is about Splash), so the listing titled
  // like the product wins; otherwise the first with any words.
  const descriptions = new Map<string, { text: string; exact: boolean }>()
  const productNames = new Map((await db.product.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name.trim().toLowerCase()]))
  // Size names as Shopify has them, against the app's, so a size renamed in
  // Shopify (by hand or by Mouse) is renamed here too (10 Dec 2026).
  const sizePairs: Array<{ productId: string; appSize: string | null; shopifySize: string | null; shopifyVariantId: string }> = []
  const { readOptions } = await import('@/lib/shopify-import')

  for (const v of variants) {
    const existing = await db.productVariant.findFirst({
      where: { shopifyVariantId: v.id.split('/').pop() },
    })
    if (!existing) {
      // Shopify holds a DRAFT duplicate of the Cleo Tee carrying phantom
      // units. Confirmed with Brandon as incorrect, so it is never
      // imported — saying why here stops someone importing it in six months.
      // An ARCHIVED listing is retired the same way: an old Black and White
      // Cleo Tee at zero had Mouse asking whether to bring it in (Brandon,
      // 4 Oct 2026: "i don't understand this").
      const why = v.product.status === 'DRAFT' ? ' [draft — ignored]'
        : v.product.status === 'ARCHIVED' ? ' [archived — ignored]' : ''
      // A sample-sale piece is sold on its own and never comes in (KEPT_OUT_TAG).
      if (keptOutOfApp(v.product.tags)) { variantsUnknown.push(`${v.product.title} / ${v.title} [sample sale — kept out]`); continue }
      variantsUnknown.push(`${v.product.title} / ${v.title}${why}`)
      const pid = v.product.id.split('/').pop()!
      if (!unknownListings.has(pid)) unknownListings.set(pid, { shopifyProductId: pid, title: v.product.title, status: v.product.status })
      continue
    }
    const update = db.productVariant.update({
      where: { id: existing.id },
      data: {
        onHandQty: v.inventoryQuantity === null ? null : String(v.inventoryQuantity),
        retailPriceCents: Math.round(parseFloat(v.price) * 100),
        imageUrl: v.image?.url ?? v.product.featuredImage?.url ?? null,
        shopifyInventoryItemId: v.inventoryItem.id,
        // Shopify's SKU, kept to check against the style system. Read only.
        shopifySku: v.sku || null,
      },
    })
    // Shopify not tracking a variant means unknown, not zero: no event.
    const drift = v.inventoryQuantity === null ? 0 : v.inventoryQuantity - (ledger.get(existing.id) ?? 0)
    if (drift !== 0) {
      await db.$transaction([
        db.inventoryEvent.create({
          data: {
            productVariantId: existing.id, type: 'COUNTED', source: 'SYSTEM',
            countedQty: String(v.inventoryQuantity), deltaQty: String(drift),
            note: "Shopify sync: Shopify's count, which moves with sales, fulfilments and edits made in Shopify.",
          },
        }),
        update,
      ])
    } else {
      await update
    }
    variantsUpdated++
    sizePairs.push({ productId: existing.productId, appSize: existing.size, shopifySize: readOptions(v.selectedOptions).size, shopifyVariantId: existing.shopifyVariantId! })
    const text = shopifyText(v.product.description)
    const exact = v.product.title.trim().toLowerCase() === productNames.get(existing.productId)
    const had = descriptions.get(existing.productId)
    if (text && (!had || (exact && !had.exact))) descriptions.set(existing.productId, { text, exact })
  }

  if (descriptions.size) {
    const now = await db.product.findMany({ where: { id: { in: [...descriptions.keys()] } }, select: { id: true, shopifyDescription: true } })
    const changed = now.filter((p) => p.shopifyDescription !== descriptions.get(p.id)!.text)
    if (changed.length) await db.$transaction(changed.map((p) => db.product.update({ where: { id: p.id }, data: { shopifyDescription: descriptions.get(p.id)!.text } })))
  }

  // ── sizes renamed and variants deleted in Shopify ───────────
  // Until 10 Dec 2026 the sync left both alone: a size renamed in Shopify
  // kept its old name here, and a variant deleted there stayed linked to an
  // id that no longer exists (the Shadow Sweater's S / M / L becoming S/M and
  // L/XL). lib/shopify-listing.ts does the work, the same as when Mouse makes
  // the change herself.
  const sizesRenamed: string[] = []
  const variantsGone: string[] = []
  const syncProblems: string[] = []
  const listing = await import('@/lib/shopify-listing')
  for (const [productId, renames] of listing.syncRenames(sizePairs)) {
    const ids = sizePairs.filter((p) => p.productId === productId && renames.some((r) => r.from === p.appSize)).map((p) => p.shopifyVariantId)
    const r = await listing.renameSizesInApp(ids, renames)
    if (r.renamed) sizesRenamed.push(`${productNames.get(productId) ?? productId}: ${renames.map((x) => `${x.from} → ${x.to}`).join(', ')}`)
    syncProblems.push(...r.problems)
  }
  const inShopify = new Set(variants.map((v) => v.id.split('/').pop()!))
  const linked = await db.productVariant.findMany({ where: { shopifyVariantId: { not: null } }, select: { shopifyVariantId: true } })
  const gone = linked.map((v) => v.shopifyVariantId!).filter((id) => !inShopify.has(id))
  // A short or failed read of Shopify must never unlink half the catalogue.
  if (gone.length && variants.length && gone.length <= Math.max(10, linked.length * 0.1)) {
    const r = await listing.retireGoneVariants(gone, { atZero: false, note: 'Shopify sync: the variant was deleted in Shopify.' })
    variantsGone.push(...r.removed.map((x) => `${x} (removed)`), ...r.unlinked.map((x) => `${x} (kept for its history, unlinked)`))
    if (r.heldBack.length) syncProblems.push(`Deleted in Shopify but still holding stock here: ${r.heldBack.join(', ')}. Move or count that stock.`)
  } else if (gone.length) {
    syncProblems.push(`${gone.length} linked variants were not in Shopify's list; left alone in case the read was short.`)
  }

  // ── sales history ───────────────────────────────────────────
  const lines = await fetchSoldLines(sinceISO)

  const byKey = new Map<string, number>()
  for (const l of lines) {
    const raw = l.variantId.split('/').pop()!
    const id = LEGACY_VARIANT_IDS[raw] ?? raw
    byKey.set(`${id}|${l.date}`, (byKey.get(`${id}|${l.date}`) ?? 0) + l.quantity)
  }

  const ours = new Map(
    (await db.productVariant.findMany({ where: { shopifyVariantId: { not: null } } }))
      .map((v) => [v.shopifyVariantId!, v.id]),
  )

  let salesWritten = 0
  let salesSkipped = 0
  for (const [key, units] of byKey) {
    const [shopifyId, date] = key.split('|')
    const variantId = ours.get(shopifyId)
    if (!variantId) { salesSkipped++; continue }
    await db.salesSnapshot.upsert({
      where: {
        productVariantId_date_source: {
          productVariantId: variantId,
          date: new Date(date + 'T00:00:00Z'),
          source: 'shopify',
        },
      },
      create: { productVariantId: variantId, date: new Date(date + 'T00:00:00Z'), unitsSold: units, source: 'shopify' },
      update: { unitsSold: units },
    })
    salesWritten++
  }

  const unitsSold = [...byKey.values()].reduce((a, b) => a + b, 0)
  const onHandCounted = await db.productVariant.count({ where: { onHandQty: { not: null } } })
  const onHandTotal = await db.productVariant.count()

  // A real timestamp, not a claimed cadence — shown on Home so "how current
  // is this" answers itself instead of being asked and guessed at.
  await db.shopifySyncStatus.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton', lastSyncedAt: new Date(), variantsUpdated },
    update: { lastSyncedAt: new Date(), variantsUpdated },
  })

  return {
    location, variantsUpdated, variantsUnknown, unknownListings: [...unknownListings.values()],
    salesWritten, salesSkipped, unitsSold,
    onHandCounted, onHandTotal,
    sizesRenamed, variantsGone, syncProblems,
  }
}
