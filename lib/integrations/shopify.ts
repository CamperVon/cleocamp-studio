/**
 * Shopify — the master for finished-goods inventory and retail prices.
 *
 * AUTHENTICATION
 * Shopify retired admin-created custom apps (and their one-time `shpat_`
 * tokens) on 1 January 2026. Apps built in the Dev Dashboard instead exchange
 * a client id and secret for a token via the client credentials grant. The
 * token lives for 24 hours, so it is minted on demand and cached rather than
 * stored in an env var. Nothing to re-reveal, nothing to lose.
 *
 * This only works while the app and the store sit in the same Shopify
 * organization, which they do.
 */

const API_VERSION = process.env.SHOPIFY_API_VERSION ?? '2026-07'

export class ShopifyNotConnected extends Error {
  constructor(missing: string) {
    super(
      `Shopify is not connected yet — ${missing} is not set. ` +
        `See README "Wiring up integrations later".`,
    )
    this.name = 'ShopifyNotConnected'
  }
}

function config() {
  const shop = process.env.SHOPIFY_STORE_DOMAIN
  const clientId = process.env.SHOPIFY_CLIENT_ID
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET
  if (!shop) throw new ShopifyNotConnected('SHOPIFY_STORE_DOMAIN')
  if (!clientId) throw new ShopifyNotConnected('SHOPIFY_CLIENT_ID')
  if (!clientSecret) throw new ShopifyNotConnected('SHOPIFY_CLIENT_SECRET')
  return { shop, clientId, clientSecret }
}

// Cached per warm serverless instance. Refreshed a minute early so a request
// can't be issued against a token that expires mid-flight.
let cached: { token: string; expiresAt: number; scope: string | null } | null = null

export async function getAccessToken(): Promise<string> {
  if (cached && Date.now() < cached.expiresAt) return cached.token

  const { shop, clientId, clientSecret } = config()
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  })

  if (!res.ok) {
    throw new Error(
      `Shopify token request failed (${res.status}). ` +
        `Check the client secret, and that the app is installed on ${shop}.`,
    )
  }

  const body = (await res.json()) as {
    access_token: string
    scope?: string
    expires_in?: number
  }
  cached = {
    token: body.access_token,
    scope: body.scope ?? null,
    expiresAt: Date.now() + ((body.expires_in ?? 86_399) - 60) * 1000,
  }
  return cached.token
}

/**
 * An "Access denied … Required access: write_products" error. A permission
 * granted in the Dev Dashboard only reaches a new token, and a warm instance
 * keeps its token for up to a day, so the first denial drops the cached token
 * and tries once more (28 Oct 2026: write_products was added and Mouse still
 * read the old token). Pure.
 */
export function isAccessDenied(message: string): boolean {
  return /access denied|required access/i.test(message)
}

/** Admin GraphQL. Throws on GraphQL errors rather than returning a half-result. */
export async function shopifyGraphQL<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  try {
    return await graphQLOnce<T>(query, variables)
  } catch (e) {
    if (!cached || !isAccessDenied(e instanceof Error ? e.message : String(e))) throw e
    cached = null
    return graphQLOnce<T>(query, variables)
  }
}

async function graphQLOnce<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const { shop } = config()
  const token = await getAccessToken()

  const res = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token,
    },
    body: JSON.stringify({ query, variables }),
  })

  if (!res.ok) throw new Error(`Shopify API ${res.status}: ${await res.text()}`)

  const json = (await res.json()) as { data: T; errors?: Array<{ message: string }> }
  if (json.errors?.length) {
    throw new Error(`Shopify GraphQL: ${json.errors.map((e) => e.message).join('; ')}`)
  }
  return json.data
}

/** Connection check — returns the shop name and the scopes actually granted. */
export async function ping() {
  return shopifyGraphQL<{
    shop: { name: string; myshopifyDomain: string; currencyCode: string }
  }>(`{ shop { name myshopifyDomain currencyCode } }`)
}

export function isConfigured() {
  try {
    config()
    return true
  } catch {
    return false
  }
}

// ─────────────────────────────────────────────────────────────
// Reads
// ─────────────────────────────────────────────────────────────

export type ShopifyVariant = {
  id: string
  title: string
  sku: string | null
  price: string
  inventoryQuantity: number | null
  image: { url: string } | null
  inventoryItem: { id: string }
  selectedOptions: Array<{ name: string; value: string }>
  product: { id: string; title: string; handle: string; status: string; description: string | null; featuredImage: { url: string } | null; tags?: string[] }
}

/**
 * Listings tagged this in Shopify are one-off pieces sold on their own (the
 * Black Friday sample sale, 18 Nov 2026: blemished tees and bags, one of each,
 * final sale). They are never brought into the app: not stock against the real
 * product, not a lookalike question, not a line sheet row. Brandon: "These
 * should not really be counted as stock against any real Cleo teas."
 */
export const KEPT_OUT_TAG = 'sample-sale'
export const keptOutOfApp = (tags: string[] | null | undefined) => (tags ?? []).some((t) => t.trim().toLowerCase() === KEPT_OUT_TAG)

/** Every variant in the store, paged. */
export async function fetchAllVariants(): Promise<ShopifyVariant[]> {
  const out: ShopifyVariant[] = []
  let cursor: string | null = null
  do {
    const d: any = await shopifyGraphQL(
      `query($cursor: String) {
        productVariants(first: 200, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id title sku price inventoryQuantity
            image { url }
            inventoryItem { id }
            selectedOptions { name value }
            product { id title handle status description featuredImage { url } tags }
          }
        }
      }`,
      { cursor },
    )
    out.push(...d.productVariants.nodes)
    cursor = d.productVariants.pageInfo.hasNextPage ? d.productVariants.pageInfo.endCursor : null
  } while (cursor)
  return out
}

export async function fetchLocations() {
  const d = await shopifyGraphQL<{
    locations: { nodes: Array<{ id: string; name: string; isActive: boolean }> }
  }>(`{ locations(first: 20) { nodes { id name isActive } } }`)
  return d.locations.nodes
}

export type SoldLine = { date: string; variantId: string; quantity: number }

/**
 * Sales history, flattened to one row per variant per day.
 *
 * Dates are bucketed in America/Los_Angeles, not UTC — a sale at 6pm Pacific
 * belongs to that day, not tomorrow. Getting this wrong shifts a whole day of
 * demand and quietly skews every forecast.
 */
export async function fetchSoldLines(sinceISO: string): Promise<SoldLine[]> {
  const out: SoldLine[] = []
  let cursor: string | null = null
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric', month: '2-digit', day: '2-digit',
  })

  do {
    const d: any = await withRetry(() =>
      shopifyGraphQL(
        `query($cursor: String, $q: String!) {
          orders(first: 40, after: $cursor, query: $q, sortKey: CREATED_AT) {
            pageInfo { hasNextPage endCursor }
            nodes {
              createdAt cancelledAt tags
              lineItems(first: 50) { nodes { quantity variant { id } } }
            }
          }
        }`,
        { cursor, q: `created_at:>=${sinceISO}` },
      ),
    )
    for (const o of d.orders.nodes) {
      if (o.cancelledAt) continue
      // A store's order is not retail demand: counted as sales history it
      // would read as a rush and inflate the next reorder (27 Sept 2026).
      // Nor is a gift (gift_items, 30 Sept 2026): nobody bought it.
      if ((o.tags ?? []).some((t: string) => ['wholesale', 'gift'].includes(t.toLowerCase()))) continue
      const date = fmt.format(new Date(o.createdAt))
      for (const li of o.lineItems.nodes) {
        if (!li.variant?.id) continue // deleted product, or a custom line
        out.push({ date, variantId: li.variant.id, quantity: li.quantity })
      }
    }
    cursor = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null
  } while (cursor)

  return out
}

export type ShippedOrder = { name: string; shippedOn: string; items: Array<{ variantId: string; title: string; variant: string | null; quantity: number }> }

type RawFulfillment = { createdAt: string; status: string; fulfillmentLineItems: { nodes: Array<{ quantity: number; lineItem: { title: string; variantTitle?: string | null; requiresShipping: boolean; variant: { id: string } | null } }> } }

/**
 * Packages from one order: one per successful fulfilment on or after a LA day,
 * with the items in it that needed shipping. Wholesale orders are left out
 * (they go in cartons); gifts are in, packed like any order. An order sent in
 * two goes in two packages (#2316, 9 and 22 Sept 2026). Pure.
 */
export function packagesFrom(o: { name: string; cancelledAt: string | null; tags: string[] | null; fulfillments: RawFulfillment[] | null }, sinceDay: string): ShippedOrder[] {
  if (o.cancelledAt) return []
  if ((o.tags ?? []).some((t) => t.toLowerCase() === 'wholesale')) return []
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
  const out: ShippedOrder[] = []
  for (const f of o.fulfillments ?? []) {
    if (f.status !== 'SUCCESS') continue
    const shippedOn = fmt.format(new Date(f.createdAt))
    if (shippedOn < sinceDay) continue
    const items = f.fulfillmentLineItems.nodes
      .filter((li) => li.lineItem.requiresShipping !== false && li.quantity > 0)
      .map((li) => ({ variantId: li.lineItem.variant?.id ?? '', title: li.lineItem.title, variant: li.lineItem.variantTitle ?? null, quantity: li.quantity }))
    if (items.length) out.push({ name: o.name, shippedOn, items })
  }
  return out
}

/**
 * Packages the studio shipped on or after a LA day, for the packing deduction
 * (lib/packing.ts). Asks for every order changed since that day, since a
 * fulfilment changes its order, and keeps the fulfilments themselves by date.
 * (A search for "shipped OR partial" was read by Shopify differently and lost
 * most of them: 12 of 163, 7 Oct 2026.) Read-only.
 */
export async function fetchShippedOrders(sinceDay: string): Promise<ShippedOrder[]> {
  const out: ShippedOrder[] = []
  let cursor: string | null = null
  do {
    const d: any = await withRetry(() =>
      shopifyGraphQL(
        `query($cursor: String, $q: String!) {
          orders(first: 40, after: $cursor, query: $q, sortKey: UPDATED_AT) {
            pageInfo { hasNextPage endCursor }
            nodes {
              name cancelledAt tags
              fulfillments(first: 10) {
                createdAt status
                fulfillmentLineItems(first: 50) { nodes { quantity lineItem { title variantTitle requiresShipping variant { id } } } }
              }
            }
          }
        }`,
        { cursor, q: `updated_at:>=${sinceDay}` },
      ),
    )
    for (const o of d.orders.nodes) out.push(...packagesFrom(o, sinceDay))
    cursor = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null
  } while (cursor)
  return out
}

/**
 * Open orders still waiting to ship (13 Oct 2026). Two plain searches, not
 * one with OR: an "A B OR A C" order search here did not mean what it looked
 * like and lost most orders (see fetchShippedOrders). Wholesale is left out
 * by tag; cancelled orders are dropped by the caller too. Read-only.
 */
export async function fetchUnshippedOrders(maxPages = 20): Promise<import('@/lib/shipped-report').UnshippedOrder[]> {
  const seen = new Map<string, import('@/lib/shipped-report').UnshippedOrder>()
  for (const status of ['unshipped', 'partial']) {
    let cursor: string | null = null
    let pages = 0
    type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Array<{
      name: string; createdAt: string; cancelledAt: string | null; tags: string[] | null
      lineItems: { nodes: Array<{ title: string; variantTitle: string | null; unfulfilledQuantity: number; requiresShipping: boolean }> }
    }> } }
    do {
      const d: Page = await withRetry(() =>
        shopifyGraphQL<Page>(
          `query($cursor: String, $q: String!) {
            orders(first: 50, after: $cursor, query: $q, sortKey: CREATED_AT) {
              pageInfo { hasNextPage endCursor }
              nodes { name createdAt cancelledAt tags
                lineItems(first: 50) { nodes { title variantTitle unfulfilledQuantity requiresShipping } } }
            }
          }`,
          { cursor, q: `status:open fulfillment_status:${status} tag_not:wholesale` },
        ),
      )
      for (const o of d.orders.nodes) {
        seen.set(o.name, {
          name: o.name, createdAt: o.createdAt, cancelledAt: o.cancelledAt, tags: o.tags ?? [],
          items: o.lineItems.nodes.map((l) => ({ title: l.title, variant: l.variantTitle ?? null, unfulfilled: l.unfulfilledQuantity, requiresShipping: l.requiresShipping })),
        })
      }
      cursor = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null
    } while (cursor && ++pages < maxPages)
  }
  return [...seen.values()]
}

/** Shopify throttles on a cost budget; back off rather than failing the sync. */
async function withRetry<T>(fn: () => Promise<T>, tries = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      const msg = (e as Error).message
      if (i >= tries - 1 || !/throttl|exceeded/i.test(msg)) throw e
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)))
    }
  }
}

/**
 * Push a stock change to Shopify — the other half of "Shopify is master."
 * Delta-based (inventoryAdjustQuantities), never absolute
 * (inventorySetQuantities): Shopify's own docs say the set mutation is only
 * for a system that IS the source of truth, which this app deliberately is
 * not. idempotencyKey should be the InventoryEvent's own id, so a retried
 * request can never apply the same change twice.
 *
 * changeFromQuantity is required as of this API version (found by testing
 * against the real API, not the docs — a version bump between when this was
 * researched and when it was built made it mandatory). It buys real
 * protection along with the requirement: Shopify rejects the write if the
 * count there has moved since changeFromQuantity was read — a real sale
 * landing mid-write, say — rather than silently applying a delta against a
 * number that's no longer true.
 */
/**
 * A single variant's current count, straight from Shopify — not our cache.
 *
 * For when our own onHandQty is null (never synced, or a gap) but a push
 * still needs a baseline to compute a delta against. Shopify always knows;
 * we might not have asked recently. Returns null only if Shopify itself
 * doesn't have the variant or the field, not on a transient failure —
 * callers should let a thrown error propagate rather than treat it as
 * "unknown," since that would push a delta with no real baseline at all.
 */
export async function fetchInventoryQuantity(shopifyVariantId: string): Promise<number | null> {
  const d = await shopifyGraphQL<{ node: { inventoryQuantity: number } | null }>(
    `query($id: ID!) { node(id: $id) { ... on ProductVariant { inventoryQuantity } } }`,
    { id: `gid://shopify/ProductVariant/${shopifyVariantId}` },
  )
  return d.node?.inventoryQuantity ?? null
}

/**
 * The "available" count for one item at one location, live from Shopify —
 * the exact number inventoryAdjustQuantities checks changeFromQuantity
 * against. Null when Shopify does not stock the item there.
 */
export async function fetchAvailableAt(inventoryItemId: string, locationId: string): Promise<number | null> {
  const d = await shopifyGraphQL<{ inventoryItem: { inventoryLevel: { quantities: { name: string; quantity: number }[] } | null } | null }>(
    `query($item: ID!, $loc: ID!) { inventoryItem(id: $item) { inventoryLevel(locationId: $loc) { quantities(names: ["available"]) { name quantity } } } }`,
    { item: inventoryItemId, loc: locationId },
  )
  return d.inventoryItem?.inventoryLevel?.quantities.find((q) => q.name === 'available')?.quantity ?? null
}

/** Available and committed (sold, not yet shipped) at one location, or null if not stocked there. */
export async function fetchStockAt(inventoryItemId: string, locationId: string): Promise<{ available: number; committed: number } | null> {
  const d = await shopifyGraphQL<{ inventoryItem: { inventoryLevel: { quantities: { name: string; quantity: number }[] } | null } | null }>(
    `query($item: ID!, $loc: ID!) { inventoryItem(id: $item) { inventoryLevel(locationId: $loc) { quantities(names: ["available", "committed"]) { name quantity } } } }`,
    { item: inventoryItemId, loc: locationId },
  )
  const q = d.inventoryItem?.inventoryLevel?.quantities
  const available = q?.find((x) => x.name === 'available')?.quantity
  if (available === undefined) return null
  return { available, committed: q?.find((x) => x.name === 'committed')?.quantity ?? 0 }
}

export async function adjustInventory(args: {
  inventoryItemId: string
  locationId: string
  delta: number
  changeFromQuantity: number
  idempotencyKey: string
  reason?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const d: any = await withRetry(() =>
    shopifyGraphQL(
      `mutation adjust($input: InventoryAdjustQuantitiesInput!, $idempotencyKey: String!) {
        inventoryAdjustQuantities(input: $input) @idempotent(key: $idempotencyKey) {
          userErrors { field message }
        }
      }`,
      {
        idempotencyKey: args.idempotencyKey,
        input: {
          reason: args.reason ?? 'correction',
          name: 'available',
          changes: [{
            delta: args.delta,
            changeFromQuantity: args.changeFromQuantity,
            inventoryItemId: args.inventoryItemId,
            locationId: args.locationId,
          }],
        },
      },
    ),
  )
  const errors = d.inventoryAdjustQuantities?.userErrors ?? []
  if (errors.length) return { ok: false, error: errors.map((e: any) => e.message).join('; ') }
  return { ok: true }
}

/** Orders paid for but not yet shipped — the pile waiting on the packing table. */
export async function fetchToShipCount(): Promise<number> {
  const d = await shopifyGraphQL<{ ordersCount: { count: number } }>(
    `{ ordersCount(query: "fulfillment_status:unfulfilled AND status:open") { count } }`,
  )
  return d.ordersCount.count
}

/**
 * The permissions the store has actually granted this app, as Shopify stated
 * them when it issued the current token. Releasing a new app version with more
 * scopes in the Dev Dashboard does not grant them: the store has to accept the
 * update. On 25 Sept 2026 an address change on #2467 failed with a permission
 * error after write_orders had been "added", and the message could not say
 * which permissions the app really held. Now it can.
 */
export async function grantedScopes(): Promise<string | null> {
  try {
    await getAccessToken()
  } catch {
    return null
  }
  return cached?.scope ?? null
}

/**
 * The granted permissions from a token minted just now, not the cached one.
 * A warm instance can hold a token from before the store approved new
 * permissions for up to a day; asking again settles whether the approval
 * has actually landed.
 */
export async function freshScopes(): Promise<string[] | null> {
  cached = null
  try {
    await getAccessToken()
  } catch {
    return null
  }
  // getAccessToken refilled the cache; TypeScript still sees the null above.
  const now = cached as { scope: string | null } | null
  return now ? (now.scope ?? '').split(',').map((s: string) => s.trim()).filter(Boolean) : null
}
