import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'
import { hashKey, newKey } from '../lib/core/auth'
import { DICTIONARY, ENTITY_RULES } from '../lib/core/entities'
import { handleV1 } from '../lib/core/http'
import { openApiSpec } from '../lib/core/openapi'
import { parseSchema } from '../lib/core/schema-parse'
import { SUMMARIES } from '../lib/core/summaries'
import { reorderTable } from '../lib/reorder'
import { ALL_TOOLS, handleMcp } from '../lib/mcp/server'
import { AGENT_TOOLS } from '../lib/core/mcp-tools'

/**
 * Agent access, Phase 1 (13 Dec 2026): the change log, client keys, /api/v1
 * and the agent tools on /api/mcp, against every migration applied to an
 * in-memory PGlite. Never reads DATABASE_URL, never touches the real database.
 */

const ORIGIN = 'https://admin.example.test'
let pg: PGlite
let server: PGLiteSocketServer
let db: PrismaClient
const keys: Record<string, string> = {}
const TODAY = new Date('2026-12-13T20:00:00Z')

async function issue(clientId: string) {
  const k = newKey()
  await db.apiKey.create({ data: { clientId, keyHash: k.hash, prefix: k.prefix } })
  return k.key
}

before(async () => {
  pg = new PGlite()
  const root = new URL('../prisma/migrations/', import.meta.url)
  for (const f of (await readdir(root, { withFileTypes: true })).filter((f) => f.isDirectory()).map((f) => f.name).sort()) await pg.exec(await readFile(new URL(`${f}/migration.sql`, root), 'utf8'))
  const port = 55000 + Math.floor(Math.random() * 5000)
  server = new PGLiteSocketServer({ db: pg, port })
  await server.start()
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres`, max: 1 }) })

  await db.vendor.create({ data: { id: 'v_emp', name: 'Empire Sewing', role: 'MANUFACTURER', email: 'orders@vendor-example.com', contactInfo: '(213) 555-0199' } })
  await db.vendor.create({ data: { id: 'v_lor', name: 'Lorena', role: 'MANUFACTURER' } })
  await db.product.create({ data: { id: 'pr_tee', name: 'Cleo Tee', status: 'ACTIVE', retailPriceCents: 12800, wholesalePriceCents: 5600, stylistReserveQty: 2 } })
  await db.colorway.create({ data: { id: 'cw_blk', productId: 'pr_tee', customerName: 'Black', colorCode: 'BLK' } })
  await db.productVariant.createMany({ data: [
    { id: 'pv_1', productId: 'pr_tee', colorwayId: 'cw_blk', size: '1', newSku: 'TCO101-BLK-01', shopifyVariantId: '111', onHandQty: 7 },
    { id: 'pv_2', productId: 'pr_tee', colorwayId: 'cw_blk', size: '2', newSku: 'TCO101-BLK-02', onHandQty: 3 },
  ] })
  await db.component.create({ data: { id: 'c_silver', name: 'Silver Cleo leather', category: 'MATERIAL', vendorId: 'v_lor', unitOfMeasure: 'skins', unitCostCents: 4200 } })
  await db.componentLocationStock.create({ data: { componentId: 'c_silver', atVendorId: 'v_lor', qty: 12 } })
  await db.purchaseOrder.create({ data: { id: 'po_1', poNumber: '2403', vendorId: 'v_emp', status: 'SENT', orderedAt: new Date('2026-11-01T00:00:00Z'), expectedAt: new Date('2026-12-01T00:00:00Z') } })
  await db.purchaseOrderLine.createMany({ data: [
    { purchaseOrderId: 'po_1', productVariantId: 'pv_1', qtyOrdered: 20, qtyReceived: 5, unit: 'pcs', unitCostCents: 2500 },
    { purchaseOrderId: 'po_1', componentId: 'c_silver', qtyOrdered: 10, unit: 'skins', unitCostCents: 4000 },
  ] })
  await db.purchaseOrder.create({ data: { id: 'po_2', poNumber: '2404', vendorId: 'v_lor', status: 'SENT', orderedAt: new Date('2026-12-01T00:00:00Z'), expectedAt: new Date('2027-01-10T00:00:00Z') } })
  await db.salesSnapshot.createMany({ data: [
    { productVariantId: 'pv_1', date: new Date('2026-11-01T00:00:00Z'), unitsSold: 6, source: 'shopify' },
    { productVariantId: 'pv_1', date: new Date('2026-12-01T00:00:00Z'), unitsSold: 4, source: 'shopify' },
  ] })
  for (let i = 0; i < 7; i++) await db.note.create({ data: { id: `n_${i}`, entityType: 'GENERAL', content: `Note ${i}${i === 0 ? ' from jane.doe@gmail.com' : ''}`, source: 'MANUAL' } })
  await db.customer.create({ data: { id: 'cu_1', name: 'A Customer', email: 'customer@example.com' } })
  await db.person.create({ data: { id: 'p_bc', name: 'Brandon', sayToken: 'super-secret-say-token-value' } })
  await db.apiClient.create({ data: { id: 'ops-only', name: 'Ops only', scopes: ['read'] } })
  await db.apiClient.create({ data: { id: 'slow', name: 'Slow', scopes: ['read'], rateLimitPerMinute: 2 } })
  keys.poke = await issue('poke')
  keys.cc = await issue('claude-code')
  keys.ops = await issue('ops-only')
  keys.slow = await issue('slow')
})

after(async () => {
  await db?.$disconnect()
  await server?.stop()
  await pg?.close()
})

const get = (path: string, key?: string) =>
  handleV1(new Request(`${ORIGIN}/api/v1${path}`, { headers: key ? { authorization: `Bearer ${key}` } : {} }), { db, today: TODAY })
const body = async (path: string, key = keys.poke) => {
  const r = await get(path, key)
  return { status: r.status, json: await r.json() }
}

// ── the dictionary and the registry ──

test('the committed data dictionary matches prisma/schema.prisma (run scripts/gen-dictionary.ts if not)', async () => {
  const fresh = parseSchema(await readFile(new URL('../prisma/schema.prisma', import.meta.url), 'utf8'))
  assert.deepEqual(JSON.parse(JSON.stringify(fresh)), DICTIONARY)
})

test('every table is classified, so a new one is never exposed or hidden by accident', () => {
  const missing = DICTIONARY.models.map((m) => m.name).filter((n) => !ENTITY_RULES[n])
  assert.deepEqual(missing, [])
  for (const n of ['McpGrant', 'ApiKey', 'QuickBooksConnection', 'FinancialSnapshot']) assert.equal(ENTITY_RULES[n].scope, 'never', n)
})

// ── the change log ──

test('every insert, real update and delete is logged; a same-value save is not; the version goes up', async () => {
  await db.note.create({ data: { id: 'n_cl', entityType: 'GENERAL', content: 'a', source: 'MANUAL' } })
  await db.note.update({ where: { id: 'n_cl' }, data: { content: 'a' } })
  const after1 = await db.note.findUniqueOrThrow({ where: { id: 'n_cl' } })
  assert.equal(after1.version, 1, 'a save that changes nothing keeps the version')
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL app.actor = 'client:test'")
    await tx.note.update({ where: { id: 'n_cl' }, data: { content: 'b' } })
  })
  assert.equal((await db.note.findUniqueOrThrow({ where: { id: 'n_cl' } })).version, 2)
  await db.note.delete({ where: { id: 'n_cl' } })
  const log = await db.changeLog.findMany({ where: { entity: 'Note', rowId: 'n_cl' }, orderBy: { seq: 'asc' } })
  assert.deepEqual(log.map((l) => [l.op, l.version, l.actor]), [['INSERT', 1, null], ['UPDATE', 2, 'client:test'], ['DELETE', null, null]])
})

// ── keys ──

test('no key, a made-up key, a revoked key and a switched-off client are all refused', async () => {
  assert.equal((await get('/')).status, 401)
  assert.equal((await get('/', 'smk_' + 'x'.repeat(43))).status, 401)
  const k = await issue('poke')
  assert.equal((await get('/', k)).status, 200)
  await db.apiKey.update({ where: { keyHash: hashKey(k) }, data: { revokedAt: new Date() } })
  assert.equal((await get('/', k)).status, 401)
  await db.apiClient.update({ where: { id: 'ops-only' }, data: { active: false } })
  assert.equal((await get('/', keys.ops)).status, 401)
  await db.apiClient.update({ where: { id: 'ops-only' }, data: { active: true } })
})

test('revoking one client\'s key leaves every other client working', async () => {
  const extra = await issue('poke')
  await db.apiKey.updateMany({ where: { clientId: 'poke', keyHash: hashKey(extra) }, data: { revokedAt: new Date() } })
  assert.equal((await get('/', extra)).status, 401)
  assert.equal((await get('/', keys.poke)).status, 200, 'Poke\'s other key still works')
  assert.equal((await get('/', keys.cc)).status, 200, 'Claude Code is untouched')
})

test('keys are stored only as hashes', async () => {
  const rows = await db.apiKey.findMany()
  const all = JSON.stringify(rows)
  for (const k of Object.values(keys)) assert.ok(!all.includes(k))
})

test('a client over its per-minute limit is told to wait, and others are not', async () => {
  let last = 0
  for (let i = 0; i < 4; i++) last = (await get('/', keys.slow)).status
  assert.equal(last, 429)
  assert.equal((await get('/', keys.ops)).status, 200)
})

test('this phase only reads: anything but GET is refused', async () => {
  const r = await handleV1(new Request(`${ORIGIN}/api/v1/entities/Note`, { method: 'POST', headers: { authorization: `Bearer ${keys.poke}` }, body: '{}' }), { db })
  assert.equal(r.status, 405)
})

// ── reading ──

test('schema: tables, fields and meanings; never the secret tables or fields', async () => {
  const { json } = await body('/schema')
  const names = json.entities.map((e: { name: string }) => e.name)
  for (const n of ['PurchaseOrder', 'Component', 'Customer', 'SupportCase', 'ChatMessage']) assert.ok(names.includes(n), n)
  for (const n of ['McpGrant', 'ApiKey', 'QuickBooksConnection', 'FinancialSnapshot']) assert.ok(!names.includes(n), n)
  const person = json.entities.find((e: { name: string }) => e.name === 'Person')
  assert.ok(!person.fields.some((f: { name: string }) => f.name === 'sayToken'))
  const po = json.entities.find((e: { name: string }) => e.name === 'PurchaseOrder')
  assert.ok(po.description.length > 20, 'descriptions come from the schema comments')
})

test('list: filters, oldest change first, and a cursor that visits every row exactly once', async () => {
  const seen: string[] = []
  let cursor = ''
  for (let i = 0; i < 10; i++) {
    const { json } = await body(`/entities/Note?entityType=GENERAL&limit=3${cursor ? `&cursor=${cursor}` : ''}`)
    seen.push(...json.data.map((n: { id: string }) => n.id))
    if (!json.has_more) break
    cursor = json.next_cursor
  }
  const all = (await db.note.findMany({ where: { entityType: 'GENERAL' } })).map((n) => n.id)
  assert.deepEqual([...seen].sort(), [...all].sort())
  assert.equal(new Set(seen).size, seen.length)
})

test('list: updated_since, __in and q; a bad filter is a clear 400', async () => {
  await new Promise((r) => setTimeout(r, 20))
  const since = new Date().toISOString()
  await new Promise((r) => setTimeout(r, 20))
  await db.note.update({ where: { id: 'n_3' }, data: { content: 'Note 3, edited' } })
  const { json } = await body(`/entities/Note?updated_since=${encodeURIComponent(since)}`)
  assert.deepEqual(json.data.map((n: { id: string }) => n.id), ['n_3'])
  assert.equal((await body('/entities/PurchaseOrder?status__in=SENT,RECEIVED')).json.data.length, 2)
  assert.equal((await body('/entities/Note?q=edited')).json.data.length, 1)
  const bad = await body('/entities/PurchaseOrder?status=OPENISH')
  assert.equal(bad.status, 400)
  assert.match(bad.json.error.message, /SENT/)
})

test('get: by another unique field, with child lines, and provenance on every record', async () => {
  const { json } = await body('/entities/purchaseorder/2403?by=poNumber&include=lines,vendor')
  assert.equal(json.poNumber, '2403')
  assert.equal(json.lines.length, 2)
  assert.equal(json.vendor.name, 'Empire Sewing')
  assert.equal(json._meta.entity, 'PurchaseOrder')
  assert.equal(json._meta.version, 1)
  assert.equal(json._meta.source, 'studio-mouse')
  assert.ok(json._meta.updatedAt)
  assert.equal((await body('/entities/SalesSnapshot?limit=1')).json.data[0]._meta.source, 'shopify:shopify')
})

test('scopes: without contacts, addresses are withheld and scrubbed; without pii, customers are refused', async () => {
  const vOps = (await body('/entities/Vendor/v_emp', keys.ops)).json
  assert.equal(vOps.email, null)
  assert.equal(vOps.contactInfo, null)
  const nOps = (await body('/entities/Note/n_0', keys.ops)).json
  assert.match(nOps.content, /\[removed: email\]/)
  assert.equal((await body('/entities/Customer', keys.ops)).status, 403)
  // Poke reads what Claude Code can (Brandon, 13 Dec 2026).
  assert.equal((await body('/entities/Vendor/v_emp')).json.email, 'orders@vendor-example.com')
  assert.equal((await body('/entities/Note/n_0')).json.content, 'Note 0 from jane.doe@gmail.com')
  assert.equal((await body('/entities/Customer')).json.data[0].email, 'customer@example.com')
})

test('secret values never come out, on any scope', async () => {
  const p = (await body('/entities/Person/p_bc')).json
  assert.equal(p.sayToken, undefined)
  assert.equal((await body('/entities/McpGrant')).status, 404)
  assert.equal((await body('/entities/ApiKey')).status, 404)
  const raw = await (await get('/export/Person', keys.poke)).text()
  assert.ok(!raw.includes('super-secret-say-token-value'))
})

test('export: NDJSON pages that join up to the whole table', async () => {
  let cursor = ''
  const ids: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = await get(`/export/Note?limit=4${cursor ? `&cursor=${cursor}` : ''}`, keys.poke)
    assert.equal(r.headers.get('content-type'), 'application/x-ndjson')
    const lines = (await r.text()).trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    ids.push(...lines.map((l) => l.id))
    if (r.headers.get('x-has-more') !== 'true') break
    cursor = r.headers.get('x-next-cursor')!
  }
  assert.equal(ids.length, await db.note.count())
})

test('change feed: oldest first, tombstones for deletes, only tables the key can read', async () => {
  const start = (await body('/changes?after=0&limit=1000')).json
  assert.ok(start.changes.length > 0)
  assert.equal(start.latest_seq, String((await db.changeLog.findFirstOrThrow({ orderBy: { seq: 'desc' } })).seq))
  await db.customer.create({ data: { id: 'cu_2', name: 'Another' } })
  await db.note.delete({ where: { id: 'n_6' } })
  const ops = (await body(`/changes?after=0&limit=1000`, keys.ops)).json
  assert.ok(!ops.changes.some((c: { entity: string }) => c.entity === 'Customer'), 'no customer changes without the pii scope')
  const poke = (await body(`/changes?after=${start.next_after}`)).json
  assert.deepEqual(poke.changes.map((c: { entity: string; op: string; id: string }) => [c.entity, c.op, c.id]), [['Customer', 'INSERT', 'cu_2'], ['Note', 'DELETE', 'n_6']])
  const seqs = start.changes.map((c: { seq: number }) => c.seq)
  assert.deepEqual(seqs, [...seqs].sort((a: number, b: number) => a - b))
})

// ── the calculated views ──

test('reorder: the same numbers as Mouse\'s reorder_math, from the same function', async () => {
  const api = (await body('/summaries/reorder?products=Cleo%20Tee&months=1,3')).json.result
  const direct = await reorderTable(['Cleo Tee'], [1, 3], 365, TODAY, db)
  assert.deepEqual(api, JSON.parse(JSON.stringify(direct)))
  assert.equal(api.rows.find((r: { item: string }) => r.item === 'Cleo Tee / Black / 1').onOrder, 15)
})

test('open POs: what is owed, its value, and which are late in Los Angeles', async () => {
  const { json } = await body('/summaries/open_purchase_orders')
  const late = json.result.find((p: { po_number: string }) => p.po_number === '2403')
  assert.equal(late.late, true)
  assert.equal(late.days_late, 12)
  assert.equal(late.owed_value_cents, 15 * 2500 + 10 * 4000)
  assert.equal(json.result.find((p: { po_number: string }) => p.po_number === '2404').late, false)
})

test('component costs and stock: what it last cost, from whom, and where it sits', async () => {
  const cost = (await body('/summaries/component_costs?component=silver')).json.result[0]
  assert.equal(cost.cost_of_record_cents, 4200)
  assert.equal(cost.recent_purchases[0].vendor, 'Empire Sewing')
  assert.equal(cost.recent_purchases[0].unit_cost_cents, 4000)
  const stock = (await body('/summaries/component_stock?held_at=Lorena')).json.result[0]
  assert.deepEqual(stock.by_place.map((p: { place: string; qty: number }) => [p.place, p.qty]), [['Lorena', 12]])
})

test('inventory position: app copy when Shopify is not asked, incoming from open POs, stylist reserve held back', async () => {
  const [tee] = (await body('/summaries/inventory_position?product=Cleo')).json.result
  assert.equal(tee.on_hand, 10)
  assert.equal(tee.incoming, 15)
  assert.equal(tee.available, 8)
  assert.equal(tee.variants[0].on_hand_source, 'app-copy')
})

test('every summary is in the OpenAPI document, and the document needs no key', async () => {
  const spec = openApiSpec(ORIGIN)
  for (const n of Object.keys(SUMMARIES)) assert.ok(spec.paths[`/summaries/${n}` as keyof typeof spec.paths], n)
  assert.equal((await get('/openapi.json')).status, 200)
})

test('every API call is logged as the client, with no arguments or answers', async () => {
  const row = await db.mcpCall.findFirstOrThrow({ where: { clientId: 'poke', surface: 'v1' } })
  // detail is filled only for reads of conversations with Mouse (tests/chat-history.test.ts).
  assert.deepEqual(Object.keys(row).sort(), ['clientId', 'createdAt', 'detail', 'durationMs', 'errorKind', 'id', 'ok', 'personId', 'surface', 'tool'])
  assert.equal(row.detail, null)
})

// ── the same reads over MCP ──

const rpc = (body: unknown, key: string) => new Request(`${ORIGIN}/api/mcp`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}` },
  body: JSON.stringify(body),
})

test('MCP with a client key: the read tools plus the general ones; only make_change, get_research_task and withdraw_change write', async () => {
  const listed = await (await handleMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, keys.poke), { db, origin: ORIGIN })).json()
  const names = listed.result.tools.map((t: { name: string }) => t.name)
  for (const t of AGENT_TOOLS) assert.ok(names.includes(t.name), t.name)
  assert.ok(!names.includes('tell_mouse') && !names.includes('tell_claude_code'))
  const writers = listed.result.tools.filter((t: { annotations: { readOnlyHint: boolean } }) => !t.annotations.readOnlyHint).map((t: { name: string }) => t.name).sort()
  // withdraw_change (15 Dec 2026) only takes back the client's own waiting proposal.
  assert.deepEqual(writers, ['get_research_task', 'make_change', 'withdraw_change'])
  const r = await (await handleMcp(rpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'summary', arguments: { name: 'open_purchase_orders' } } }, keys.poke), { db, origin: ORIGIN })).json()
  const viaMcp = JSON.parse(r.result.content[0].text).result
  const viaRest = (await body('/summaries/open_purchase_orders')).json.result
  assert.deepEqual(viaMcp.map((p: { po_number: string; owed_value_cents: number }) => [p.po_number, p.owed_value_cents]), viaRest.map((p: { po_number: string; owed_value_cents: number }) => [p.po_number, p.owed_value_cents]))
  const rec = await (await handleMcp(rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_record', arguments: { entity: 'Vendor', id: 'v_emp' } } }, keys.poke), { db, origin: ORIGIN })).json()
  assert.equal(JSON.parse(rec.result.content[0].text).email, 'orders@vendor-example.com', 'Poke has the contacts scope')
})

test('MCP: a revoked key is refused, and Claude\'s and Muse\'s tool lists are unchanged', async () => {
  const k = await issue('poke')
  await db.apiKey.update({ where: { keyHash: hashKey(k) }, data: { revokedAt: new Date() } })
  assert.equal((await handleMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, k), { db, origin: ORIGIN })).status, 401)
  assert.ok(ALL_TOOLS.every((t) => !AGENT_TOOLS.includes(t)), 'the Claude connector\'s list is as it was')
})
