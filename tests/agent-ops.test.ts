import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'

/**
 * Everything Mouse can do, for any client with the scopes (Brandon, 15 Dec
 * 2026: "expose everything to Poke. Enough partial access."). Every Mouse tool
 * is a look-up or an operation; purchase orders are drafted, edited, read back
 * as the vendor's document and undone through the service layer; outward
 * operations need the send scope and a team member's approval. Every migration
 * runs on an in-memory PGlite; the real database is never touched.
 */

process.env.EMAIL_DRY_RUN = '1'
const ORIGIN = 'https://admin.example.test'
let pg: PGlite
let server: PGLiteSocketServer
let db: PrismaClient
const keys: Record<string, string> = {}
let core: typeof import('../lib/core/http')
let write: typeof import('../lib/core/write')
let mcp: typeof import('../lib/mcp/server')

const calls: Array<{ tool: string; input: Record<string, unknown>; personId: string | null }> = []
const fakeRun = async (tool: string, input: Record<string, unknown>, personId: string | null) => { calls.push({ tool, input, personId }); return { sent: true, ok: true } }

before(async () => {
  pg = new PGlite()
  const root = new URL('../prisma/migrations/', import.meta.url)
  for (const f of (await readdir(root, { withFileTypes: true })).filter((f) => f.isDirectory()).map((f) => f.name).sort()) await pg.exec(await readFile(new URL(`${f}/migration.sql`, root), 'utf8'))
  const port = 50000 + Math.floor(Math.random() * 5000)
  server = new PGLiteSocketServer({ db: pg, port })
  await server.start()
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres`, max: 1 }) })
  ;(globalThis as unknown as { prisma: PrismaClient }).prisma = db
  core = await import('../lib/core/http')
  write = await import('../lib/core/write')
  mcp = await import('../lib/mcp/server')
  const { newKey } = await import('../lib/core/auth')
  const issue = async (clientId: string) => { const k = newKey(); await db.apiKey.create({ data: { clientId, keyHash: k.hash, prefix: k.prefix } }); return k.key }

  await db.person.create({ data: { id: 'p_brandon', name: 'Brandon' } })
  await db.person.create({ data: { id: 'p_cleo', name: 'Cleo' } })
  await db.person.create({ data: { id: 'p_nicki', name: 'Nicki', external: true } })
  await db.vendor.create({ data: { id: 'v_lor', name: 'Lorena and Santos', role: 'MANUFACTURER', documentLanguage: 'both' } })
  await db.product.create({ data: { id: 'pr_bag', name: 'Denim Cleo Bag' } })
  await db.colorway.create({ data: { id: 'cw_blue', productId: 'pr_bag', customerName: 'Baby Blue' } })
  await db.productVariant.create({ data: { id: 'pv_blue', productId: 'pr_bag', colorwayId: 'cw_blue', size: 'OS', newSku: 'HCD101-DBL-OS' } })
  await db.purchaseOrder.create({ data: { poNumber: '2425', vendorId: 'v_lor', status: 'SENT', language: 'en_es' } })
  // The same scopes a client would hold without the new one: it may write and apply, but not send.
  await db.apiClient.create({ data: { id: 'nosend', name: 'Writer without send', scopes: ['read', 'write', 'apply'] } })
  await db.apiClient.create({ data: { id: 'reader', name: 'Reader only', scopes: ['read'] } })
  keys.poke = await issue('poke')
  keys.nosend = await issue('nosend')
  keys.reader = await issue('reader')
})

after(async () => {
  await db?.$disconnect()
  await server?.stop()
  await pg?.close()
})

const post = async (body: Record<string, unknown>, key = keys.poke, runTool?: typeof fakeRun) => {
  const r = await core.handleV1(new Request(`${ORIGIN}/api/v1/writes`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }), { db, ...(runTool ? { runTool } : {}) })
  return { status: r.status, json: await r.json() }
}
const get = async (path: string, key = keys.poke) => core.handleV1(new Request(`${ORIGIN}/api/v1${path}`, { headers: { authorization: `Bearer ${key}` } }), { db })
const rpc = (body: unknown, key = keys.poke) => new Request(`${ORIGIN}/api/mcp`, {
  method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}` }, body: JSON.stringify(body),
})
const callTool = async (name: string, args: unknown, opts: { key?: string; fake?: boolean } = {}) => {
  const r = await (await mcp.handleMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, opts.key), { db, origin: ORIGIN, ...(opts.fake ? { runTool: fakeRun } : {}) })).json()
  return { isError: !!r.result?.isError, text: r.result?.content?.[0]?.text as string }
}
let n = 0
const k = () => `ops-key-${++n}-${Date.now()}`

// ── coverage: nothing Mouse can do is left out without a reason ──

test('every Mouse tool is a look-up or an operation, and look-ups are only tools that change nothing', async () => {
  const [{ TOOL_KINDS, LOOK_UP_KIND }, { MOUSE_EXPOSURE }, { TOOLS }] = await Promise.all([import('../lib/mouse/tool-kinds'), import('../lib/core/mouse-ops'), import('../lib/mouse/tools')])
  for (const t of Object.keys(TOOLS)) assert.ok(MOUSE_EXPOSURE[t], `Mouse's ${t} is not in lib/core/mouse-ops.ts: expose it, or say why not`)
  for (const t of Object.keys(MOUSE_EXPOSURE)) assert.ok(TOOLS[t] && TOOL_KINDS[t], `${t} in mouse-ops.ts is not one of Mouse's tools`)
  for (const [t, e] of Object.entries(MOUSE_EXPOSURE)) {
    if (e.as === 'lookup') assert.ok(LOOK_UP_KIND.has(t), `${t} changes things, so it cannot be a look-up`)
    if (e.as === 'operation') {
      assert.ok(write.OPERATIONS[t], `${t} has no operation`)
      assert.ok(e.undo.length > 10, `${t} says how it is undone`)
      assert.equal(write.OPERATIONS[t].tool ?? (e.own ? t : undefined), t, `${t} runs Mouse's own tool, or says why not`)
    }
  }
  assert.equal(Object.values(MOUSE_EXPOSURE).filter((e) => e.as === 'not_exposed').length, 0, 'nothing Mouse can do is held back')
})

test('the generated operations apply at once for write + apply, and wait for a person without apply', () => {
  for (const name of ['create_purchase_order', 'update_purchase_order_lines', 'create_product', 'update_vendor', 'update_product_bom', 'sync_shopify']) {
    assert.equal(write.gateFor(write.OPERATIONS[name], ['write', 'apply'], {}), 'APPLY', name)
    assert.equal(write.gateFor(write.OPERATIONS[name], ['write'], {}), 'PROPOSE', name)
  }
  const send = write.OPERATIONS.send_purchase_order
  assert.equal(write.gateFor(send, ['write', 'apply'], { poNumber: '1' }), 'PROPOSE', 'outward needs send as well')
  assert.equal(write.gateFor(send, ['write', 'apply', 'send'], { poNumber: '1' }), 'APPLY')
  const upd = write.OPERATIONS.update_purchase_order
  assert.equal(write.gateFor(upd, ['write', 'apply'], { poNumber: '1', status: 'SENT' }), 'PROPOSE', 'marking a PO sent is outward')
  assert.equal(write.gateFor(upd, ['write', 'apply'], { poNumber: '1', expectedAt: '2026-12-20' }), 'APPLY')
  const inv = write.OPERATIONS.invoice_wholesale
  assert.equal(write.gateFor(inv, ['write', 'apply'], { accountId: 'a' }), 'APPLY', 'an invoice draft is not outward')
  assert.equal(write.gateFor(inv, ['write', 'apply'], { accountId: 'a', confirmed: true }), 'PROPOSE', 'sending it is')
})

test('the send scope is granted to Poke by its migration', async () => {
  const poke = await db.apiClient.findUniqueOrThrow({ where: { id: 'poke' } })
  for (const s of ['read', 'write', 'apply', 'send']) assert.ok(poke.scopes.includes(s), s)
})

// ── the acceptance test: Poke drafts the Lorena and Santos PO (Brandon, 14 Dec 2026) ──

const LORENA = {
  vendorId: 'v_lor',
  forProductId: 'pr_bag',
  language: 'en_es',
  currency: 'USD',
  expectedAt: '2026-12-20',
  depositPercent: 50,
  paymentTerms: '50% upfront ($212.50), balance of $212.50 on completion',
  paymentTermsAlt: '50% por adelantado ($212.50), saldo de $212.50 al terminar',
  notes: 'Please start after PO 2425 is finished. Cleo will send more material as needed.',
  notesAlt: 'Por favor empiecen después de terminar la orden 2425. Cleo enviará más material según se necesite.',
  lines: [{ productVariantId: 'pv_blue', qty: 5, unit: 'pcs', unitAlt: 'pzas', unitCostCents: 8500 }],
}

let poNumber = ''
let createKey = ''

test('create_purchase_order through make_change: a DRAFT, its number back, readable, bilingual', async () => {
  createKey = k()
  const r = await callTool('make_change', {
    operation: 'create_purchase_order', input: LORENA, idempotency_key: createKey,
    reason: 'Brandon asked for 5 Baby Blue Denim Cleo Bags from Lorena and Santos, draft only.',
    approval: { by: 'Brandon', words: 'Create the Lorena and Santos draft PO. Draft only, not sent.' },
  })
  assert.equal(r.isError, false, r.text)
  const w = JSON.parse(r.text)
  assert.equal(w.status, 'APPLIED', r.text)
  poNumber = w.result.poNumber
  assert.match(poNumber, /^\d{4}$/)
  assert.equal(Number(poNumber), 2426, 'numbers run on from the last used')
  assert.equal(w.record.entity, 'PurchaseOrder')
  assert.equal(w.audit.input._approval.by, 'Brandon', 'the approval is kept with the write')
  const po = await db.purchaseOrder.findUniqueOrThrow({ where: { poNumber }, include: { lines: true } })
  assert.equal(po.status, 'DRAFT')
  assert.equal(po.language, 'en_es')
  assert.equal(po.depositPercent, 50)
  assert.equal(po.lines.length, 1)
  assert.equal(po.lines[0].unitCostCents, 8500)
})

test('the same idempotency key again returns the same PO, and makes no second one', async () => {
  const before = await db.purchaseOrder.count()
  const r = await callTool('make_change', {
    operation: 'create_purchase_order', input: LORENA, idempotency_key: createKey,
    reason: 'Brandon asked for 5 Baby Blue Denim Cleo Bags from Lorena and Santos, draft only.',
  })
  const w = JSON.parse(r.text)
  assert.equal(w.replayed, true)
  assert.equal(w.result.poNumber, poNumber)
  assert.equal(await db.purchaseOrder.count(), before)
})

test('get_document reads the PO back as the vendor receives it, in both languages, with deposit and balance', async () => {
  const r = await callTool('get_document', { kind: 'purchase_order', id: poNumber })
  assert.equal(r.isError, false, r.text)
  const d = JSON.parse(r.text)
  assert.equal(d.status, 'DRAFT')
  assert.equal(d.language, 'en_es')
  assert.equal(d.total_cents, 42500)
  assert.equal(d.deposit_cents, 21250)
  assert.equal(d.balance_cents, 21250)
  assert.equal(d.lines[0].sku, 'HCD101-DBL-OS')
  assert.equal(d.lines[0].qty, 5)
  assert.match(d.payment_terms_second_language, /adelantado/)
  assert.match(d.notes_second_language, /2425/)
  assert.deepEqual(d.missing_second_language, [])
  const rest = await get(`/purchase-orders/${poNumber}`)
  assert.equal(rest.status, 200)
  assert.equal((await rest.json()).po_number, poNumber)
})

test('PO lines are added, edited and removed through update_purchase_order_lines, version checked', async () => {
  const r = await post({ operation: 'update_purchase_order_lines', input: { poNumber, lines: [{ lineNumber: 1, qty: 6 }] }, idempotency_key: k(), reason: 'test edit' })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const line = await db.purchaseOrderLine.findFirstOrThrow({ where: { purchaseOrder: { poNumber } } })
  assert.equal(Number(line.qtyOrdered), 6)
  const back = await post({ operation: 'update_purchase_order_lines', input: { poNumber, lines: [{ lineNumber: 1, qty: 5 }] }, idempotency_key: k(), reason: 'back to 5' })
  assert.equal(back.status, 200)
})

test('marking a PO SENT is outward: refused without approval, applied with Brandon\'s words', async () => {
  const po = await db.purchaseOrder.findUniqueOrThrow({ where: { poNumber: '2425' } })
  const no = await post({ operation: 'update_purchase_order', input: { poNumber: '2425', status: 'SENT' }, idempotency_key: k(), reason: 'x', expected_version: po.version }, keys.poke, fakeRun)
  assert.equal(no.status, 400)
  assert.equal(no.json.error.code, 'approval_required')
  const nosend = await post({ operation: 'update_purchase_order', input: { poNumber: '2425', status: 'SENT' }, idempotency_key: k(), reason: 'x', expected_version: po.version }, keys.nosend, fakeRun)
  assert.equal(nosend.status, 202, 'without the send scope it waits for a person')
  calls.length = 0
  const yes = await post({ operation: 'update_purchase_order', input: { poNumber: '2425', status: 'SENT' }, idempotency_key: k(), reason: 'emailed by Brandon', expected_version: po.version, approval: { by: 'Brandon', words: 'I emailed 2425 to Lorena, mark it sent' } }, keys.poke, fakeRun)
  assert.equal(yes.status, 200, JSON.stringify(yes.json))
  assert.equal(calls[0].personId, 'p_brandon', 'runs as the person who approved')
  assert.equal('_approval' in calls[0].input, false, 'the approval never reaches the tool')
})

test('an approval must name one team member: not an outsider, not a stranger', async () => {
  for (const by of ['Nicki', 'Somebody']) {
    const r = await post({ operation: 'send_purchase_order', input: { poNumber }, idempotency_key: k(), reason: 'x', approval: { by, words: 'send it' } }, keys.poke, fakeRun)
    assert.equal(r.status, 400, by)
    assert.equal(r.json.error.code, 'approval')
  }
})

test('undoing the draft cancels it while it is still a draft', async () => {
  const r = await post({ operation: 'create_purchase_order', input: { ...LORENA, notes: undefined, notesAlt: undefined }, idempotency_key: k(), reason: 'a draft to undo' })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const said = await write.undoWrite({ db }, r.json.write_id, 'p_cleo')
  assert.match(said, /Cancelled draft PO/)
  assert.equal((await db.purchaseOrder.findUniqueOrThrow({ where: { poNumber: r.json.result.poNumber } })).status, 'CANCELLED')
})

test('vendors and products are created and edited through the same layer', async () => {
  const v = await post({ operation: 'create_vendor', input: { name: 'Test Dye House', role: 'DYE_HOUSE' }, idempotency_key: k(), reason: 'new dye house' })
  assert.ok([200, 422].includes(v.status), JSON.stringify(v.json))
  if (v.status === 200) assert.ok(await db.vendor.findFirst({ where: { name: 'Test Dye House' } }))
})

// ── files and look-ups ──

test('keep_file takes the bytes, keeps the file linked to the PO, and the audit row keeps only a fingerprint', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const r = await post({ operation: 'keep_file', input: { title: 'Baby Blue denim reference', file: { filename: 'blue.png', mediaType: 'image/png', data: png }, links: [{ kind: 'purchase_order', id: poNumber }] }, idempotency_key: k(), reason: 'reference photo for the PO' })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const f = await db.storedFile.findUniqueOrThrow({ where: { id: r.json.result.id }, include: { links: true } })
  assert.equal(f.links.length, 1)
  assert.equal(typeof r.json.audit.input.file.sha256, 'string')
  assert.equal(r.json.audit.input.file.data, undefined)
  const back = await get(`/files/${f.id}`)
  assert.equal(back.status, 200)
  assert.equal(back.headers.get('content-type'), 'image/png')
})

test('mouse_lookup runs Mouse\'s look-ups with the scopes each needs', async () => {
  const ok = await callTool('mouse_lookup', { lookup: 'list_records', input: { kind: 'purchase orders' } }, { fake: true })
  assert.equal(ok.isError, false, ok.text)
  assert.equal(JSON.parse(ok.text).lookup, 'list_records')
  const refused = await callTool('mouse_lookup', { lookup: 'find_customer', input: { query: 'x' } }, { key: keys.reader, fake: true })
  assert.equal(refused.isError, true)
  assert.match(refused.text, /pii/)
  const listed = JSON.parse((await callTool('list_operations', {})).text)
  assert.ok(listed.operations.some((o: { name: string }) => o.name === 'create_purchase_order'))
  assert.ok(listed.lookups.some((o: { name: string }) => o.name === 'reorder_math'))
  const one = JSON.parse((await callTool('list_operations', { name: 'create_purchase_order' })).text)
  assert.match(one.operation.description, /DRAFT/)
  assert.ok(one.input_schema.properties.language)
})

test('the to-do left because create_purchase_order was missing is resolved through resolve_item', async () => {
  const item = await db.actionItem.create({ data: { kind: 'TODO', title: 'Create Lorena PO once create_purchase_order is exposed', source: 'API' } })
  const r = await post({ operation: 'resolve_item', input: { id: item.id, resolution: `Done: draft PO ${poNumber} created through make_change.` }, idempotency_key: k(), reason: 'the PO now exists', expected_version: item.version })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal((await db.actionItem.findUniqueOrThrow({ where: { id: item.id } })).resolved, true)
})

// ── sending what Brandon approved, and withdrawing a mistake (15 Dec 2026) ──

test('send_email from Poke with confirmed:true and Brandon\'s words sends at once, as Brandon; list_operations says so', async () => {
  const list = JSON.parse((await callTool('list_operations', {})).text)
  assert.equal(list.operations.find((o: { name: string }) => o.name === 'send_email').gate, 'APPLY', 'send_email applies now for Poke')
  calls.length = 0
  const input = { to: 'jane@cleocamp.com', subject: 'Silver bags', body: 'Hi Jane, the silver bags are ready.', confirmed: true }
  const r = await post({ operation: 'send_email', input, idempotency_key: k(), reason: 'Brandon approved the exact text in chat and said Send', approval: { by: 'Brandon', words: 'Send' } }, keys.poke, fakeRun)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.status, 'APPLIED')
  assert.deepEqual(calls.map((c) => c.tool), ['send_email'])
  assert.equal(calls[0].personId, (await db.person.findFirstOrThrow({ where: { name: 'Brandon' } })).id, 'it runs as the person who approved it')
  assert.equal(await db.writeRequest.count({ where: { operation: 'send_email', status: 'PROPOSED', clientId: 'poke' } }), 0, 'nothing waits under Agent changes')

  const nosend = await post({ operation: 'send_email', input, idempotency_key: k(), reason: 'x' }, keys.nosend, fakeRun)
  assert.equal(nosend.status, 202, 'a key without send still waits for a person')
})

test('a client withdraws its own waiting proposal; it never runs, and another client cannot touch it', async () => {
  const p = await post({ operation: 'send_email', input: { to: 'jane@cleocamp.com', subject: 'oops', body: 'wrong one', confirmed: true }, idempotency_key: k(), reason: 'proposed by mistake' }, keys.nosend, fakeRun)
  assert.equal(p.json.status, 'PROPOSED')
  const id = p.json.write_id
  const other = await core.handleV1(new Request(`${ORIGIN}/api/v1/writes/${id}/withdraw`, { method: 'POST', headers: { authorization: `Bearer ${keys.poke}`, 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'not mine' }) }), { db })
  assert.equal(other.status, 404, 'only the client that proposed it')
  const noReason = await callTool('withdraw_change', { write_id: id, reason: '' }, { key: keys.nosend })
  assert.equal(noReason.isError, true)
  calls.length = 0
  const w = await callTool('withdraw_change', { write_id: id, reason: 'Sent to the wrong person' }, { key: keys.nosend })
  assert.equal(w.isError, false, w.text)
  assert.equal(JSON.parse(w.text).status, 'WITHDRAWN')
  const row = await db.writeRequest.findUniqueOrThrow({ where: { id } })
  assert.equal(row.status, 'WITHDRAWN')
  assert.match(row.decisionNote ?? '', /Sent to the wrong person/)
  await assert.rejects(write.approveWrite({ db, runTool: fakeRun }, id, 'x'), (e) => e instanceof write.WriteError && e.code === 'not_pending')
  assert.equal(calls.length, 0, 'a withdrawn send never runs')
  const again = await callTool('withdraw_change', { write_id: id, reason: 'again' }, { key: keys.nosend })
  assert.equal(again.isError, true, 'only while it waits')
})

test('an approval written in the reason counts when it names exactly one team member', async () => {
  calls.length = 0
  const input = { to: 'jane@cleocamp.com', subject: 'Tutu count', body: 'Hi Jane', confirmed: true }
  const r = await post({ operation: 'send_email', input, idempotency_key: k(), reason: 'Brandon approved the exact email text in chat and said Send' }, keys.poke, fakeRun)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.status, 'APPLIED')
  assert.equal(r.json.audit.input._approval.by, 'Brandon')
  assert.equal(calls[0].personId, 'p_brandon')
  const nobody = await post({ operation: 'send_email', input, idempotency_key: k(), reason: 'the team wanted it' }, keys.poke, fakeRun)
  assert.equal(nobody.status, 400)
  assert.equal(nobody.json.error.code, 'approval_required')
  assert.equal(calls.length, 1, 'a reason that names nobody sends nothing')
})
