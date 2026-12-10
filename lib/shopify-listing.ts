import { db } from '@/lib/db'
import { shopifyGraphQL } from '@/lib/integrations/shopify'

/**
 * Editing a listing on Shopify itself (Brandon, 10 Dec 2026: "Make sure mouse
 * can in future"). On that one day Mouse sent three "I couldn't do this"
 * flags for things only Shopify holds: setting variant prices, turning the
 * Shadow Sweater's S / M / L into S/M and L/XL (rename two, delete M), and
 * checking tax settings. Until then Mouse could add a size to a listed
 * product (lib/shopify-variants.ts) and nothing else.
 *
 * Shopify stays the master for finished goods (CLAUDE.md §3): every change is
 * made in Shopify first, read back, and only then mirrored here, so the app's
 * size labels never disagree with the shop and a deleted Shopify variant never
 * leaves a row here pointing at nothing.
 *
 * Deleting a variant, taking a product off a sales channel and setting a
 * product to draft or archived take it off sale; each needs confirmed: true,
 * given only after a person has said yes to exactly that (the tool's first
 * call says what would happen and changes nothing). A variant is only ever
 * deleted at 0 stock, read live from Shopify at the moment of deleting.
 */

type Opt = { name: string; value: string }
export type ListingVariant = {
  id: string
  title: string
  price: string
  compareAtPrice: string | null
  taxable: boolean
  inventoryQuantity: number | null
  selectedOptions: Opt[]
  inventoryItem: { tracked: boolean; measurement: { weight: { value: number; unit: string } | null } | null }
}
export type ListingOption = { id: string; name: string; optionValues: Array<{ id: string; name: string; hasVariants: boolean }> }
export type Channel = { id: string; name: string; published: boolean }
export type Listing = {
  id: string
  title: string
  handle: string
  status: string
  category: { id: string; fullName: string } | null
  options: ListingOption[]
  variants: ListingVariant[]
  channels: Channel[]
  /** Set when Shopify would not show the sales channels (the app lacks read_publications): everything else was read. */
  channelsUnknown?: string
}

const isSize = (name: string) => /size/i.test(name)
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export const numericId = (gid: string) => gid.split('/').pop()!
export const variantGid = (id: string) => (id.startsWith('gid://') ? id : `gid://shopify/ProductVariant/${id}`)
export const productGid = (id: string) => (id.startsWith('gid://') ? id : `gid://shopify/Product/${id}`)

/** "Channel Catalog 177256956157 for Online Store" -> "Online Store". Pure. */
export function channelName(catalogTitle: string | null | undefined): string {
  const t = (catalogTitle ?? '').trim()
  return t.replace(/^channel catalog\s+\d+\s+for\s+/i, '') || t
}

/** A variant's size and colour (the first non-size option). Pure. */
export function sizeAndColour(v: { selectedOptions: Opt[] }): { size: string | null; colour: string | null } {
  const real = v.selectedOptions.filter((o) => !(o.name === 'Title' && o.value === 'Default Title'))
  return { size: real.find((o) => isSize(o.name))?.value ?? null, colour: real.find((o) => !isSize(o.name))?.value ?? null }
}

/**
 * The variants a request means: every one, or those in the sizes and/or
 * colours named (case aside). A size or colour the listing does not have is a
 * problem to name, never ignored, so "M" on a listing that has no M changes
 * nothing rather than quietly changing the rest. Pure.
 */
export function pickVariants<V extends { selectedOptions: Opt[] }>(variants: V[], sel: { sizes?: string[]; colours?: string[] }): { picked: V[]; problems: string[] } {
  const sizes = (sel.sizes ?? []).map((s) => s.trim()).filter(Boolean)
  const colours = (sel.colours ?? []).map((s) => s.trim()).filter(Boolean)
  const problems: string[] = []
  for (const s of sizes) if (!variants.some((v) => { const x = sizeAndColour(v).size; return x !== null && same(x, s) })) problems.push(`There is no size "${s}".`)
  for (const c of colours) if (!variants.some((v) => { const x = sizeAndColour(v).colour; return x !== null && same(x, c) })) problems.push(`There is no colour "${c}".`)
  const picked = variants.filter((v) => {
    const { size, colour } = sizeAndColour(v)
    return (!sizes.length || (size !== null && sizes.some((s) => same(s, size)))) && (!colours.length || (colour !== null && colours.some((c) => same(c, colour))))
  })
  if (!problems.length && !picked.length) problems.push('No variant has that size and colour together.')
  return { picked, problems }
}

/**
 * The option-value updates for renaming sizes. The whole rename is refused
 * when any part is wrong: a size it does not have, or a new name already in
 * use that is not itself being renamed away. Pure.
 */
export function planSizeRenames(options: ListingOption[], renames: Array<{ from: string; to: string }>): { optionId: string | null; updates: Array<{ id: string; name: string; from: string }>; problems: string[] } {
  const opt = options.find((o) => isSize(o.name))
  if (!opt) return { optionId: null, updates: [], problems: ['The listing has no Size option.'] }
  const problems: string[] = []
  const updates: Array<{ id: string; name: string; from: string }> = []
  const leaving = new Set(renames.map((r) => r.from.trim().toLowerCase()))
  for (const r of renames) {
    const to = r.to.trim()
    if (!to) { problems.push(`Give the new name for "${r.from}".`); continue }
    const v = opt.optionValues.find((x) => same(x.name, r.from))
    if (!v) { problems.push(`There is no size "${r.from}".`); continue }
    if (v.name === to) continue
    const taken = opt.optionValues.find((x) => x.id !== v.id && same(x.name, to))
    if (taken && !leaving.has(taken.name.toLowerCase())) problems.push(`"${to}" is already a size; delete or rename that one first.`)
    else updates.push({ id: v.id, name: to, from: v.name })
  }
  if (new Set(updates.map((u) => u.name.toLowerCase())).size < updates.length) problems.push('Two sizes would end up with the same name.')
  return { optionId: opt.id, updates, problems }
}

/**
 * Why these variants cannot be deleted, or nothing when they can. Only at 0
 * stock: a size with pieces in it is moved first (a stock entry), never
 * deleted with them. Never every variant of a listing: that is archiving the
 * product, a different decision. Pure.
 */
export function deleteProblems(picked: ListingVariant[], all: ListingVariant[]): string[] {
  const problems: string[] = []
  for (const v of picked) {
    if (v.inventoryQuantity !== null && v.inventoryQuantity !== 0) problems.push(`${v.title} has ${v.inventoryQuantity} in stock on Shopify; move it to another size first.`)
  }
  if (picked.length && picked.length >= all.length) problems.push('That is every variant of the listing. To take it off sale, set its status to draft or archived instead.')
  return problems
}

const CHANNEL_ALIASES: Record<string, string> = { pos: 'point of sale', 'point-of-sale': 'point of sale', online: 'online store', website: 'online store', site: 'online store', 'shop app': 'shop' }

/** Channels by the names a person uses ("Online Store", "POS", "Shop"). Pure. */
export function matchChannels(channels: Channel[], names: string[]): { matched: Channel[]; problems: string[] } {
  const matched: Channel[] = []
  const problems: string[] = []
  for (const raw of names) {
    const n = CHANNEL_ALIASES[raw.trim().toLowerCase()] ?? raw.trim().toLowerCase()
    const hit = channels.find((c) => c.name.toLowerCase() === n)
    if (hit) { if (!matched.includes(hit)) matched.push(hit) }
    else problems.push(`There is no sales channel "${raw}". The store has ${channels.map((c) => c.name).join(', ')}.`)
  }
  return { matched, problems }
}

const UNITS: Record<string, string> = { lb: 'POUNDS', lbs: 'POUNDS', pound: 'POUNDS', pounds: 'POUNDS', oz: 'OUNCES', ounce: 'OUNCES', ounces: 'OUNCES', g: 'GRAMS', gram: 'GRAMS', grams: 'GRAMS', kg: 'KILOGRAMS', kilogram: 'KILOGRAMS', kilograms: 'KILOGRAMS' }
/** Shopify's WeightUnit from "lb", "oz", "g", "kg" and their spellings. Pure. */
export function weightUnit(u: string | null | undefined): string | null {
  const k = (u ?? '').trim().toLowerCase()
  return UNITS[k] ?? (['POUNDS', 'OUNCES', 'GRAMS', 'KILOGRAMS'].includes(k.toUpperCase()) ? k.toUpperCase() : null)
}

/** A price as Shopify takes it ("328" -> "328.00"), or null when it is not one. Pure. */
export function priceText(p: unknown): string | null {
  const s = String(p ?? '').replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return Number(s).toFixed(2)
}

/** The one-line say for an access-denied error: which permission the Shopify app lacks. Pure. */
export function deniedSay(message: string): string | null {
  if (!/access denied|required access|not approved|scope/i.test(message)) return null
  const scope = message.match(/`?(write_[a-z_]+|read_[a-z_]+)`?/)?.[1]
  return `Shopify refused: the Studio Mouse app does not have ${scope ? `the ${scope} permission` : 'permission for this'} yet. Flag it for Brandon: approving it is one tap in Shopify admin under Apps, and only his login can do it.`
}

const LISTING = `query($id: ID!) {
  product(id: $id) {
    id title handle status category { id fullName }
    options { id name optionValues { id name hasVariants } }
    variants(first: 100) { nodes { id title price compareAtPrice taxable inventoryQuantity selectedOptions { name value }
      inventoryItem { tracked measurement { weight { value unit } } } } }
    resourcePublicationsV2(first: 30, onlyPublished: false) { nodes { isPublished publication { id catalog { title } } } }
  }
  publications(first: 30) { nodes { id catalog { title } } }
}`

type RawListing = {
  product: (Omit<Listing, 'variants' | 'channels'> & { variants: { nodes: ListingVariant[] }; resourcePublicationsV2: { nodes: Array<{ isPublished: boolean; publication: { id: string } }> } }) | null
  publications: { nodes: Array<{ id: string; catalog: { title: string } | null }> }
}

/** The listing without its sales channels, for an app not yet allowed to read them. */
export const LISTING_NO_CHANNELS = LISTING
  .replace(/\n\s*resourcePublicationsV2\([^\n]*\n/, '\n')
  .replace(/\n\s*publications\(first: 30\)[^\n]*\n/, '\n')

/**
 * One Shopify listing, as it stands now, with every sales channel and whether
 * it is on it. If Shopify refuses the channels alone (no read_publications,
 * 10 Dec 2026), the rest is still read and the channels are marked unknown:
 * until then one missing permission made the whole listing unreadable, and
 * Mouse could not check the Shadow Sweater's sizes after they were renamed.
 */
export async function fetchListing(shopifyProductId: string): Promise<Listing | null> {
  let d: RawListing
  try {
    d = await shopifyGraphQL<RawListing>(LISTING, { id: productGid(shopifyProductId) })
  } catch (e) {
    const say = deniedSay(e instanceof Error ? e.message : String(e))
    if (!say || !/publication/i.test(String(e instanceof Error ? e.message : e))) throw e
    const bare = await shopifyGraphQL<{ product: (Omit<Listing, 'variants' | 'channels'> & { variants: { nodes: ListingVariant[] } }) | null }>(LISTING_NO_CHANNELS, { id: productGid(shopifyProductId) })
    if (!bare.product) return null
    const { variants, ...rest } = bare.product
    return { ...rest, variants: variants.nodes, channels: [], channelsUnknown: say }
  }
  if (!d.product) return null
  const on = new Set(d.product.resourcePublicationsV2.nodes.filter((n) => n.isPublished).map((n) => n.publication.id))
  const { variants, resourcePublicationsV2: _r, ...rest } = d.product
  void _r
  return {
    ...rest,
    variants: variants.nodes,
    channels: d.publications.nodes.map((p) => ({ id: p.id, name: channelName(p.catalog?.title), published: on.has(p.id) })),
  }
}

/** A short, readable picture of a listing for Mouse to show or plan from. */
export function describeListing(l: Listing) {
  return {
    shopifyProductId: numericId(l.id), title: l.title, handle: l.handle, status: l.status,
    category: l.category?.fullName ?? null,
    channels: l.channelsUnknown ? `unknown: ${l.channelsUnknown}` : l.channels.map((c) => `${c.name}: ${c.published ? 'on' : 'off'}`),
    options: l.options.map((o) => `${o.name}: ${o.optionValues.map((v) => v.name).join(', ')}`),
    variants: l.variants.map((v) => ({
      title: v.title, price: v.price, ...(v.compareAtPrice ? { compareAt: v.compareAtPrice } : {}),
      stock: v.inventoryQuantity, chargesTax: v.taxable,
      weight: v.inventoryItem.measurement?.weight ? `${v.inventoryItem.measurement.weight.value} ${v.inventoryItem.measurement.weight.unit.toLowerCase()}` : null,
    })),
  }
}

/** Shopify listings behind an app product: its own id, else the listings its linked variants are on. */
export async function listingsOfProduct(productId: string): Promise<{ name: string; listings: string[] } | null> {
  const p = await db.product.findUnique({ where: { id: productId }, select: { name: true, shopifyProductId: true, variants: { where: { shopifyVariantId: { not: null } }, select: { shopifyVariantId: true } } } })
  if (!p) return null
  if (p.shopifyProductId) return { name: p.name, listings: [p.shopifyProductId] }
  if (!p.variants.length) return { name: p.name, listings: [] }
  const n = await shopifyGraphQL<{ nodes: Array<{ product?: { id: string } } | null> }>(
    `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { product { id } } } }`,
    { ids: p.variants.map((v) => variantGid(v.shopifyVariantId!)) },
  )
  return { name: p.name, listings: [...new Set(n.nodes.map((x) => x?.product?.id).filter((x): x is string => !!x).map(numericId))] }
}

type Err = { userErrors: Array<{ message: string }> }
const errs = (e: Err) => e.userErrors.map((x) => x.message).join('; ')

export async function updateVariants(listingId: string, inputs: Array<Record<string, unknown>>): Promise<string | null> {
  const r = await shopifyGraphQL<{ productVariantsBulkUpdate: Err }>(
    `mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $p, variants: $v) { userErrors { message } } }`,
    { p: productGid(listingId), v: inputs },
  )
  return r.productVariantsBulkUpdate.userErrors.length ? errs(r.productVariantsBulkUpdate) : null
}

export async function renameOptionValues(listingId: string, optionId: string, updates: Array<{ id: string; name: string }>): Promise<string | null> {
  const r = await shopifyGraphQL<{ productOptionUpdate: Err }>(
    `mutation($p: ID!, $o: OptionUpdateInput!, $u: [OptionValueUpdateInput!]) { productOptionUpdate(productId: $p, option: $o, optionValuesToUpdate: $u, variantStrategy: LEAVE_AS_IS) { userErrors { message } } }`,
    { p: productGid(listingId), o: { id: optionId }, u: updates.map((x) => ({ id: x.id, name: x.name })) },
  )
  return r.productOptionUpdate.userErrors.length ? errs(r.productOptionUpdate) : null
}

export async function deleteVariants(listingId: string, variantIds: string[]): Promise<string | null> {
  const r = await shopifyGraphQL<{ productVariantsBulkDelete: Err }>(
    `mutation($p: ID!, $v: [ID!]!) { productVariantsBulkDelete(productId: $p, variantsIds: $v) { userErrors { message } } }`,
    { p: productGid(listingId), v: variantIds.map(variantGid) },
  )
  return r.productVariantsBulkDelete.userErrors.length ? errs(r.productVariantsBulkDelete) : null
}

export async function updateProduct(listingId: string, input: { category?: string; status?: string }): Promise<string | null> {
  const r = await shopifyGraphQL<{ productUpdate: Err }>(
    `mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`,
    { p: { id: productGid(listingId), ...input } },
  )
  return r.productUpdate.userErrors.length ? errs(r.productUpdate) : null
}

export async function setPublished(listingId: string, publicationIds: string[], on: boolean): Promise<string | null> {
  const field = on ? 'publishablePublish' : 'publishableUnpublish'
  const r = await shopifyGraphQL<Record<string, Err>>(
    `mutation($id: ID!, $i: [PublicationInput!]!) { ${field}(id: $id, input: $i) { userErrors { message } } }`,
    { id: productGid(listingId), i: publicationIds.map((publicationId) => ({ publicationId })) },
  )
  return r[field].userErrors.length ? errs(r[field]) : null
}

/** Categories in Shopify's taxonomy matching a few words ("sweaters"), leaf categories first. */
export async function searchCategories(words: string): Promise<Array<{ id: string; fullName: string }>> {
  const d = await shopifyGraphQL<{ taxonomy: { categories: { nodes: Array<{ id: string; fullName: string; isLeaf: boolean }> } } }>(
    `query($q: String!) { taxonomy { categories(search: $q, first: 10) { nodes { id fullName isLeaf } } } }`, { q: words },
  )
  return d.taxonomy.categories.nodes.sort((a, b) => Number(b.isLeaf) - Number(a.isLeaf)).map(({ id, fullName }) => ({ id, fullName }))
}

/**
 * The category a person means, from Shopify's search results. One that reads
 * exactly as given, or whose last part does and is the only apparel one, is
 * taken; anything else is a choice to show, never a guess. Pure.
 */
export function pickCategory(found: Array<{ id: string; fullName: string }>, asked: string): { id: string; fullName: string } | null {
  const a = asked.trim().toLowerCase()
  const exact = found.filter((c) => c.fullName.toLowerCase() === a || c.id === asked.trim())
  if (exact.length === 1) return exact[0]
  const leaf = found.filter((c) => c.fullName.split('>').pop()!.trim().toLowerCase() === a)
  const apparel = leaf.filter((c) => /^apparel & accessories > clothing > (?!baby|uniforms)/i.test(c.fullName))
  if (leaf.length === 1) return leaf[0]
  if (apparel.length === 1) return apparel[0]
  return null
}

// ─────────────────────────────────────────────────────────────
// Keeping the app in step
// ─────────────────────────────────────────────────────────────

/**
 * Renames sizes on the app's variants linked to these Shopify variants, after
 * Shopify has renamed them. A size-specific materials line is renamed with
 * them only once no variant of that product still carries the old name (a
 * product spread over several listings may rename one listing only). The
 * whole rename is skipped, and said, if a materials line would collide.
 */
export async function renameSizesInApp(shopifyVariantIds: string[], renames: Array<{ from: string; to: string }>): Promise<{ renamed: number; bomRenamed: number; problems: string[] }> {
  const ids = shopifyVariantIds.map(numericId)
  const vs = await db.productVariant.findMany({ where: { shopifyVariantId: { in: ids } }, select: { id: true, productId: true, size: true } })
  const problems: string[] = []
  let renamed = 0, bomRenamed = 0
  const { bomRenameClashes } = await import('@/lib/size-rename')
  for (const productId of new Set(vs.map((v) => v.productId))) {
    const mine = vs.filter((v) => v.productId === productId)
    const rs = renames.filter((r) => mine.some((v) => v.size !== null && same(v.size, r.from)))
    if (!rs.length) continue
    const bom = await db.bomLine.findMany({ where: { parentProductId: productId, size: { not: null } }, select: { componentId: true, size: true, colorway: true } })
    const clashes = bomRenameClashes(bom, rs)
    if (clashes.length) { problems.push(`The app's sizes were not renamed because the materials list already has ${clashes.join('; ')}. Merge those lines, then run sync_shopify.`); continue }
    await db.$transaction(async (tx) => {
      for (const r of rs) {
        const targets = mine.filter((v) => v.size !== null && same(v.size, r.from)).map((v) => v.id)
        renamed += (await tx.productVariant.updateMany({ where: { id: { in: targets } }, data: { size: r.to } })).count
        const left = await tx.productVariant.count({ where: { productId, size: r.from } })
        if (!left) bomRenamed += (await tx.bomLine.updateMany({ where: { parentProductId: productId, size: r.from }, data: { size: r.to } })).count
      }
    })
  }
  return { renamed, bomRenamed, problems }
}

/**
 * What happens here to variants Shopify no longer has. One nothing ever
 * touched is removed. One with a history (stock entries, orders, sales) is
 * kept for that history but unlinked, so nothing points at a Shopify variant
 * that is gone; its count is brought to 0 by a COUNTED entry when Shopify
 * said 0 (atZero), so onHandQty still adds up from the ledger. Without
 * atZero (the nightly sync, which cannot know), one still holding stock here
 * is left linked and reported.
 */
export async function retireGoneVariants(shopifyVariantIds: string[], opts: { atZero: boolean; note: string }): Promise<{ removed: string[]; unlinked: string[]; heldBack: string[] }> {
  const vs = await db.productVariant.findMany({
    where: { shopifyVariantId: { in: shopifyVariantIds.map(numericId) } },
    select: {
      id: true, size: true, onHandQty: true, product: { select: { name: true } }, colorway: { select: { customerName: true } },
      _count: { select: { events: true, poLines: true, runLines: true, snapshots: true, stylistStock: true } },
    },
  })
  const label = (v: (typeof vs)[number]) => [v.product.name, v.colorway?.customerName, v.size].filter(Boolean).join(' / ')
  const out = { removed: [] as string[], unlinked: [] as string[], heldBack: [] as string[] }
  const ledger = new Map((await db.inventoryEvent.groupBy({ by: ['productVariantId'], where: { productVariantId: { in: vs.map((v) => v.id) } }, _sum: { deltaQty: true } }))
    .map((g) => [g.productVariantId!, Number(g._sum.deltaQty ?? 0)]))
  for (const v of vs) {
    const onHand = v.onHandQty === null ? null : Number(v.onHandQty)
    const touched = Object.values(v._count).some((n) => n > 0)
    if (!touched && !onHand) {
      await db.productVariant.delete({ where: { id: v.id } })
      out.removed.push(label(v))
      continue
    }
    if (onHand && !opts.atZero) { out.heldBack.push(`${label(v)} (${onHand} in stock here)`); continue }
    const sum = ledger.get(v.id) ?? 0
    const unlink = db.productVariant.update({ where: { id: v.id }, data: { shopifyVariantId: null, shopifyInventoryItemId: null, ...(opts.atZero ? { onHandQty: '0' } : {}) } })
    if (opts.atZero && sum !== 0) {
      await db.$transaction([
        db.inventoryEvent.create({ data: { productVariantId: v.id, type: 'COUNTED', source: 'SYSTEM', countedQty: '0', deltaQty: String(-sum), note: opts.note } }),
        unlink,
      ])
    } else await unlink
    out.unlinked.push(label(v))
  }
  return out
}

/**
 * Size renames the nightly sync should mirror: for each app product, every
 * linked variant whose size reads one way here and another in Shopify, kept
 * only where all of one old size went to the same new one. Pure.
 */
export function syncRenames(pairs: Array<{ productId: string; appSize: string | null; shopifySize: string | null }>): Map<string, Array<{ from: string; to: string }>> {
  const seen = new Map<string, Map<string, Set<string>>>()
  for (const p of pairs) {
    if (!p.appSize || !p.shopifySize || p.appSize === p.shopifySize) continue
    const m = seen.get(p.productId) ?? new Map<string, Set<string>>()
    m.set(p.appSize, (m.get(p.appSize) ?? new Set()).add(p.shopifySize))
    seen.set(p.productId, m)
  }
  const out = new Map<string, Array<{ from: string; to: string }>>()
  for (const [productId, m] of seen) {
    const rs = [...m].filter(([, tos]) => tos.size === 1).map(([from, tos]) => ({ from, to: [...tos][0] }))
    if (rs.length) out.set(productId, rs)
  }
  return out
}
