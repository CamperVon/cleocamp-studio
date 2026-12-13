import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { PrismaClient } from '@/generated/prisma/client'
import type { LiveStock } from '@/lib/mcp/live-stock'
import { SCOPE, unauthorized, verifyAccess, type Caller } from '@/lib/mcp/oauth'
import { scrub } from '@/lib/mcp/scrub'
import { tellClaudeCode, tellMouse } from '@/lib/mcp/tell'
import { MCP_TOOLS, MUSE_TOOLS, ToolError, type McpTool, type ToolContext, type Tx } from '@/lib/mcp/tools'
import { museAuthorized, museKey } from '@/lib/muse'
import { bearerKey, callerForKey, overLimit } from '@/lib/core/auth'
import { AGENT_TOOLS } from '@/lib/core/mcp-tools'
import { seesContacts } from '@/lib/core/entities'

/**
 * The connector's MCP endpoint (/api/mcp), stateless: every request builds
 * its own server and transport, answers in plain JSON (no stream to hold
 * open), and is done, which is what a serverless function wants.
 *
 * Every tool runs inside a transaction set READ ONLY, so Postgres refuses any
 * write a tool might make, whatever its code says. Every answer is scrubbed
 * (lib/mcp/scrub.ts). Every call is logged as tool, time, duration and ok or
 * an error category: never the arguments, never the answer.
 */

type Db = PrismaClient

export const INSTRUCTIONS =
  'Studio Mouse is the internal admin app of Cleo Camp, a small apparel brand in Los Angeles. These tools read its records: products, stock (finished goods, and components and materials by place), ' +
  'prices, purchase orders, vendors, open questions, notes and the daily brief; none of those change anything. Two pass something on: tell_mouse ' +
  '(a fact, decision or change for Studio Mouse, which acts on it at once as if the person typed it) and tell_claude_code (an idea or fix for the ' +
  'app itself). Use them only for what the person asks you to pass on, and only after showing them the exact words and getting their yes ' +
  '(Brandon, 16 Oct 2026: double-approve everything, no accidents). Stock is Shopify\'s live count; ' +
  'if Shopify does not answer, the app\'s copy is used and the answer says so (null means unknown, not zero; below zero is pre-orders). Prices are ' +
  'USD unless a purchase order says otherwise.'

/** One tool call: read-only transaction, scrubbed answer, logged outcome. */
export async function runTool(db: Db, t: McpTool, args: unknown, caller: Pick<Caller, 'clientId' | 'personId'>, ctx: ToolContext = { audience: 'claude' }) {
  const started = Date.now()
  let ok = false
  let errorKind: string | null = null
  try {
    const result = t.writes
      // tell_mouse / tell_claude_code: they write, so no read-only transaction.
      ? await t.run(db as unknown as Tx, args as never, ctx)
      : await db.$transaction(async (tx: Tx) => {
          await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
          return t.run(tx, args as never, ctx)
        }, { timeout: 25_000, maxWait: 10_000 })
    ok = true
    // A client key holding the contacts or PII scope sees addresses and numbers; nobody else does.
    const keepContacts = ctx.audience === 'agent' && seesContacts(ctx.scopes ?? [])
    return { content: [{ type: 'text' as const, text: JSON.stringify(scrub(result, { keepContacts })) }] }
  } catch (e) {
    errorKind = e instanceof ToolError ? e.kind : 'internal'
    if (!(e instanceof ToolError)) console.error(`[mcp] ${t.name} failed`, e)
    const message = e instanceof ToolError ? e.message : 'Studio Mouse could not answer that just now. Try again, or try another tool.'
    return { isError: true, content: [{ type: 'text' as const, text: message }] }
  } finally {
    // Best effort: a failed log line never costs the answer.
    await db.mcpCall.create({ data: { tool: t.name, ok, errorKind, durationMs: Date.now() - started, clientId: caller.clientId, personId: caller.personId } })
      .catch((e) => console.error('[mcp] could not log the call', e))
  }
}

/** The id Muse's calls are logged under, and its on/off switch (an McpClient row by this id; /connector). */
export const MUSE_CLIENT_ID = 'muse'

/** Every tool: the read-only ones, then the two that pass something on (Claude only, never Muse). */
export const ALL_TOOLS = [...MCP_TOOLS, tellMouse, tellClaudeCode] as McpTool[]

const annotationsFor = (t: McpTool) => t.writes
  ? { title: t.title, readOnlyHint: false, destructiveHint: t.name === 'tell_mouse', idempotentHint: false, openWorldHint: t.name === 'tell_mouse' }
  : { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

/**
 * What a client with its own key gets (13 Dec 2026): the connector's read
 * tools plus the general ones over lib/core (schema, any table, the change
 * feed, the calculated views). Not the two tell tools: writes come through
 * typed operations in a later phase.
 */
export const AGENT_INSTRUCTIONS =
  'Studio Mouse is the internal admin app of Cleo Camp, a small apparel brand in Los Angeles. These tools read its records; none changes anything. ' +
  'describe_schema lists every table you can read with its fields and what they mean; query_records and get_record read any of them; ' +
  'changes_since is the change feed for keeping a copy current; summary runs the same calculations the app uses (reorder math, inventory ' +
  'position, open and late POs, component costs and stock, vendor spend, margins, cash inputs). Quote those numbers as they are rather than ' +
  'working them out yourself. Money is in cents unless a field says otherwise; dates are Los Angeles calendar dates.'

export function buildServer(db: Db, caller: Caller, ctx: ToolContext) {
  const agent = ctx.audience === 'agent'
  const server = new McpServer({ name: 'studio-mouse', title: 'Studio Mouse', version: '1.0.0' }, { instructions: agent ? AGENT_INSTRUCTIONS : INSTRUCTIONS })
  for (const t of agent ? [...MCP_TOOLS, ...AGENT_TOOLS] as McpTool[] : ALL_TOOLS) {
    if (ctx.audience === 'muse' && !MUSE_TOOLS.has(t.name)) continue
    server.registerTool(t.name, {
      title: t.title,
      description: t.description,
      inputSchema: t.input,
      annotations: annotationsFor(t),
    }, (args: unknown) => runTool(db, t, args, caller, ctx))
  }
  return server
}

/**
 * Muse, with the key it already uses for /api/muse (Authorization: Bearer or
 * X-API-Key), while it is switched on: an McpClient row 'muse' exists. No
 * key of 32+ characters set, no row, or a wrong key: not Muse.
 */
async function museCaller(db: Db, req: Request): Promise<Caller | null> {
  if (!museAuthorized(req.headers.get('authorization'), museKey(), req.headers.get('x-api-key'))) return null
  if (!(await db.mcpClient.findUnique({ where: { id: MUSE_CLIENT_ID }, select: { id: true } }))) return null
  return { clientId: MUSE_CLIENT_ID, personId: null, familyId: MUSE_CLIENT_ID, expiresAt: new Date(Date.now() + 3600e3) }
}

/** POST /api/mcp. Anything without a live access token (or Muse's key) gets the 401 that starts sign-in. */
export async function handleMcp(req: Request, deps: { db: Db; origin: string; liveStock?: LiveStock; runMouse?: ToolContext['runMouse'] }): Promise<Response> {
  const auth = req.headers.get('authorization')
  // A client's own key (smk_…, lib/core/auth.ts): its scopes, its rate limit, nothing that writes.
  const key = bearerKey(auth)
  if (key) {
    const k = await callerForKey(deps.db, key)
    if (!k) return unauthorized(deps.origin, 'invalid_token')
    if (await overLimit(deps.db, k.clientId, k.rateLimitPerMinute)) {
      return new Response(JSON.stringify({ error: 'rate_limited', error_description: `This client may make ${k.rateLimitPerMinute} calls a minute.` }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '60' } })
    }
    const agentCaller: Caller = { clientId: k.clientId, personId: null, familyId: k.keyId, expiresAt: new Date(Date.now() + 3600e3) }
    return serve(deps.db, agentCaller, { audience: 'agent', clientId: k.clientId, scopes: k.scopes, liveStock: deps.liveStock, personId: null }, req)
  }
  const oauth = await verifyAccess(deps.db, auth, deps.origin)
  const caller = oauth ?? await museCaller(deps.db, req)
  if (!caller) return unauthorized(deps.origin, auth ? 'invalid_token' : undefined)
  return serve(deps.db, caller, { audience: oauth ? 'claude' : 'muse', liveStock: deps.liveStock, personId: oauth?.personId ?? null, runMouse: deps.runMouse }, req)
}

async function serve(db: Db, caller: Caller, ctx: ToolContext, req: Request): Promise<Response> {
  const server = buildServer(db, caller, ctx)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  try {
    return await transport.handleRequest(req, {
      authInfo: { token: 'redacted', clientId: caller.clientId, scopes: [SCOPE], expiresAt: Math.floor(caller.expiresAt.getTime() / 1000) },
    })
  } finally {
    await server.close().catch(() => {})
  }
}
