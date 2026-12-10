import { db } from '@/lib/db'
import {
  deleteProblems, deleteVariants, deniedSay, describeListing, fetchListing, listingsOfProduct, matchChannels, numericId,
  pickCategory, pickVariants, planSizeRenames, priceText, renameOptionValues, renameSizesInApp, retireGoneVariants,
  searchCategories, setPublished, sizeAndColour, updateProduct, updateVariants, weightUnit, type Listing,
} from '@/lib/shopify-listing'

/**
 * The body of Mouse's edit_shopify_listing tool (lib/mouse/tools.ts). Each
 * action changes Shopify first, reads the listing back, then brings the app
 * into step. The reasoning is in lib/shopify-listing.ts.
 */

export const LISTING_ACTIONS = ['look', 'set_price', 'rename_sizes', 'delete_variants', 'set_tax', 'set_weight', 'publish', 'unpublish', 'set_status'] as const
export type ListingAction = (typeof LISTING_ACTIONS)[number]

/** Actions that take something off sale: the first call only says what would happen. */
export function needsYes(action: string, status?: unknown): boolean {
  return action === 'delete_variants' || action === 'unpublish' || (action === 'set_status' && String(status ?? '').toUpperCase() !== 'ACTIVE')
}

type In = Record<string, unknown>
const list = (x: unknown): string[] => (Array.isArray(x) ? x.map(String).map((s) => s.trim()).filter(Boolean) : typeof x === 'string' && x.trim() ? [x.trim()] : [])

async function resolveListing(i: In): Promise<{ id: string } | { error: string }> {
  if (typeof i.shopifyProductId === 'string' && i.shopifyProductId.trim()) return { id: numericId(i.shopifyProductId.trim()) }
  if (typeof i.productId !== 'string' || !i.productId) return { error: 'Give productId (the app product) or shopifyProductId (from find_in_shopify).' }
  const p = await listingsOfProduct(i.productId)
  if (!p) return { error: `No product ${i.productId}.` }
  if (!p.listings.length) return { error: `${p.name} is not on Shopify. Use find_in_shopify to find its listing.` }
  if (p.listings.length > 1) {
    const titles = await Promise.all(p.listings.map(async (id) => `${id} (${(await fetchListing(id))?.title ?? '?'})`))
    return { error: `${p.name} is on ${p.listings.length} Shopify listings: ${titles.join(', ')}. Call once per listing with its shopifyProductId.` }
  }
  return { id: p.listings[0] }
}

export async function runListingEdit(i: In, o: { fromEmail: boolean }): Promise<Record<string, unknown>> {
  const action = String(i.action ?? '') as ListingAction
  if (!LISTING_ACTIONS.includes(action)) return { applied: false, error: `action must be one of ${LISTING_ACTIONS.join(', ')}.` }
  const where = await resolveListing(i)
  if ('error' in where) return { applied: false, error: where.error }
  try {
    return await act(action, where.id, i, o)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { applied: false, error: deniedSay(msg) ?? `Shopify refused: ${msg.slice(0, 300)}. Nothing else was changed.` }
  }
}

async function act(action: ListingAction, listingId: string, i: In, o: { fromEmail: boolean }): Promise<Record<string, unknown>> {
  const l = await fetchListing(listingId)
  if (!l) return { applied: false, error: `Shopify has no product ${listingId}.` }
  if (action === 'look') return { listing: describeListing(l) }

  const yes = i.confirmed === true
  if (yes && o.fromEmail && needsYes(action, i.status)) {
    return { applied: false, error: 'Taking something off sale needs a yes in the app, not by email. Nothing was changed; say what you would do and ask in chat.' }
  }
  const after = async (say: string, extra: Record<string, unknown> = {}) => {
    const now = await fetchListing(listingId)
    return { applied: true, ...extra, listingNow: now ? describeListing(now) : null, tellTheUser: say }
  }
  const pick = () => pickVariants(l.variants, { sizes: list(i.sizes), colours: list(i.colours) })

  switch (action) {
    case 'set_price': {
      const price = priceText(i.price)
      if (!price) return { applied: false, error: 'Give the price in dollars, e.g. 328 or 328.00.' }
      const compare = i.compareAtPrice === null || i.compareAtPrice === '' ? null : i.compareAtPrice === undefined ? undefined : priceText(i.compareAtPrice)
      if (compare === null && i.compareAtPrice !== null && i.compareAtPrice !== '') return { applied: false, error: 'compareAtPrice is not a price.' }
      const { picked, problems } = pick()
      if (problems.length) return { applied: false, error: `Nothing was changed. ${problems.join(' ')}` }
      const err = await updateVariants(listingId, picked.map((v) => ({ id: v.id, price, ...(compare !== undefined ? { compareAtPrice: compare } : {}) })))
      if (err) return { applied: false, error: `Shopify refused: ${err}. Nothing was changed.` }
      const ids = picked.map((v) => numericId(v.id))
      await db.productVariant.updateMany({ where: { shopifyVariantId: { in: ids } }, data: { retailPriceCents: Math.round(Number(price) * 100) } })
      return after(`${l.title}: ${picked.map((v) => v.title).join(', ')} now $${price} on Shopify${compare ? ` (compare-at $${compare})` : compare === null ? ', compare-at price cleared' : ''}.`)
    }

    case 'rename_sizes': {
      const renames = (Array.isArray(i.renames) ? i.renames : []).map((r: { from?: unknown; to?: unknown }) => ({ from: String(r?.from ?? ''), to: String(r?.to ?? '') }))
      if (!renames.length) return { applied: false, error: 'Give renames: [{from, to}].' }
      const plan = planSizeRenames(l.options, renames)
      if (plan.problems.length) return { applied: false, error: `Nothing was renamed. ${plan.problems.join(' ')}` }
      if (!plan.updates.length) return { applied: false, error: 'Those sizes already read that way.' }
      const err = await renameOptionValues(listingId, plan.optionId!, plan.updates)
      if (err) return { applied: false, error: `Shopify refused: ${err}. Nothing was renamed.` }
      const done = plan.updates.map((u) => ({ from: u.from, to: u.name }))
      const ids = l.variants.filter((v) => { const s = sizeAndColour(v).size; return s !== null && done.some((d) => d.from === s) }).map((v) => v.id)
      const app = await renameSizesInApp(ids, done)
      return after(
        `${l.title} sizes renamed on Shopify: ${done.map((d) => `${d.from} → ${d.to}`).join(', ')}. ` +
          (app.renamed ? `The app's ${app.renamed} variant${app.renamed === 1 ? '' : 's'} renamed to match${app.bomRenamed ? `, and ${app.bomRenamed} size-specific material line${app.bomRenamed === 1 ? '' : 's'}` : ''}. ` : '') +
          'Same variants, so stock, orders and sales history stay with them.',
        app.problems.length ? { problems: app.problems } : {},
      )
    }

    case 'delete_variants': {
      if (!list(i.sizes).length && !list(i.colours).length) return { applied: false, error: 'Name the sizes and/or colours to delete.' }
      const { picked, problems } = pick()
      const all = [...problems, ...deleteProblems(picked, l.variants)]
      if (all.length) return { applied: false, error: `Nothing was deleted. ${all.join(' ')}` }
      const names = picked.map((v) => v.title)
      if (!yes) {
        return {
          applied: false, draft: true, wouldDelete: names,
          tellTheUser: `Ask first, in these words: "Delete ${names.join(', ')} from ${l.title} on Shopify? ${picked.length === 1 ? 'It is' : 'They are all'} at 0 stock." Call again with confirmed: true only after a yes to exactly that.`,
        }
      }
      const err = await deleteVariants(listingId, picked.map((v) => v.id))
      if (err) return { applied: false, error: `Shopify refused: ${err}. Nothing was deleted.` }
      const app = await retireGoneVariants(picked.map((v) => v.id), { atZero: true, note: `Deleted from Shopify at 0 stock (${l.title}).` })
      // An option value left with no variant is removed by Shopify itself.
      return after(
        `Deleted ${names.join(', ')} from ${l.title} on Shopify. ` +
          (app.removed.length ? `Removed from the app too: ${app.removed.join(', ')}. ` : '') +
          (app.unlinked.length ? `Kept in the app for their history but no longer on Shopify: ${app.unlinked.join(', ')}. ` : ''),
      )
    }

    case 'set_tax': {
      const taxable = i.taxable !== false
      let category: { id: string; fullName: string } | null = null
      if (typeof i.category === 'string' && i.category.trim()) {
        const found = await searchCategories(i.category.trim())
        category = pickCategory(found, i.category.trim())
        if (!category) return { applied: false, error: found.length ? `Several categories fit "${i.category}". Call again with the full name of one: ${found.slice(0, 6).map((c) => c.fullName).join(' | ')}.` : `Shopify has no category matching "${i.category}".` }
      }
      const err = (await updateVariants(listingId, l.variants.map((v) => ({ id: v.id, taxable })))) ?? (category ? await updateProduct(listingId, { category: category.id }) : null)
      if (err) return { applied: false, error: `Shopify refused: ${err}.` }
      return after(`${l.title}: every variant ${taxable ? 'charges' : 'no longer charges'} tax${category ? `, category ${category.fullName}` : ''}.`)
    }

    case 'set_weight': {
      const unit = weightUnit(String(i.unit ?? ''))
      const value = Number(i.weight)
      if (!unit || !Number.isFinite(value) || value <= 0) return { applied: false, error: 'Give weight (a number above 0) and unit (lb, oz, g or kg).' }
      const { picked, problems } = pick()
      if (problems.length) return { applied: false, error: `Nothing was changed. ${problems.join(' ')}` }
      const err = await updateVariants(listingId, picked.map((v) => ({ id: v.id, inventoryItem: { measurement: { weight: { value, unit } } } })))
      if (err) return { applied: false, error: `Shopify refused: ${err}. Nothing was changed.` }
      return after(`${l.title}: ${picked.length === l.variants.length ? 'every variant' : picked.map((v) => v.title).join(', ')} now weighs ${value} ${unit.toLowerCase()} for shipping.`)
    }

    case 'publish':
    case 'unpublish': {
      const on = action === 'publish'
      if (l.channelsUnknown) return { applied: false, error: l.channelsUnknown }
      const names = list(i.channels)
      const { matched, problems } = names.length ? matchChannels(l.channels, names) : { matched: on ? l.channels : [], problems: on ? [] : ['Name the channels to take it off.'] }
      if (problems.length) return { applied: false, error: problems.join(' ') }
      const todo = matched.filter((c) => c.published !== on)
      if (!todo.length) return { applied: false, error: `${l.title} is already ${on ? 'on' : 'off'} ${matched.map((c) => c.name).join(', ')}.` }
      if (!on && !yes) {
        return { applied: false, draft: true, tellTheUser: `Ask first: "Take ${l.title} off ${todo.map((c) => c.name).join(', ')}? It stops selling there." Call again with confirmed: true only after a yes.` }
      }
      const err = await setPublished(listingId, todo.map((c) => c.id), on)
      if (err) return { applied: false, error: `Shopify refused: ${err}.` }
      const note = on && l.status !== 'ACTIVE' ? ` It is ${l.status.toLowerCase()}, so it will not show until it is set active.` : ''
      return after(`${l.title} is now ${on ? 'on' : 'off'} ${todo.map((c) => c.name).join(', ')}.${note}`)
    }

    case 'set_status': {
      const status = String(i.status ?? '').toUpperCase()
      if (!['ACTIVE', 'DRAFT', 'ARCHIVED'].includes(status)) return { applied: false, error: 'status is ACTIVE, DRAFT or ARCHIVED.' }
      if (status === l.status) return { applied: false, error: `${l.title} is already ${status.toLowerCase()}.` }
      if (status !== 'ACTIVE' && !yes) {
        return { applied: false, draft: true, tellTheUser: `Ask first: "Set ${l.title} to ${status.toLowerCase()} on Shopify? It comes off sale everywhere." Call again with confirmed: true only after a yes.` }
      }
      const err = await updateProduct(listingId, { status })
      if (err) return { applied: false, error: `Shopify refused: ${err}.` }
      const off = l.channelsUnknown ? [] : l.channels.filter((c) => !c.published).map((c) => c.name)
      return after(`${l.title} is now ${status.toLowerCase()} on Shopify.` + (status === 'ACTIVE' && off.length ? ` It is not on ${off.join(', ')}; active alone does not put it on a channel, so publish it there if it should sell.` : ''))
    }
  }
  return { applied: false, error: 'Unknown action.' }
}

export type { Listing }
