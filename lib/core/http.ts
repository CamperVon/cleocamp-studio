import { bearerKey, callerForKey, logCall, overLimit, type KeyCaller } from '@/lib/core/auth'
import { openApiSpec } from '@/lib/core/openapi'
import { changesSince, exportPage, getRecord, listRecords, readOnly, ReadError, schemaFor, type Db } from '@/lib/core/read'
import { runSummary, SUMMARIES, type SummaryContext } from '@/lib/core/summaries'
import type { LiveStock } from '@/lib/mcp/live-stock'

/**
 * /api/v1: the REST surface over lib/core (13 Dec 2026). Read-only in this
 * phase. Every call needs a client key (lib/core/auth.ts) except the
 * OpenAPI document itself; every call is logged (never its content) and
 * counted against the client's per-minute limit.
 */

export type V1Deps = { db: Db; liveStock?: LiveStock; today?: Date }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })
const fail = (status: number, code: string, message: string, headers: Record<string, string> = {}) => json({ error: { code, message } }, status, headers)

export async function handleV1(req: Request, deps: V1Deps): Promise<Response> {
  const url = new URL(req.url)
  const parts = url.pathname.replace(/^\/api\/v1\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  if (req.method !== 'GET') return fail(405, 'method_not_allowed', 'This version of the API only reads. Writes come later, through typed operations.', { allow: 'GET' })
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
  try {
    const res = await route_(parts, url.searchParams, caller, deps, ctx, url.origin)
    ok = res.status < 400
    if (!ok) errorKind = String(res.status)
    return res
  } catch (e) {
    if (e instanceof ReadError) { errorKind = e.code; return fail(e.status, e.code, e.message) }
    errorKind = 'internal'
    console.error('[v1] failed', e)
    return fail(500, 'internal', 'Studio Mouse could not answer that just now. Try again.')
  } finally {
    await logCall(deps.db, { tool, ok, errorKind, started, clientId: caller.clientId, surface: 'v1' })
  }
}

async function route_(parts: string[], params: URLSearchParams, caller: KeyCaller, deps: V1Deps, ctx: SummaryContext, origin: string): Promise<Response> {
  const [head, a, b] = parts
  switch (head ?? 'index') {
    case 'index':
      return json({
        name: 'Studio Mouse API', version: 1, client: caller.clientId, scopes: caller.scopes,
        links: {
          openapi: `${origin}/api/v1/openapi.json`, schema: `${origin}/api/v1/schema`, entities: `${origin}/api/v1/entities/{entity}`,
          export: `${origin}/api/v1/export/{entity}`, changes: `${origin}/api/v1/changes?after=0`, summaries: `${origin}/api/v1/summaries`,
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
    default:
      return fail(404, 'not_found', `Nothing at /api/v1/${parts.join('/')}. GET /api/v1 lists what is here.`)
  }
}
