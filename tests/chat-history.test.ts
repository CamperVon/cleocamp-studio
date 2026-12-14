import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'
import { newKey } from '../lib/core/auth'
import { handleV1 } from '../lib/core/http'
import { handleMcp } from '../lib/mcp/server'
import { scrubText } from '../lib/mcp/scrub'
import { terms } from '../lib/core/chats'

/**
 * Chat history for outside clients (14 Dec 2026): search, one conversation,
 * recent conversations, the "chats" scope switched off on its own, the audit
 * line, and secrets kept out. Every migration applied to an in-memory PGlite;
 * never the real database.
 */

const ORIGIN = 'https://admin.example.test'
let pg: PGlite
let server: PGLiteSocketServer
let db: PrismaClient
const keys: Record<string, string> = {}
const at = (s: string) => new Date(s)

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

  await db.person.create({ data: { id: 'p_jane', name: 'Jane' } })
  await db.person.create({ data: { id: 'p_cleo', name: 'Cleo' } })
  // 7 Dec, Los Angeles afternoon: an untagged message (from before senders were stored) in a thread that is Jane's main chat.
  await db.chatThread.create({ data: { id: 't_dec7', personId: 'p_jane' } })
  await db.chatMessage.create({ data: { id: 'm1', threadId: 't_dec7', role: 'USER', content: 'Morning! Packing for NYC.', createdAt: at('2026-12-07T17:00:00Z') } })
  await db.chatMessage.create({ data: { id: 'm2', threadId: 't_dec7', role: 'ASSISTANT', content: 'Have a good trip.', createdAt: at('2026-12-07T17:00:05Z') } })
  await db.chatMessage.create({
    data: {
      id: 'm3', threadId: 't_dec7', role: 'USER', createdAt: at('2026-12-07T22:10:00Z'),
      content: 'Here is the Yesterday Tomorrow inventory pull list for the NYC sale: Cleo Tee Black 2 x3, Tutu Pink 1 x2. The wifi password: hunter22x',
      attachments: { create: [{ id: 'a1', filename: 'pull-list.xlsx', mediaType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: 'UEsDBAo=', sizeBytes: 5 }] },
    },
  })
  await db.chatMessage.create({
    data: {
      id: 'm4', threadId: 't_dec7', role: 'ASSISTANT', createdAt: at('2026-12-07T22:10:40Z'),
      content: 'Logged it, Jane: the Yesterday Tomorrow pull is out of stock here and in Shopify (5 pieces).',
      toolCallsJson: [{ name: 'record_inventory_change', input: { sku: 'TCO101-BLK-02', delta: -3, note: 'Yesterday Tomorrow pull' }, status: 'ok' }],
    },
  })
  // Out of range, and a practice chat that should stay out by default.
  await db.chatThread.create({ data: { id: 't_nov', personId: 'p_cleo' } })
  await db.chatMessage.create({ data: { id: 'm5', threadId: 't_nov', role: 'USER', content: 'Yesterday Tomorrow wants line sheets', createdAt: at('2026-11-20T18:00:00Z') } })
  await db.chatThread.create({ data: { id: 't_prac', title: 'Practice' } })
  await db.chatMessage.create({ data: { id: 'm6', threadId: 't_prac', role: 'USER', content: 'Yesterday Tomorrow practice', createdAt: at('2026-12-08T18:00:00Z') } })
  // Tagged with its sender (how messages are stored from 14 Dec), with a card number in it.
  await db.chatThread.create({ data: { id: 't_tag' } })
  await db.chatMessage.create({ data: { id: 'm7', threadId: 't_tag', role: 'USER', personId: 'p_cleo', content: 'Card for the deposit is 4242 4242 4242 4242, SSN 123-45-6789', createdAt: at('2026-12-12T18:00:00Z') } })

  await db.apiClient.create({ data: { id: 'no-chats', name: 'No chats', scopes: ['read', 'write'] } })
  await db.apiClient.create({ data: { id: 'chats-only', name: 'Chats only', scopes: ['chats'] } })
  keys.poke = await issue('poke')
  keys.none = await issue('no-chats')
  keys.chats = await issue('chats-only')
})

after(async () => {
  await db?.$disconnect()
  await server?.stop()
  await pg?.close()
})

const rpc = (body: unknown, key: string) => new Request(`${ORIGIN}/api/mcp`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}` },
  body: JSON.stringify(body),
})
let id = 1
async function call(name: string, args: unknown, key = keys.poke) {
  const r = await (await handleMcp(rpc({ jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name, arguments: args } }, key), { db, origin: ORIGIN })).json()
  const text = r.result.content[0].text as string
  return { isError: !!r.result.isError, text, body: r.result.isError ? null : JSON.parse(text) }
}
const v1 = (path: string, key = keys.poke) => handleV1(new Request(`${ORIGIN}/api/v1${path}`, { headers: { authorization: `Bearer ${key}` } }), { db })

test('the three tools are listed and marked read-only', async () => {
  const listed = await (await handleMcp(rpc({ jsonrpc: '2.0', id: id++, method: 'tools/list' }, keys.poke), { db, origin: ORIGIN })).json()
  for (const n of ['search_chat_history', 'get_chat_thread', 'list_recent_chat_threads']) {
    const t = listed.result.tools.find((x: { name: string }) => x.name === n)
    assert.ok(t, n)
    assert.equal(t.annotations.readOnlyHint, true)
  }
})

test('"Yesterday Tomorrow", 1 to 13 Dec: the 7 Dec pull list and Mouse\'s reply, sender unknown, no practice chat, no November', async () => {
  const { body } = await call('search_chat_history', { query: 'Yesterday Tomorrow', date_from: '2026-12-01', date_to: '2026-12-13' })
  const ids = body.results.map((r: { message_id: string }) => r.message_id)
  assert.deepEqual(ids.sort(), ['m3', 'm4'])
  const list = body.results.find((r: { message_id: string }) => r.message_id === 'm3')
  assert.equal(list.thread_id, 't_dec7')
  assert.equal(list.role, 'user')
  assert.equal(list.sender, 'unknown')
  assert.equal(list.sender_source, 'not_tagged')
  assert.equal(list.timestamp, '2026-12-07T22:10:00.000Z')
  assert.equal(list.conversation_of.name, 'Jane')
  assert.match(list.text, /inventory pull list for the NYC sale/)
  assert.match(list.text, /\[removed: password\]/)
  assert.doesNotMatch(list.text, /hunter22x/)
  assert.deepEqual(list.withheld, ['password'])
  assert.equal(list.mouse_reply.message_id, 'm4') // the answer comes with the question
  const reply = body.results.find((r: { message_id: string }) => r.message_id === 'm4')
  assert.equal(reply.sender, 'Studio Mouse')
  assert.match(reply.text, /out of stock here and in Shopify/)
})

test('"Jane inventory NYC sale" finds the 7 Dec thread; Jane as a person matches her conversation', async () => {
  const { body } = await call('search_chat_history', { query: 'Jane inventory NYC sale', date_from: '2026-12-01', date_to: '2026-12-13' })
  assert.equal(body.results[0].message_id, 'm3')
  assert.equal(body.results[0].thread_id, 't_dec7')
  const byPerson = await call('search_chat_history', { query: 'pull', person: 'jane' })
  assert.deepEqual(byPerson.body.results.map((r: { message_id: string }) => r.message_id).sort(), ['m3', 'm4'])
})

test('no match is an empty list, not an error', async () => {
  const r = await call('search_chat_history', { query: 'zebra marmalade' })
  assert.equal(r.isError, false)
  assert.equal(r.body.count, 0)
  assert.deepEqual(r.body.results, [])
  assert.equal(r.body.next_cursor, null)
})

test('get_chat_thread: the messages around the hit, in order, with times, the file named not served, and what Mouse did', async () => {
  const { body } = await call('get_chat_thread', { thread_id: 't_dec7', around_message_id: 'm3', limit: 6 })
  assert.deepEqual(body.messages.map((m: { message_id: string }) => m.message_id), ['m1', 'm2', 'm3', 'm4'])
  const times = body.messages.map((m: { timestamp: string }) => m.timestamp)
  assert.deepEqual([...times].sort(), times)
  const m3 = body.messages[2]
  assert.equal(m3.sender, 'unknown')
  assert.equal(m3.attachments[0].filename, 'pull-list.xlsx')
  assert.equal(m3.attachments[0].file_kept, true)
  assert.equal(m3.attachments[0].extracted_text, null)
  assert.ok(!JSON.stringify(body).includes('UEsDBAo='), 'file bytes never served')
  assert.equal(body.messages[3].actions[0].tool, 'record_inventory_change')
  assert.equal(body.messages[3].actions[0].status, 'ok')
  assert.match(body.messages[3].actions[0].input, /TCO101-BLK-02/) // poke holds pii
})

test('paging: a cursor carries on, and a cursor from another search is refused', async () => {
  const p1 = await call('get_chat_thread', { thread_id: 't_dec7', limit: 2 })
  assert.deepEqual(p1.body.messages.map((m: { message_id: string }) => m.message_id), ['m1', 'm2'])
  const p2 = await call('get_chat_thread', { thread_id: 't_dec7', limit: 2, cursor: p1.body.next_cursor })
  assert.deepEqual(p2.body.messages.map((m: { message_id: string }) => m.message_id), ['m3', 'm4'])
  assert.equal(p2.body.has_more, false)
  const s1 = await call('search_chat_history', { query: 'Yesterday', include_practice: true, limit: 1 })
  assert.ok(s1.body.next_cursor)
  const wrong = await call('search_chat_history', { query: 'pull', cursor: s1.body.next_cursor })
  assert.equal(wrong.isError, true)
})

test('a tagged sender is named; cards and id numbers come out', async () => {
  const { body } = await call('search_chat_history', { query: 'deposit' })
  const m = body.results[0]
  assert.equal(m.sender, 'Cleo')
  assert.equal(m.sender_source, 'message_tag')
  assert.doesNotMatch(m.text, /4242 4242/)
  assert.doesNotMatch(m.text, /123-45-6789/)
  assert.deepEqual(m.withheld.sort(), ['card', 'id number'])
})

test('list_recent_chat_threads: most recent first, practice left out', async () => {
  const { body } = await call('list_recent_chat_threads', { date_from: '2026-12-01', date_to: '2026-12-13' })
  assert.deepEqual(body.threads.map((t: { thread_id: string }) => t.thread_id), ['t_tag', 't_dec7'])
  const dec7 = body.threads[1]
  assert.equal(dec7.messages_in_range, 4)
  assert.equal(dec7.conversation_of.name, 'Jane')
})

test('without the chats scope: chat history refused, everything else still works; switching it back on restores it', async () => {
  const refused = await call('search_chat_history', { query: 'Yesterday' }, keys.none)
  assert.equal(refused.isError, true)
  assert.match(refused.text, /"chats" scope/)
  assert.equal((await v1('/chat-history/search?query=Yesterday', keys.none)).status, 403)
  assert.equal((await v1('/entities/ChatMessage', keys.none)).status, 403)
  // Poke loses the scope: chats stop, records and writes do not.
  await db.apiClient.update({ where: { id: 'poke' }, data: { scopes: { set: ['read', 'contacts', 'pii', 'correspondence', 'system', 'write'] } } })
  assert.equal((await call('get_chat_thread', { thread_id: 't_dec7' })).isError, true)
  assert.equal((await call('list_recent_chat_threads', {})).isError, true)
  assert.equal((await v1('/entities/Person')).status, 200)
  const ops = await call('list_operations', {})
  assert.equal(ops.isError, false)
  await db.apiClient.update({ where: { id: 'poke' }, data: { scopes: { push: 'chats' } } })
  assert.equal((await call('get_chat_thread', { thread_id: 't_dec7' })).isError, false)
})

test('REST: the same search over /api/v1/chat-history', async () => {
  const r = await v1('/chat-history/search?query=Yesterday%20Tomorrow&date_from=2026-12-01&date_to=2026-12-13')
  assert.equal(r.status, 200)
  const body = await r.json()
  assert.deepEqual(body.results.map((x: { message_id: string }) => x.message_id).sort(), ['m3', 'm4'])
  const t = await (await v1('/chat-history/threads/t_dec7')).json()
  assert.equal(t.total_messages, 4)
  assert.equal((await v1('/chat-history/search?query=x&date_from=Dec7')).status, 400)
})

test('a client without contacts or pii sees no addresses, and no tool inputs', async () => {
  await db.chatMessage.create({ data: { id: 'm8', threadId: 't_tag', role: 'USER', content: 'Email the buyer at buyer@shop-example.com', createdAt: at('2026-12-12T19:00:00Z') } })
  const { body } = await call('search_chat_history', { query: 'buyer' }, keys.chats)
  assert.doesNotMatch(body.results[0].text, /shop-example/)
  assert.deepEqual(body.results[0].withheld, ['email'])
  const t = await call('get_chat_thread', { thread_id: 't_dec7' }, keys.chats)
  assert.equal(t.body.messages[3].actions[0].input, undefined)
  assert.match(t.body.messages[3].actions[0].input_withheld, /pii/)
})

test('every chat read is logged with client, tool, query, dates and count, never a secret or the answer', async () => {
  await call('search_chat_history', { query: 'Yesterday Tomorrow password: opensesame1', date_from: '2026-12-01', date_to: '2026-12-13' })
  await v1('/chat-history/threads/t_dec7')
  await call('query_records', { entity: 'ChatMessage', q: 'pull' })
  const rows = (await db.mcpCall.findMany({ where: { clientId: 'poke' }, orderBy: { createdAt: 'desc' } })).filter((r) => r.detail !== null).slice(0, 3)
  const [records, rest, search] = rows.map((r) => r.detail as Record<string, unknown>)
  assert.equal(search.tool, 'search_chat_history')
  assert.equal(search.date_from, '2026-12-01')
  assert.equal(search.date_to, '2026-12-13')
  assert.equal(typeof search.result_count, 'number')
  assert.match(String(search.query), /Yesterday Tomorrow password: \[removed: password\]/)
  assert.ok(!JSON.stringify(rows).includes('opensesame1'))
  assert.ok(!JSON.stringify(rows).includes('pull list for the NYC'), 'never the answer')
  assert.equal(rest.thread_id, 't_dec7')
  assert.equal(records.entity, 'ChatMessage')
  // Reads of anything else stay unlogged in detail.
  await call('describe_schema', { entity: 'Product' })
  const last = await db.mcpCall.findFirst({ where: { clientId: 'poke' }, orderBy: { createdAt: 'desc' } })
  assert.equal(last!.detail, null)
})

test('chat-history tools never change anything: Postgres refuses writes inside them', async () => {
  const before = await db.chatMessage.count()
  await call('search_chat_history', { query: 'Yesterday' })
  await call('get_chat_thread', { thread_id: 't_dec7' })
  assert.equal(await db.chatMessage.count(), before)
  const ver = (await db.chatMessage.findUnique({ where: { id: 'm3' } }))!.version
  assert.equal(ver, 1)
})

test('scrub: passwords, PINs and id numbers go; ordinary words stay', () => {
  assert.equal(scrubText('the password is Tr0ub4dor'), 'the password is [removed: password]')
  assert.equal(scrubText('PIN: 4821'), 'PIN: [removed: code]')
  assert.equal(scrubText('the pin: brass, 20 pcs'), 'the pin: brass, 20 pcs')
  assert.equal(scrubText('EIN 12-3456789'), 'EIN [removed: id number]')
  assert.equal(scrubText('passport no. X1234567'), 'passport no. [removed: id number]')
  assert.equal(scrubText('PO 2403, 20 pcs, tracking 9400111899223'), 'PO 2403, 20 pcs, tracking 9400111899223')
  assert.deepEqual(terms('"Yesterday Tomorrow" pull, a list'), ['yesterday tomorrow', 'pull', 'list'])
})

test('ranking (from the real data, 14 Dec): one busy conversation cannot bury the story; two words need both; a person\'s name is the filter', async () => {
  // A busy conversation on the 14th, all mentioning Yesterday Tomorrow, newer than Jane's list.
  await db.chatThread.create({ data: { id: 't_busy', personId: 'p_cleo' } })
  for (let i = 0; i < 6; i++) {
    await db.chatMessage.create({ data: { id: `b${i}`, threadId: 't_busy', role: i % 2 ? 'ASSISTANT' : 'USER', content: `Yesterday Tomorrow invoice detail ${i}`, createdAt: at(`2026-12-14T1${i}:00:00Z`) } })
  }
  const { body } = await call('search_chat_history', { query: 'Yesterday Tomorrow', date_from: '2026-12-01', date_to: '2026-12-14', limit: 3 })
  const page = body.results.map((r: { message_id: string }) => r.message_id)
  assert.ok(page.includes('m3'), `Jane's list on page 1: ${page}`) // its conversation's first hit
  assert.equal(new Set(body.results.map((r: { thread_id: string }) => r.thread_id)).size, 2)
  // Two words: both needed.
  assert.equal((await call('search_chat_history', { query: 'Yesterday banana' })).body.count, 0)
  // Person filter: "Jane" is not searched as a word.
  const byJane = await call('search_chat_history', { query: 'Jane pull', person: 'Jane' })
  assert.deepEqual(byJane.body.words, ['pull'])
  assert.deepEqual(byJane.body.not_searched, ['jane'])
  assert.equal(byJane.body.results[0].message_id, 'm3')
})

test('around a message: a short lead-in, then what came of it', async () => {
  const { body } = await call('get_chat_thread', { thread_id: 't_dec7', around_message_id: 'm3', limit: 3 })
  assert.deepEqual(body.messages.map((m: { message_id: string }) => m.message_id), ['m2', 'm3', 'm4'])
})
