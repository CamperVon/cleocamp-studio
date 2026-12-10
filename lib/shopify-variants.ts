import { db } from '@/lib/db'
import { shopifyGraphQL } from '@/lib/integrations/shopify'

/**
 * Adding a size or colour to a product that is already on Shopify (Brandon,
 * 28 Oct 2026: "mouse needs to be able to do this"). Until then Mouse could
 * only read Shopify's variants, so a PO for a Cosmo Tee in sizes 5 and 6
 * stopped at "add them in Shopify by hand, then tell me", with a to-do for
 * Brandon. Now the variant is made in Shopify first (Shopify stays the master
 * for finished goods, CLAUDE.md §3), at 0 stock, priced and set up for
 * shipping like a sibling of the same colour, then pulled in and linked the
 * way any Shopify variant is, so its count writes back. Its SKU, once the
 * style's codes give one, is written onto the Shopify variant too.
 *
 * The price is copied from a Shopify sibling, never worked out: a larger
 * size that should cost more is changed in Shopify and the sync brings it in.
 *
 * One app product can be several Shopify listings (28 Nov 2026): the Cleo
 * Tee is "Cleo Tee" (Black, White) plus a "Cleo Tee - Shell", "- Sunshine",
 * "- Splish" and "- Hot Pink", so the product has no single Shopify id and
 * Cleo's "add a sold out size 4 to all Cleo tees" was refused with "no
 * Shopify listing on record". Each colour now goes to the listing its own
 * linked variants are on (listingsForColours).
 */

type Opt = { name: string; value: string }
export type ShopifySibling = {
  id: string
  price: string
  compareAtPrice: string | null
  inventoryPolicy: string
  taxable: boolean
  selectedOptions: Opt[]
  inventoryItem: {
    tracked: boolean
    requiresShipping: boolean
    countryCodeOfOrigin: string | null
    harmonizedSystemCode: string | null
    measurement: { weight: { value: number; unit: string } | null } | null
  }
}

export type NewVariantPlan = {
  make: Array<{ label: string; optionValues: Array<{ optionName: string; name: string }>; like: ShopifySibling }>
  already: string[]
  problems: string[]
}

const isSize = (name: string) => /size/i.test(name)
const sizeRank = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? n : Infinity }

/**
 * Which variants to create in Shopify for these colours and sizes. Pure.
 * A product whose options are not one colour-type option and/or a Size
 * option is refused: guessing the third option's value would make a
 * variant nobody asked for.
 */
export function planNewVariants(optionNames: string[], existing: ShopifySibling[], colours: Array<string | null>, sizes: Array<string | null>): NewVariantPlan {
  const plan: NewVariantPlan = { make: [], already: [], problems: [] }
  const sizeOpt = optionNames.find(isSize) ?? null
  const colourOpts = optionNames.filter((n) => !isSize(n) && n !== 'Title')
  if (colourOpts.length > 1) { plan.problems.push(`It has more than one non-size option (${colourOpts.join(', ')}); add it in Shopify.`); return plan }
  if (!existing.length) { plan.problems.push('It has no variant in Shopify to copy price and shipping details from.'); return plan }
  const colourOpt = colourOpts[0] ?? null
  const valueOf = (v: ShopifySibling, opt: string | null) => (opt ? v.selectedOptions.find((o) => o.name === opt)?.value ?? null : null)
  for (const colour of colours) {
    for (const size of sizes) {
      const label = [colour, size].filter(Boolean).join(' / ') || 'the one variant'
      if (size && !sizeOpt) { plan.problems.push(`${label}: the product has no Size option in Shopify.`); continue }
      if (colour && !colourOpt) { plan.problems.push(`${label}: the product has no colour option in Shopify.`); continue }
      const same = (v: ShopifySibling) => (!colourOpt || valueOf(v, colourOpt)?.toLowerCase() === colour?.toLowerCase())
      if (existing.some((v) => same(v) && (!sizeOpt || valueOf(v, sizeOpt) === size))) { plan.already.push(label); continue }
      // The largest existing size of the same colour; else any variant.
      const like = existing.filter(same).sort((a, b) => sizeRank(valueOf(b, sizeOpt) ?? '') - sizeRank(valueOf(a, sizeOpt) ?? ''))[0] ?? existing[0]
      const optionValues = [
        ...(colourOpt ? [{ optionName: colourOpt, name: colour ?? valueOf(like, colourOpt)! }] : []),
        ...(sizeOpt ? [{ optionName: sizeOpt, name: size ?? valueOf(like, sizeOpt)! }] : []),
      ]
      plan.make.push({ label, optionValues, like })
    }
  }
  return plan
}

/**
 * Which Shopify listing each colour goes to. Pure. The product's own listing
 * when it has one; otherwise the listing that colour's linked variants are
 * on (variantListing: Shopify variant id -> its listing id, read from
 * Shopify). A colour with no linked variant, or linked across two listings,
 * is a problem to name, never a guess. With no colours at all, it works only
 * when every linked variant is on one listing.
 */
export function listingsForColours(
  productListing: string | null,
  colours: Array<string | null>,
  linked: Array<{ colour: string | null; shopifyVariantId: string }>,
  variantListing: Map<string, string>,
): { groups: Map<string, Array<string | null>>; problems: string[] } {
  const groups = new Map<string, Array<string | null>>()
  const problems: string[] = []
  const add = (listing: string, c: string | null) => groups.set(listing, [...(groups.get(listing) ?? []), c])
  if (productListing) { for (const c of colours) add(productListing, c); return { groups, problems } }
  const listingsOf = (vs: typeof linked) => [...new Set(vs.map((v) => variantListing.get(v.shopifyVariantId)).filter((x): x is string => !!x))]
  for (const c of colours) {
    const of = c === null ? linked : linked.filter((v) => v.colour?.toLowerCase() === c.toLowerCase())
    const ls = listingsOf(of)
    if (ls.length === 1) add(ls[0], c)
    else if (!ls.length) problems.push(c === null ? 'It has no variant linked to Shopify.' : `${c} has no variant linked to Shopify, so there is no listing to add it to.`)
    else problems.push(c === null ? `It is spread over ${ls.length} Shopify listings; name the colours.` : `${c} is on ${ls.length} Shopify listings; add it in the one meant.`)
  }
  return { groups, problems }
}

/**
 * The Shopify input for one new variant: copied from its sibling, 0 at the
 * studio. soldOut (a person said it should show sold out) stops it selling
 * at 0 even where its siblings take pre-orders (CONTINUE). Pure.
 */
export function variantInput(m: NewVariantPlan['make'][number], locationId: string, opts: { soldOut?: boolean } = {}) {
  const ii = m.like.inventoryItem
  const w = ii.measurement?.weight
  return {
    optionValues: m.optionValues,
    price: m.like.price,
    ...(m.like.compareAtPrice ? { compareAtPrice: m.like.compareAtPrice } : {}),
    inventoryPolicy: opts.soldOut ? 'DENY' : m.like.inventoryPolicy,
    // Always charged tax, whatever the sibling says (Brandon, 10 Dec 2026:
    // "those should always be on for all products").
    taxable: true,
    inventoryItem: {
      tracked: ii.tracked,
      requiresShipping: ii.requiresShipping,
      ...(ii.countryCodeOfOrigin ? { countryCodeOfOrigin: ii.countryCodeOfOrigin } : {}),
      ...(ii.harmonizedSystemCode ? { harmonizedSystemCode: ii.harmonizedSystemCode } : {}),
      ...(w ? { measurement: { weight: { value: w.value, unit: w.unit } } } : {}),
    },
    inventoryQuantities: [{ locationId, availableQuantity: 0 }],
  }
}

export type AddResult =
  | { ok: true; created: string[]; already: string[]; skus: string[]; price: string; skuProblems: string[] }
  | { ok: false; error: string }

const SIBLINGS = `query($id: ID!) { product(id: $id) { title options { name } variants(first: 100) { nodes { id price compareAtPrice inventoryPolicy taxable selectedOptions { name value }
  inventoryItem { tracked requiresShipping countryCodeOfOrigin harmonizedSystemCode measurement { weight { value unit } } } } } } }`

/**
 * Create these colour/size combinations in Shopify, then pull them into the
 * app, linked. Every listing is planned before anything is made, so a
 * problem on one colour makes nothing on the others.
 */
export async function addVariantsInShopify(
  productId: string, colours: Array<string | null>, sizes: Array<string | null>, actorId: string | null, opts: { soldOut?: boolean } = {},
): Promise<AddResult> {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { name: true, shopifyProductId: true, variants: { where: { shopifyVariantId: { not: null } }, select: { shopifyVariantId: true, colorway: { select: { customerName: true } } } } },
  })
  if (!product) return { ok: false, error: `No product ${productId}.` }
  const studio = await db.location.findFirst({ where: { isDefault: true }, select: { shopifyLocationId: true } })
  if (!studio?.shopifyLocationId) return { ok: false, error: 'The studio has no Shopify location on record, so stock could not be set.' }

  const linked = product.variants.map((v) => ({ colour: v.colorway?.customerName ?? null, shopifyVariantId: v.shopifyVariantId! }))
  const variantListing = new Map<string, string>()
  if (!product.shopifyProductId && linked.length) {
    const n = await shopifyGraphQL<{ nodes: Array<{ id: string; product: { id: string } } | null> }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id product { id } } } }`,
      { ids: linked.map((v) => `gid://shopify/ProductVariant/${v.shopifyVariantId}`) },
    )
    for (const x of n.nodes) if (x?.id && x.product) variantListing.set(x.id.split('/').pop()!, x.product.id.split('/').pop()!)
  }
  const { groups, problems } = listingsForColours(product.shopifyProductId, colours, linked, variantListing)
  if (problems.length) return { ok: false, error: `Nothing was made. ${problems.join(' ')}` }

  const plans: Array<{ listing: string; gid: string; plan: NewVariantPlan }> = []
  for (const [listing, cs] of groups) {
    const gid = `gid://shopify/Product/${listing}`
    const d = await shopifyGraphQL<{ product: { title: string; options: Array<{ name: string }>; variants: { nodes: ShopifySibling[] } } | null }>(SIBLINGS, { id: gid })
    if (!d.product) return { ok: false, error: `Shopify has no product ${listing}. Nothing was made.` }
    const plan = planNewVariants(d.product.options.map((o) => o.name), d.product.variants.nodes, cs, sizes)
    if (plan.problems.length) return { ok: false, error: `Nothing was made. ${d.product.title}: ${plan.problems.join(' ')}` }
    plans.push({ listing, gid, plan })
  }
  const already = plans.flatMap((p) => p.plan.already)
  if (!plans.some((p) => p.plan.make.length)) return { ok: true, created: [], already, skus: [], price: '', skuProblems: [] }

  const created: string[] = [], skus: string[] = [], skuProblems: string[] = [], prices = new Set<string>()
  for (const { listing, gid, plan } of plans) {
    if (!plan.make.length) continue
    const r = await shopifyGraphQL<{ productVariantsBulkCreate: { productVariants: Array<{ id: string; title: string }> | null; userErrors: Array<{ message: string }> } }>(
      `mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkCreate(productId: $p, variants: $v) { productVariants { id title } userErrors { message } } }`,
      { p: gid, v: plan.make.map((m) => variantInput(m, studio.shopifyLocationId!, opts)) },
    )
    const made = r.productVariantsBulkCreate.productVariants ?? []
    if (r.productVariantsBulkCreate.userErrors.length || !made.length) {
      const why = `Shopify refused ${plan.make.map((m) => m.label).join(', ')}: ${r.productVariantsBulkCreate.userErrors.map((e) => e.message).join('; ') || 'no reason given'}.`
      if (!created.length) return { ok: false, error: `${why} Nothing was made.` }
      skuProblems.push(`${why} The rest were made.`)
      continue
    }
    created.push(...plan.make.map((m) => m.label))
    for (const m of plan.make) prices.add(m.like.price)
    const s = await linkMade(listing, gid, productId, made.map((v) => v.id.split('/').pop()!), actorId)
    skus.push(...s.skus); skuProblems.push(...s.problems)
  }
  return { ok: true, created, already, skus, price: prices.size === 1 ? [...prices][0] : '', skuProblems: [...new Set(skuProblems)] }
}

/** Pull one listing's new variants in the way any Shopify variant is: linked, with Shopify's 0, and its SKU where the style's codes are confirmed. */
async function linkMade(listing: string, gid: string, productId: string, madeIds: string[], actorId: string | null): Promise<{ skus: string[]; problems: string[] }> {
  const { fetchShopifyProduct, importShopifyProduct } = await import('@/lib/shopify-import')
  const p = await fetchShopifyProduct(listing)
  if (p) await importShopifyProduct(p, { intoProductId: productId, actorId })

  const linked = await db.productVariant.findMany({ where: { shopifyVariantId: { in: madeIds } }, select: { id: true, shopifyVariantId: true, newSku: true } })
  const withSku = linked.filter((v) => v.newSku)
  const problems: string[] = []
  if (withSku.length) {
    const u = await shopifyGraphQL<{ productVariantsBulkUpdate: { userErrors: Array<{ message: string }> } }>(
      `mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $p, variants: $v) { userErrors { message } } }`,
      { p: gid, v: withSku.map((v) => ({ id: `gid://shopify/ProductVariant/${v.shopifyVariantId}`, inventoryItem: { sku: v.newSku } })) },
    )
    if (u.productVariantsBulkUpdate.userErrors.length) problems.push(`The SKU did not save on Shopify: ${u.productVariantsBulkUpdate.userErrors.map((e) => e.message).join('; ')}`)
    else await db.$transaction(withSku.map((v) => db.productVariant.update({ where: { id: v.id }, data: { shopifySku: v.newSku } })))
  }
  if (linked.length < madeIds.length) problems.push('Some new Shopify variants did not link in the app; run sync_shopify.')
  if (withSku.length < linked.length) problems.push('Some have no SKU yet because a size or colour code is not confirmed.')
  return { skus: withSku.map((v) => v.newSku!), problems }
}
