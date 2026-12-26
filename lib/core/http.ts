import { bearerKey, callerForKey, logCall, overLimit, type KeyCaller } from '@/lib/core/auth'
import { openApiSpec } from '@/lib/core/openapi'
import { changesSince, exportPage, getRecord, listRecords, readOnly, ReadError, schemaFor, type Db } from '@/lib/core/read'
import { runSummary, SUMMARIES, type SummaryContext } from '@/lib/core/summaries'
import type { LiveStock } from '@/lib/mcp/live-stock'
import { getResearchTask, listResearchTasks, ResearchError, researchFile } from '@/lib/core/research'
import { withdrawWrite, getWrite, listOperations, operationSchemas, performWrite, WriteError, type ToolRunner } from '@/lib/core/write'
import { auditDetail, getChatThread, listRecentChatThreads, searchChatHistory } from '@/lib/core/chats'
import { findModel, ruleFor } from '@/lib/core/entities'
import { listLookups, runLookup } from '@/lib/core/lookups'
import { DocumentError, keptFile, purchaseOrderPdf, purchaseOrderPrinted } from '@/lib/core/documents'

/**
 * /api/v1: the REST surface over lib/core (13 Dec 2026). GET reads; POST
 * /writes goes through the gates in lib/core/write.ts, and POST /lookups runs
 * Mouse's own look-ups, which change nothing (15 Dec 2026). Every call needs a client key (lib/core/auth.ts) except the
 * OpenAPI document itself; every call is logged (never its content) and
 * counted against the client's per-minute limit.
 */

export type V1Deps = { db: Db; liveStock?: LiveStock; today?: Date; runTool?: ToolRunner }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })
const fail = (status: number, code: string, message: string, headers: Record<string, string> = {}) => json({ error: { code, message } }, status, headers)

export async function handleV1(req: Request, deps: V1Deps): Promise<Response> {
  const url = new URL(req.url)
  const parts = url.pathname.replace(/^\/api\/v1\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const isWrite = parts[0] === 'writes' && parts.length === 1
  const isWithdraw = parts[0] === 'writes' && parts.length === 3 && parts[2] === 'withdraw'
  const isLookup = parts[0] === 'lookups' && parts.length === 1
  if (isWrite || isLookup || isWithdraw ? req.method !== 'POST' : req.method !== 'GET') {
    return fail(405, 'method_not_allowed', isWrite ? 'POST a write here.' : isLookup ? 'POST a look-up here: { lookup, input }.' : isWithdraw ? 'POST { reason } here to withdraw a proposal.' : 'Only GET here. Every change goes through POST /api/v1/writes.', { allow: isWrite || isLookup || isWithdraw ? 'POST' : 'GET' })
  }
  if (parts[0] === 'openapi.json') return json(openApiSpec(url.origin))

  const key = bearerKey(req.headers.get('authorization'))
  const caller: KeyCaller | null = key ? await callerForKey(deps.db, key) : null
  if (!caller) return fail(401, 'unauthorized', 'Send a client key as "Authorization: Bearer smk_…". Keys are issued on the Connector page in Studio Mouse.', { 'www-authenticate': 'Bearer' })

  const route = parts[0] ?? 'index'
  const tool = `v1:${route}`
  const started = Date.now()
  if (await overLimit(deps.db, caller.clientId, caller.rateLimitPerMinute)) {
    await logCall(deps.db, { tool, ok: false, errorKind: 'rate_limited', started, clientId: caller.clientId, surface: 'v1' })
    return fail(429, 'rate_limited', `This client may make ${caller.rateLimitPerMinute} calls a minute. Wait a minute and carry on.`, { 'retry-after': '60' })
  }
  const ctx: SummaryContext = { liveStock: deps.liveStock, today: deps.today }
  let ok = false
  let errorKind: string | null = null
  const audit: { detail?: unknown } = {}
  try {
    const res = isWrite ? await write_(req, caller, deps) : isWithdraw ? await withdraw_(req, caller, deps, parts[1]) : isLookup ? await lookup_(req, caller, deps) : await route_(parts, url.searchParams, caller, deps, ctx, url.origin, audit)
    ok = res.status < 400
    if (!ok) errorKind = String(res.status)
    return res
  } catch (e) {
    if (e instanceof ReadError || e instanceof ResearchError || e instanceof DocumentError) { errorKind = e.code; return fail(e.status, e.code, e.message) }
    if (e instanceof WriteError) { errorKind = e.code; return json({ error: { code: e.code, message: e.message, ...(e.detail !== undefined ? { current: e.detail } : {}) } }, e.status) }
    errorKind = 'internal'
    console.error('[v1] failed', e)
    return fail(500, 'internal', 'Studio Mouse could not answer that just now. Try again.')
  } finally {
    await logCall(deps.db, { tool, ok, errorKind, started, clientId: caller.clientId, surface: 'v1', detail: audit.detail })
  }
}

async function withdraw_(req: Request, caller: KeyCaller, deps: V1Deps, id: string): Promise<Response> {
  let body: { reason?: unknown }
  try { body = await req.json() } catch { return fail(400, 'bad_json', 'Send a JSON body: { reason }.') }
  return json(await withdrawWrite(deps.db, caller, id, body?.reason))
}

async function lookup_(req: Request, caller: KeyCaller, deps: V1Deps): Promise<Response> {
  let body: { lookup?: unknown; input?: unknown }
  try { body = await req.json() } catch { return fail(400, 'bad_json', 'Send a JSON body: { lookup, input }.') }
  return json(await runLookup({ db: deps.db, runTool: deps.runTool }, caller.scopes, String(body?.lookup ?? ''), body?.input ?? {}))
}

async function write_(req: Request, caller: KeyCaller, deps: V1Deps): Promise<Response> {
  let body: unknown
  try { body = await req.json() } catch { return fail(400, 'bad_json', 'Send a JSON body: { operation, input, idempotency_key, reason, source_ref?, expected_version?, dry_run? }.') }
  if (!body || typeof body !== 'object') return fail(400, 'bad_json', 'Send a JSON object.')
  const r = await performWrite({ db: deps.db, runTool: deps.runTool }, caller, body)
  return json(r.body, r.status)
}

const num = (v: string | null) => (v == null || v === '' ? undefined : Number(v))
const flag = (v: string | null) => v === 'true' || v === '1'
const opt = (v: string | null) => (v == null || v === '' ? undefined : v)

async function route_(parts: string[], params: URLSearchParams, caller: KeyCaller, deps: V1Deps, ctx: SummaryContext, origin: string, audit: { detail?: unknown }): Promise<Response> {
  const [head, a, b] = parts
  // A generic read of a conversation table is logged like the chat-history routes.
  if ((head === 'entities' || head === 'export') && a) {
    const m = findModel(a)
    if (m && ruleFor(m.name).scope === 'chats') audit.detail = auditDetail(`v1:${head}`, { entity: m.name, query: [params.get('q'), b].filter(Boolean).join(' ') || undefined }, null)
  }
  switch (head ?? 'index') {
    case 'index':
      return json({
        name: 'Studio Mouse API', version: 1, client: caller.clientId, client_name: caller.clientName, works_for: caller.worksFor, scopes: caller.scopes,
        links: {
          openapi: `${origin}/api/v1/openapi.json`, schema: `${origin}/api/v1/schema`, entities: `${origin}/api/v1/entities/{entity}`,
          export: `${origin}/api/v1/export/{entity}`, changes: `${origin}/api/v1/changes?after=0`, summaries: `${origin}/api/v1/summaries`, operations: `${origin}/api/v1/operations`, research: `${origin}/api/v1/research?status=open`, chat_history: `${origin}/api/v1/chat-history/search?query=…`, writes: `POST ${origin}/api/v1/writes`,
        },
      })
    case 'schema':
      return json(schemaFor(caller))
    case 'entities':
      if (!a) return json({ entities: schemaFor(caller).entities.map((e) => ({ name: e.name, scope: e.scope, description: e.description })) })
      if (b) return json(await readOnly(deps.db, (tx) => getRecord(tx, a, b, params, caller)))
      return json(await readOnly(deps.db, (tx) => listRecords(tx, a, params, caller)))
    case 'export': {
      if (!a) return fail(400, 'bad_request', 'Name the entity: /api/v1/export/{entity}')
      const page = await readOnly(deps.db, (tx) => exportPage(tx, a, params, caller))
      const headers: Record<string, string> = { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-record-count': String(page.count), 'x-has-more': String(page.has_more) }
      if (page.next_cursor) headers['x-next-cursor'] = page.next_cursor
      return new Response(page.ndjson, { status: 200, headers })
    }
    case 'changes':
      return json(await readOnly(deps.db, (tx) => changesSince(tx, params.get('after'), Number(params.get('limit') ?? 500), caller)))
    case 'summaries':
      if (!a) return json({ summaries: Object.entries(SUMMARIES).map(([name, s]) => ({ name, description: s.description, params: s.params })) })
      return json({ summary: a, as_of: new Date().toISOString(), result: await readOnly(deps.db, (tx) => runSummary(tx, a, params, caller, ctx)) })
    case 'operations':
      return json({
        operations: listOperations(caller.scopes), input_schemas: await operationSchemas(), lookups: await listLookups(caller.scopes),
        how: 'POST /api/v1/writes with { operation, input, idempotency_key, reason, source_ref?, expected_version?, dry_run?, approval? }. Look-ups: POST /api/v1/lookups with { lookup, input }.',
      })
    case 'purchase-orders': {
      if (!caller.scopes.includes('read')) return fail(403, 'scope', 'Purchase order documents need the "read" scope.')
      if (!a) return fail(404, 'not_found', 'GET /api/v1/purchase-orders/{number} or /api/v1/purchase-orders/{number}/document.')
      if (!b) return json(await readOnly(deps.db, (tx) => purchaseOrderPrinted(tx, a)))
      if (b !== 'document') return fail(404, 'not_found', 'GET /api/v1/purchase-orders/{number}/document for the PDF.')
      const printed = await readOnly(deps.db, (tx) => purchaseOrderPrinted(tx, a))
      const pdf = await purchaseOrderPdf(printed.po_number)
      if (!pdf) return fail(404, 'not_found', `No purchase order ${a}.`)
      return new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="PO-${printed.po_number}.pdf"`, 'cache-control': 'private, no-store' } })
    }
    case 'files': {
      if (!caller.scopes.includes('read')) return fail(403, 'scope', 'Kept files need the "read" scope.')
      if (!a) return fail(404, 'not_found', 'GET /api/v1/files/{id}. List them with /api/v1/entities/StoredFile.')
      const f = await readOnly(deps.db, (tx) => keptFile(tx, a))
      if (f.url) return json({ id: f.id, title: f.title, url: f.url, notes: f.notes })
      return new Response(new Uint8Array(Buffer.from(f.data, 'base64')), { headers: { 'content-type': f.mediaType, 'content-disposition': `inline; filename="${f.filename.replace(/[^\w.\- ]/g, '_')}"`, 'cache-control': 'private, no-store' } })
    }
    case 'research': {
      if (!caller.scopes.includes('read')) return fail(403, 'scope', 'Research tasks need the "read" scope.')
      if (!a) return json(await listResearchTasks(deps.db, params.get('status') ?? 'open'))
      if (!b) return json(await getResearchTask(deps.db, a, origin))
      if (b !== 'files' || !parts[3]) return fail(404, 'not_found', 'GET /api/v1/research/{id} or /api/v1/research/{id}/files/{fileId}.')
      const f = await researchFile(deps.db, a, parts[3])
      return new Response(new Uint8Array(Buffer.from(f.data, 'base64')), {
        headers: { 'content-type': f.mediaType, 'content-disposition': `inline; filename="${f.filename.replace(/[^\w.\- ]/g, '_')}"`, 'cache-control': 'private, no-store' },
      })
    }
    case 'chat-history': {
      // Conversations with Mouse (lib/core/chats.ts), "chats" scope, read only.
      if (a === 'search') {
        const input = {
          query: params.get('query') ?? params.get('q') ?? '', date_from: opt(params.get('date_from')), date_to: opt(params.get('date_to')),
          person: opt(params.get('person')), role: opt(params.get('role')) as 'user' | 'assistant' | undefined,
          match: opt(params.get('match')) as 'all' | 'most' | undefined, include_practice: flag(params.get('include_practice')),
          full_text: flag(params.get('full_text')), limit: num(params.get('limit')), cursor: opt(params.get('cursor')),
        }
        const r = await readOnly(deps.db, (tx) => searchChatHistory(tx, input, caller))
        audit.detail = auditDetail('v1:chat-history/search', input, r.count)
        return json(r)
      }
      if (a === 'threads' && b) {
        const input = { thread_id: b, around_message_id: opt(params.get('around_message_id')), limit: num(params.get('limit')), cursor: opt(params.get('cursor')), full_text: params.get('full_text') === 'false' ? false : true }
        const r = await readOnly(deps.db, (tx) => getChatThread(tx, input, caller))
        audit.detail = auditDetail('v1:chat-history/threads/{id}', input, r.messages.length)
        return json(r)
      }
      if (a === 'threads') {
        const input = { date_from: opt(params.get('date_from')), date_to: opt(params.get('date_to')), person: opt(params.get('person')), include_practice: flag(params.get('include_practice')), limit: num(params.get('limit')), cursor: opt(params.get('cursor')) }
        const r = await readOnly(deps.db, (tx) => listRecentChatThreads(tx, input, caller))
        audit.detail = auditDetail('v1:chat-history/threads', input, r.count)
        return json(r)
      }
      return fail(404, 'not_found', 'GET /api/v1/chat-history/search?query=…, /api/v1/chat-history/threads, or /api/v1/chat-history/threads/{thread_id}.')
    }
    case 'writes':
      if (!a) return fail(400, 'bad_request', 'GET /api/v1/writes/{write_id} reads one of your writes back.')
      return json(await getWrite(deps.db, caller, a))
    default:
      return fail(404, 'not_found', `Nothing at /api/v1/${parts.join('/')}. GET /api/v1 lists what is here.`)
  }
}
