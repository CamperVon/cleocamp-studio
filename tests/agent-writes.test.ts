import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'

/**
 * Agent writes, Phase 2 (13 Dec 2026): POST /api/v1/writes and make_change,
 * the gates, the audit log, the approval queue, and research-task parity
 * with the retired /api/muse. Real Mouse tools run where they need nothing
 * outside the database; the rest get a stand-in runner. Every migration is
 * applied to an in-memory PGlite; the real database is never touched.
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
let notes: typeof import('../lib/mouse/notes')

/** Stand-in for Mouse's tools: records each call and answers as told. */
const calls: Array<{ tool: string; input: Record<string, unknown>; personId: string | null }> = []
let answer: (tool: string, input: Record<string, unknown>) => unknown = () => ({ updated: true })
const fakeRun = async (tool: string, input: Record<string, unknown>, personId: string | null) => { calls.push({ tool, input, personId }); return answer(tool, input) }

before(async () => {
  pg = new PGlite()
  const root = new URL('../prisma/migrations/', import.meta.url)
  for (const f of (await readdir(root, { withFileTypes: true })).filter((f) => f.isDirectory()).map((f) => f.name).sort()) await pg.exec(await readFile(new URL(`${f}/migration.sql`, root), 'utf8'))
  const port = 50000 + Math.floor(Math.random() * 5000)
  server = new PGLiteSocketServer({ db: pg, port })
  await server.start()
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres`, max: 1 }) })
  // Mouse's own tools and lib/muse use the app's db: make it this one before anything loads it.
  ;(globalThis as unknown as { prisma: PrismaClient }).prisma = db
  core = await import('../lib/core/http')
  write = await import('../lib/core/write')
  mcp = await import('../lib/mcp/server')
  notes = await import('../lib/mouse/notes')
  const { newKey } = await import('../lib/core/auth')
  const issue = async (clientId: string) => { const k = newKey(); await db.apiKey.create({ data: { clientId, keyHash: k.hash, prefix: k.prefix } }); return k.key }

  await db.vendor.create({ data: { id: 'v_lor', name: 'Lorena', role: 'MANUFACTURER' } })
  await db.component.create({ data: { id: 'c_silver', name: 'Silver Cleo leather', category: 'MATERIAL', vendorId: 'v_lor', unitOfMeasure: 'skins', unitCostCents: 4200 } })
  await db.person.create({ data: { id: 'p_cleo', name: 'Cleo' } })
  await db.apiClient.create({ data: { id: 'reader', name: 'Reader only', scopes: ['read'] } })
  // A client that may write but not apply: its PO, stock and component changes wait.
  await db.apiClient.create({ data: { id: 'gated', name: 'Writer without apply', scopes: ['read', 'write'] } })
  keys.poke = await issue('poke')
  keys.reader = await issue('reader')
  keys.gated = await issue('gated')
})

after(async () => {
  await db?.$disconnect()
  await server?.stop()
  await pg?.close()
})

const v1 = (path: string, init: { method?: string; body?: unknown; key?: string } = {}) =>
  core.handleV1(new Request(`${ORIGIN}/api/v1${path}`, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${init.key ?? keys.poke}`, 'content-type': 'application/json' },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  }), { db, runTool: fakeRun })
const post = async (body: Record<string, unknown>, key?: string, real = false) => {
  const r = real
    ? await core.handleV1(new Request(`${ORIGIN}/api/v1/writes`, { method: 'POST', headers: { authorization: `Bearer ${key ?? keys.poke}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }), { db })
    : await v1('/writes', { method: 'POST', body, key })
  return { status: r.status, json: await r.json() }
}
let n = 0
const k = () => `test-key-${++n}-${Date.now()}`

// ── the gates ──

test('Poke holds the write scope; a read-only client is refused before anything is stored', async () => {
  assert.ok((await db.apiClient.findUniqueOrThrow({ where: { id: 'poke' } })).scopes.includes('write'), 'the migration grants it')
  const before = await db.writeRequest.count()
  const r = await post({ operation: 'add_note', input: { content: 'x', supersedes: 'none' }, idempotency_key: k(), reason: 'test' }, keys.reader)
  assert.equal(r.status, 403)
  assert.equal(r.json.error.code, 'scope')
  assert.equal(await db.writeRequest.count(), before)
})

test('add_note runs Mouse\'s own tool, is marked as an outside assistant\'s, and replays by its key', async () => {
  const key = k()
  const body = { operation: 'add_note', input: { content: 'Lorena has 12 silver skins left after the December cut.', entityType: 'COMPONENT', entityId: 'c_silver', supersedes: 'none' }, idempotency_key: key, reason: 'Lorena said so on the phone', source_ref: 'call 13 Dec' }
  const r = await post(body, undefined, true)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.status, 'APPLIED')
  const note = await db.note.findUniqueOrThrow({ where: { id: r.json.result.id } })
  assert.equal(note.source, 'API')
  assert.match(notes.noteLine(note, new Map()), /written by an outside assistant/)
  const again = await post(body, undefined, true)
  assert.equal(again.json.replayed, true)
  assert.equal(again.json.write_id, r.json.write_id)
  assert.equal(await db.note.count({ where: { content: { startsWith: body.input.content } } }), 1, 'the replay wrote nothing')
  assert.equal(note.content, `${body.input.content} [from Poke]`, 'the note says which assistant wrote it')
  const clash = await post({ ...body, input: { ...body.input, content: 'something else' } }, undefined, true)
  assert.equal(clash.status, 409)
  assert.equal(clash.json.error.code, 'idempotency_conflict')
  const audit = await db.writeRequest.findUniqueOrThrow({ where: { id: r.json.write_id } })
  assert.deepEqual([audit.clientId, audit.reason, audit.sourceRef, audit.gate, audit.recordEntity, audit.recordId], ['poke', 'Lorena said so on the phone', 'call 13 Dec', 'APPLY', 'Note', note.id])
  const log = await db.changeLog.findFirst({ where: { entity: 'WriteRequest', rowId: audit.id } })
  assert.ok(log, 'the write request itself is in the change log')
})

test('a dry run checks everything and changes nothing', async () => {
  const before = [await db.writeRequest.count(), await db.orderRecord.count()]
  const r = await post({ operation: 'record_order', input: { merchant: 'Uline', orderNumber: 'U-1', orderedAt: '2026-12-13', items: [{ description: 'Packing tape', quantity: 36 }], totalCents: 8900 }, idempotency_key: k(), reason: 'bought tape', dry_run: true })
  assert.equal(r.status, 200)
  assert.equal(r.json.dry_run, true)
  assert.equal(r.json.would, 'apply now')
  assert.deepEqual([await db.writeRequest.count(), await db.orderRecord.count()], before)
  const bad = await post({ operation: 'record_order', input: { merchant: 'Uline' }, idempotency_key: k(), reason: 'x', dry_run: true })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error.code, 'invalid_input')
})

test('record_order: a purchase Poke made is recorded once, readable, updatable by version, and undoable', async () => {
  const r = await post({ operation: 'record_order', input: { merchant: 'Uline', orderNumber: 'U-2', orderedAt: '2026-12-13', items: [{ description: 'Packing tape', quantity: 36, unitPriceCents: 247 }], totalCents: 8892, carrier: 'UPS' }, idempotency_key: k(), reason: 'bought tape for the studio' })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const id = r.json.result.id
  const dup = await post({ operation: 'record_order', input: { merchant: 'Uline', orderNumber: 'U-2', orderedAt: '2026-12-13', items: [{ description: 'Packing tape', quantity: 36 }], totalCents: 8892 }, idempotency_key: k(), reason: 'again' })
  assert.equal(dup.status, 422)
  assert.equal(dup.json.status, 'FAILED')
  const read = await (await v1(`/entities/OrderRecord/${id}`)).json()
  const version = read._meta?.version ?? read.record?._meta?.version
  assert.equal(typeof version, 'number', JSON.stringify(read).slice(0, 300))
  const noVersion = await post({ operation: 'update_order_record', input: { id, trackingNumber: '1Z999' }, idempotency_key: k(), reason: 'tracking came' })
  assert.equal(noVersion.status, 400)
  const ok = await post({ operation: 'update_order_record', input: { id, trackingNumber: '1Z999' }, idempotency_key: k(), reason: 'tracking came', expected_version: version })
  assert.equal(ok.status, 200)
  const stale = await post({ operation: 'update_order_record', input: { id, status: 'DELIVERED' }, idempotency_key: k(), reason: 'arrived', expected_version: version })
  assert.equal(stale.status, 409)
  assert.equal(stale.json.error.code, 'stale')
  assert.equal(stale.json.error.current.trackingNumber, '1Z999', 'the current record comes back with the refusal')
  const said = await write.undoWrite({ db }, r.json.write_id, 'p_cleo')
  assert.match(said, /entered by mistake/)
  assert.ok((await db.orderRecord.findUniqueOrThrow({ where: { id } })).deletedAt, 'soft deleted, never removed')
  assert.equal((await db.writeRequest.findUniqueOrThrow({ where: { id: r.json.write_id } })).status, 'UNDONE')
})

test('a proposal waits for a person, runs as them when approved, and goes stale if the record moved', async () => {
  const c = await db.component.findUniqueOrThrow({ where: { id: 'c_silver' } })
  calls.length = 0
  answer = () => ({ updated: true })
  const r = await post({ operation: 'update_component', input: { id: 'c_silver', unitCostCents: 3900 }, idempotency_key: k(), reason: 'Lorena quoted $39 a skin', expected_version: c.version }, keys.gated)
  assert.equal(r.status, 202, JSON.stringify(r.json))
  assert.equal(r.json.status, 'PROPOSED')
  assert.equal(calls.length, 0, 'nothing ran yet')
  const done = await write.approveWrite({ db, runTool: fakeRun }, r.json.write_id, 'p_cleo', 'yes, she told me too')
  assert.equal(done.status, 'APPLIED')
  assert.deepEqual(calls.map((x) => [x.tool, x.personId]), [['update_component', 'p_cleo']])
  const back = await (await v1(`/writes/${r.json.write_id}`, { key: keys.gated })).json()
  assert.equal(back.status, 'APPLIED')

  const c2 = await db.component.findUniqueOrThrow({ where: { id: 'c_silver' } })
  const p = await post({ operation: 'update_component', input: { id: 'c_silver', leadTimeDays: 21 }, idempotency_key: k(), reason: 'lead time', expected_version: c2.version }, keys.gated)
  await db.component.update({ where: { id: 'c_silver' }, data: { leadTimeDays: 14 } })
  const stale = await write.approveWrite({ db, runTool: fakeRun }, p.json.write_id, 'p_cleo')
  assert.equal(stale.status, 'STALE')
  assert.equal(calls.length, 1, 'a stale proposal never runs')
  const q = await post({ operation: 'update_component', input: { id: 'c_silver', leadTimeDays: 30 }, idempotency_key: k(), reason: 'x', expected_version: (await db.component.findUniqueOrThrow({ where: { id: 'c_silver' } })).version }, keys.gated)
  await write.rejectWrite(db, q.json.write_id, 'p_cleo', 'no')
  assert.equal((await db.writeRequest.findUniqueOrThrow({ where: { id: q.json.write_id } })).status, 'REJECTED')
  await assert.rejects(write.approveWrite({ db, runTool: fakeRun }, q.json.write_id, 'p_cleo'), (e) => e instanceof write.WriteError && e.code === 'not_pending')
})

test('when Mouse\'s tool refuses, the write is FAILED with Mouse\'s reason', async () => {
  answer = () => ({ error: 'That to-do is already closed.' })
  const item = await db.actionItem.create({ data: { kind: 'TODO', title: 'Count the skins' } })
  const r = await post({ operation: 'resolve_item', input: { id: item.id, resolution: 'done' }, idempotency_key: k(), reason: 'counted', expected_version: item.version })
  assert.equal(r.status, 422, JSON.stringify(r.json))
  assert.equal(r.json.status, 'FAILED')
  assert.equal(r.json.result.error, 'That to-do is already closed.')
})

// ── research tasks: parity with the retired /api/muse ──

test('research: the task loop runs through the service layer, and the report reads back as the team sees it', async () => {
  const t = await db.researchTask.create({ data: { title: 'Buy: packing tape', brief: 'Clear packing tape, 36 rolls, ship to the studio.', records: [{ kind: 'component', id: 'c_silver' }] as never } })
  const other = await db.researchTask.create({ data: { title: 'Another', brief: 'x' } })
  const ref = await db.storedFile.create({ data: { title: 'Spec', filename: 'spec.pdf', mediaType: 'application/pdf', sizeBytes: 9, data: Buffer.from('%PDF-1.4\n').toString('base64') } })
  await db.researchTask.update({ where: { id: t.id }, data: { fileIds: [ref.id] } })

  const list = await (await v1('/research?status=open')).json()
  assert.ok(list.tasks.some((x: { id: string }) => x.id === t.id))
  const got = await (await v1(`/research/${t.id}`)).json()
  assert.equal(got.brief, 'Clear packing tape, 36 rolls, ship to the studio.')
  assert.equal(got.files[0].url, `${ORIGIN}/api/v1/research/${t.id}/files/${ref.id}`)
  assert.equal(got.ourCosts[0].componentId, 'c_silver')
  assert.ok((await db.researchTask.findUniqueOrThrow({ where: { id: t.id } })).pickedUpAt, 'reading it is picking it up')
  assert.equal(got.version, (await db.researchTask.findUniqueOrThrow({ where: { id: t.id } })).version)
  const file = await v1(`/research/${t.id}/files/${ref.id}`)
  assert.equal(file.headers.get('content-type'), 'application/pdf')
  assert.equal((await v1(`/research/${other.id}/files/${ref.id}`)).status, 404, 'only a file on that task')

  // A purchase question goes to the team; their answer shows on the next read.
  const ask = await post({ operation: 'ask_research_question', input: { task_id: t.id, question: 'OK to spend $89 at Uline?' }, idempotency_key: k(), reason: 'need approval to buy' })
  assert.equal(ask.status, 200, JSON.stringify(ask.json))
  assert.equal(ask.json.result.status, 'pending')
  const q = await db.researchQuestion.findUniqueOrThrow({ where: { id: ask.json.result.id } })
  await db.actionItem.update({ where: { id: q.actionItemId! }, data: { resolved: true, resolvedAt: new Date(), resolutionNote: 'Yes, go ahead.' } })
  const after = await (await v1(`/research/${t.id}`)).json()
  assert.deepEqual([after.questions[0].status, after.questions[0].answer], ['answered', 'Yes, go ahead.'])

  // The report: version required, stale refused, attachments kept, read back whole.
  const report = {
    task_id: t.id, summary: 'Bought 36 rolls at Uline.', report: '# Tape\nUline, $2.47 a roll.',
    sources: [{ name: 'Uline', url: 'https://example.com/tape', price: 2.47, currency: 'USD', unit: 'roll' }],
    comparisons: [{ componentId: 'c_silver', item: 'Silver skins', source: 'Another tannery', url: 'https://example.com/skins', price: 39, currency: 'USD', unit: 'skins' }],
    attachments: [{ filename: 'receipt.pdf', mediaType: 'application/pdf', data: Buffer.from('%PDF-1.4 receipt').toString('base64') }],
  }
  const noV = await post({ operation: 'post_research_report', input: report, idempotency_key: k(), reason: 'done' })
  assert.equal(noV.status, 400)
  const bad = await post({ operation: 'post_research_report', input: { ...report, attachments: [{ filename: 'x.pdf', mediaType: 'application/pdf', data: Buffer.from('not a pdf').toString('base64') }] }, idempotency_key: k(), reason: 'done', expected_version: after.version })
  assert.equal(bad.status, 400)
  assert.match(bad.json.error.message, /not a application\/pdf/)
  const posted = await post({ operation: 'post_research_report', input: report, idempotency_key: k(), reason: 'done', expected_version: after.version })
  assert.equal(posted.status, 200, JSON.stringify(posted.json))
  const audit = await db.writeRequest.findUniqueOrThrow({ where: { id: posted.json.write_id } })
  assert.equal(typeof (audit.input as { attachments: Array<{ sha256: string }> }).attachments[0].sha256, 'string', 'the audit row keeps a fingerprint, not the bytes')
  const back = await (await v1(`/research/${t.id}`)).json()
  assert.equal(back.status, 'reported')
  assert.equal(back.report.summary, 'Bought 36 rolls at Uline.')
  assert.equal(back.report.report, '# Tape\nUline, $2.47 a roll.')
  assert.equal(back.report.sources[0].price, '2.47')
  assert.equal(back.report.comparisons[0].componentId, 'c_silver')
  assert.equal(back.report.attachments[0].title.startsWith('receipt.pdf'), true)
  const att = await v1(new URL(back.report.attachments[0].url).pathname.replace('/api/v1', ''))
  assert.equal(Buffer.from(await att.arrayBuffer()).toString(), '%PDF-1.4 receipt')
  // What the Muse page reads: the same row, and the file linked to the task.
  const row = await db.researchTask.findUniqueOrThrow({ where: { id: t.id } })
  assert.deepEqual([row.status, row.summary], ['REPORTED', 'Bought 36 rolls at Uline.'])
  assert.equal(await db.storedFileLink.count({ where: { kind: 'research-report', recordId: t.id } }), 1)

  const stale = await post({ operation: 'post_research_report', input: { ...report, summary: 'v2' }, idempotency_key: k(), reason: 'fix', expected_version: after.version })
  assert.equal(stale.status, 409)
  const replaced = await post({ operation: 'post_research_report', input: { ...report, summary: 'v2', attachments: [] }, idempotency_key: k(), reason: 'fix', expected_version: back.version })
  assert.equal(replaced.status, 200)
  assert.equal(await db.storedFileLink.count({ where: { kind: 'research-report', recordId: t.id } }), 0, 'an empty list clears the old attachments')

  await db.researchTask.update({ where: { id: t.id }, data: { status: 'CLOSED' } })
  const closed = await post({ operation: 'ask_research_question', input: { task_id: t.id, question: 'one more?' }, idempotency_key: k(), reason: 'x' })
  assert.equal(closed.status, 409)
})

// ── MCP ──

const rpc = (body: unknown) => new Request(`${ORIGIN}/api/mcp`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${keys.poke}` },
  body: JSON.stringify(body),
})
const callTool = async (name: string, args: unknown) => {
  const r = await (await mcp.handleMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), { db, origin: ORIGIN, runTool: fakeRun })).json()
  return { isError: !!r.result?.isError, text: r.result?.content?.[0]?.text as string }
}

test('MCP: Poke finds open research with list_research_tasks and writes with make_change, then checks it', async () => {
  const t = await db.researchTask.create({ data: { title: 'Better price on silver', brief: 'Find silver leather.' } })
  const list = JSON.parse((await callTool('list_research_tasks', {})).text)
  assert.ok(list.tasks.some((x: { id: string }) => x.id === t.id))
  const got = JSON.parse((await callTool('get_research_task', { id: t.id })).text)
  const r = await callTool('make_change', { operation: 'post_research_report', input: { task_id: t.id, summary: 'Nothing cheaper.', report: 'Looked at 4 tanneries.' }, idempotency_key: k(), reason: 'finished the search', expected_version: got.version })
  assert.equal(r.isError, false, r.text)
  const w = JSON.parse(r.text)
  assert.equal(w.status, 'APPLIED')
  const checked = JSON.parse((await callTool('check_change', { write_id: w.write_id })).text)
  assert.equal(checked.status, 'APPLIED')
  const stale = await callTool('make_change', { operation: 'post_research_report', input: { task_id: t.id, summary: 'x', report: 'y' }, idempotency_key: k(), reason: 'again', expected_version: got.version })
  assert.equal(stale.isError, true)
  assert.match(stale.text, /stale/)
})

// ── the apply scope (14 Dec 2026): Poke's PO, stock and component changes apply now ──
// These run Mouse's REAL tools, so every check Mouse makes is the one exercised.

const callReal = async (name: string, args: unknown) => {
  const r = await (await mcp.handleMcp(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), { db, origin: ORIGIN })).json()
  return { isError: !!r.result?.isError, text: r.result?.content?.[0]?.text as string }
}

/** A stand-in Shopify: answers the token, the live count and the adjust, and records every adjust. */
function fakeShopify(start: number) {
  const adjusts: Array<{ delta: number; changeFromQuantity: number; idempotencyKey: string }> = []
  let available = start
  const real = globalThis.fetch
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/admin/oauth/access_token')) return new Response(JSON.stringify({ access_token: 'shpat_test', expires_in: 86399 }))
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (/inventoryAdjustQuantities/.test(body.query)) {
      const c = body.variables.input.changes[0]
      adjusts.push({ delta: c.delta, changeFromQuantity: c.changeFromQuantity, idempotencyKey: body.variables.idempotencyKey })
      available += c.delta
      return new Response(JSON.stringify({ data: { inventoryAdjustQuantities: { userErrors: [] } } }))
    }
    if (/inventoryLevel/.test(body.query)) return new Response(JSON.stringify({ data: { inventoryItem: { inventoryLevel: { quantities: [{ name: 'available', quantity: available }] } } } }))
    throw new Error(`unexpected Shopify call: ${body.query?.slice(0, 60)}`)
  }) as typeof fetch
  return { adjusts, now: () => available, restore: () => { globalThis.fetch = real } }
}

test('the apply scope: Poke holds it from the migration, list_operations shows the three as apply-now, and a client without it still proposes', async () => {
  assert.ok((await db.apiClient.findUniqueOrThrow({ where: { id: 'poke' } })).scopes.includes('apply'), 'the migration grants it to Poke')
  const list = JSON.parse((await callReal('list_operations', {})).text)
  const gates = Object.fromEntries(list.operations.map((o: { name: string; gate: string }) => [o.name, o.gate]))
  for (const op of ['update_purchase_order', 'log_inventory_event', 'update_component']) assert.equal(gates[op], 'APPLY', `${op} applies now for Poke`)
  const gatedList = await (await v1('/operations', { key: keys.gated })).json()
  assert.equal(gatedList.operations.find((o: { name: string }) => o.name === 'update_purchase_order').gate, 'PROPOSE', 'without the scope it still waits')
  assert.equal(write.gateFor({ gate: 'PROPOSE' }, ['write', 'apply']), 'PROPOSE', 'an operation not marked for it never applies on the scope')
  assert.equal(write.gateFor({ gate: 'PROPOSE', appliesWithScope: true }, ['apply']), 'PROPOSE', 'apply without write is nothing')
})

test('update_purchase_order from Poke returns APPLIED and changes the PO', async () => {
  const po = await db.purchaseOrder.create({ data: { poNumber: '9425', vendorId: 'v_lor', status: 'SENT' } })
  const r = await callReal('make_change', { operation: 'update_purchase_order', input: { poNumber: '9425', depositPaidAt: '2026-12-12' }, idempotency_key: k(), reason: 'Brandon: 50% deposit paid to Lorena', expected_version: po.version })
  assert.equal(r.isError, false, r.text)
  const w = JSON.parse(r.text)
  assert.equal(w.status, 'APPLIED')
  assert.equal(w.gate, 'APPLY')
  const after = await db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })
  assert.equal(after.depositPaidAt?.toISOString().slice(0, 10), '2026-12-12')
  assert.equal(await db.writeRequest.count({ where: { status: 'PROPOSED', clientId: 'poke' } }), 0, 'nothing waits under Agent changes')

  // check_change reads back the applied result with its audit details.
  const checked = JSON.parse((await callReal('check_change', { write_id: w.write_id })).text)
  assert.equal(checked.status, 'APPLIED')
  assert.equal(checked.record.entity, 'PurchaseOrder')
  assert.equal(checked.record.version_read, po.version)
  assert.equal(checked.audit.client, 'poke')
  assert.equal(checked.audit.reason, 'Brandon: 50% deposit paid to Lorena')
  assert.deepEqual(checked.audit.input, { poNumber: '9425', depositPaidAt: '2026-12-12' })
})

test('what Cleo\'s Muse writes is tagged as its own, never Cleo\'s or Poke\'s, even when Cleo approved it', async () => {
  const client = await db.apiClient.findUniqueOrThrow({ where: { id: 'cleo-muse' } })
  assert.equal(client.personId, 'per_cleo')
  assert.deepEqual([...client.scopes].sort(), [...(await db.apiClient.findUniqueOrThrow({ where: { id: 'poke' } })).scopes, 'send'].filter((s, i, a) => a.indexOf(s) === i).sort(), 'the same reach as Poke')
  await db.person.create({ data: { id: 'per_cleo', name: 'Cleo Camp', active: false } })
  const { newKey } = await import('../lib/core/auth')
  const key = newKey()
  await db.apiKey.create({ data: { clientId: 'cleo-muse', keyHash: key.hash, prefix: key.prefix } })
  const approval = { by: 'Cleo', words: 'yes, log it' }
  const reason = 'Cleo asked'

  const note = await post({ operation: 'add_note', input: { content: 'Silver is on hold.', supersedes: 'none' }, idempotency_key: k(), reason, approval }, key.key, true)
  assert.equal((await db.note.findUniqueOrThrow({ where: { id: note.json.result.id } })).content, "Silver is on hold. [from Cleo's Muse]")

  const todo = await post({ operation: 'create_todo', input: { title: 'Call the dye house about indigo' }, idempotency_key: k(), reason, approval }, key.key, true)
  assert.equal((await db.actionItem.findUniqueOrThrow({ where: { id: todo.json.result.id } })).detail, "[from Cleo's Muse]")

  const prev = process.env.INVENTORY_WRITES
  process.env.INVENTORY_WRITES = 'on'
  const stock = await post({ operation: 'log_inventory_event', input: { componentId: 'c_silver', atVendorId: 'v_lor', type: 'COUNTED', countedQty: 9 }, idempotency_key: k(), reason, approval }, key.key, true)
  if (prev === undefined) delete process.env.INVENTORY_WRITES; else process.env.INVENTORY_WRITES = prev
  assert.equal(stock.json.status, 'APPLIED', JSON.stringify(stock.json))
  const e = await db.inventoryEvent.findFirstOrThrow({ where: { componentId: 'c_silver' }, orderBy: { createdAt: 'desc' } })
  assert.equal(e.createdById, null, 'not filed under Cleo')
  assert.match(e.note ?? '', /\[from Cleo's Muse\]$/)

  const audit = await db.writeRequest.findUniqueOrThrow({ where: { id: stock.json.write_id } })
  assert.equal(audit.clientId, 'cleo-muse')
  const index = await (await v1('', { key: key.key })).json()
  assert.deepEqual([index.client, index.client_name, index.works_for], ['cleo-muse', "Cleo's Muse", 'Cleo Camp'])
})

test('a stale expected_version is refused with nothing written, not even an audit row', async () => {
  const po = await db.purchaseOrder.create({ data: { poNumber: '9426', vendorId: 'v_lor', status: 'SENT' } })
  await db.purchaseOrder.update({ where: { id: po.id }, data: { paymentTerms: 'Net 30' } })
  const before = await db.writeRequest.count()
  const r = await post({ operation: 'update_purchase_order', input: { poNumber: '9426', status: 'RECEIVED', receivedAt: '2026-12-14' }, idempotency_key: k(), reason: 'arrived', expected_version: po.version }, undefined, true)
  assert.equal(r.status, 409)
  assert.equal(r.json.error.code, 'stale')
  assert.equal(await db.writeRequest.count(), before)
  const now = await db.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })
  assert.equal(now.status, 'SENT')
  assert.equal(now.receivedAt, null)
})

test('update_component from Poke returns APPLIED and changes the cost', async () => {
  const c = await db.component.findUniqueOrThrow({ where: { id: 'c_silver' } })
  const r = await post({ operation: 'update_component', input: { id: 'c_silver', unitCostCents: 4100 }, idempotency_key: k(), reason: 'Lorena quoted $41 a skin', expected_version: c.version }, undefined, true)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.status, 'APPLIED')
  assert.equal((await db.component.findUniqueOrThrow({ where: { id: 'c_silver' } })).unitCostCents, 4100)
})

test('log_inventory_event for a component at a vendor updates that vendor\'s stock, once per key, and Mouse\'s duplicate guard still holds', async () => {
  const prev = process.env.INVENTORY_WRITES
  process.env.INVENTORY_WRITES = 'on'
  after(() => { if (prev === undefined) delete process.env.INVENTORY_WRITES; else process.env.INVENTORY_WRITES = prev })
  await db.vendor.create({ data: { id: 'v_empire', name: 'Empire', role: 'MANUFACTURER' } })
  await db.component.create({ data: { id: 'c_jersey', name: 'Black jersey', category: 'MATERIAL', vendorId: 'v_lor', unitOfMeasure: 'yards' } })
  const body = { operation: 'log_inventory_event', input: { componentId: 'c_jersey', atVendorId: 'v_empire', type: 'RECEIVED', deltaQty: 120, note: 'RichLine fabric delivered to Empire' }, idempotency_key: k(), reason: 'Brandon: the fabric landed at Empire' }
  const r = await post(body, undefined, true)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.status, 'APPLIED')
  const at = await db.componentLocationStock.findFirstOrThrow({ where: { componentId: 'c_jersey', atVendorId: 'v_empire' } })
  assert.equal(Number(at.qty), 120)
  assert.equal(Number((await db.component.findUniqueOrThrow({ where: { id: 'c_jersey' } })).onHandQty), 120)

  const again = await post(body, undefined, true)
  assert.equal(again.json.replayed, true)
  assert.equal(await db.inventoryEvent.count({ where: { componentId: 'c_jersey' } }), 1, 'the same key never applies twice')

  const twice = await post({ ...body, idempotency_key: k() }, undefined, true)
  assert.equal(twice.status, 422, 'a new key for the same receipt meets Mouse\'s duplicate check')
  assert.match(twice.json.result.error, /already logged/)
  assert.equal(await db.inventoryEvent.count({ where: { componentId: 'c_jersey' } }), 1)
})

test('log_inventory_event for a finished good moves Mouse\'s count and Shopify\'s together', async () => {
  const prev = process.env.INVENTORY_WRITES
  Object.assign(process.env, { INVENTORY_WRITES: 'on', SHOPIFY_STORE_DOMAIN: 'test-shop.myshopify.com', SHOPIFY_CLIENT_ID: 'id', SHOPIFY_CLIENT_SECRET: 'secret' })
  const shop = fakeShopify(5)
  try {
    if (!(await db.location.findFirst({ where: { isDefault: true } }))) await db.location.create({ data: { name: 'Studio', isDefault: true, shopifyLocationId: 'gid://shopify/Location/1' } })
    else await db.location.updateMany({ where: { isDefault: true }, data: { shopifyLocationId: 'gid://shopify/Location/1' } })
    const p = await db.product.create({ data: { name: 'Cleo Tee' } })
    const v = await db.productVariant.create({ data: { productId: p.id, size: 'M', onHandQty: '5', shopifyInventoryItemId: 'gid://shopify/InventoryItem/77' } })
    await db.inventoryEvent.create({ data: { productVariantId: v.id, type: 'COUNTED', deltaQty: '5', countedQty: '5' } })
    const body = { operation: 'log_inventory_event', input: { productVariantId: v.id, type: 'RECEIVED', deltaQty: 12, note: 'back from the sewer' }, idempotency_key: k(), reason: 'Brandon: 12 Medium tees came in' }
    const r = await post(body, undefined, true)
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.equal(r.json.status, 'APPLIED')
    assert.equal(Number((await db.productVariant.findUniqueOrThrow({ where: { id: v.id } })).onHandQty), 17, 'Mouse\'s count')
    assert.deepEqual(shop.adjusts.map((a) => [a.delta, a.changeFromQuantity]), [[12, 5]], 'Shopify got the same change')
    assert.equal(shop.now(), 17)
    const again = await post(body, undefined, true)
    assert.equal(again.json.replayed, true)
    assert.equal(shop.adjusts.length, 1, 'a repeated key never reaches Shopify twice')
  } finally {
    shop.restore()
    if (prev === undefined) delete process.env.INVENTORY_WRITES; else process.env.INVENTORY_WRITES = prev
  }
})
