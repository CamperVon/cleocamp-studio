import { z } from 'zod'
import { changesSince, getRecord, listRecords, ReadError, schemaFor, type Reader } from '@/lib/core/read'
import { runSummary, SUMMARIES } from '@/lib/core/summaries'
import { tool, ToolError, type McpTool, type ToolContext } from '@/lib/mcp/tools'

/**
 * The general read tools over lib/core, for clients holding their own key
 * (13 Dec 2026). They are thin: each calls the same function /api/v1 does,
 * inside the READ ONLY transaction lib/mcp/server.ts opens, so an agent on
 * MCP and one on REST get the same answer.
 */

const readerOf = (ctx: ToolContext): Reader => ({ clientId: ctx.clientId ?? 'unknown', personId: null, scopes: ctx.scopes ?? [] })

/** A ReadError becomes the tool error an MCP client can read. */
async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn() } catch (e) {
    if (e instanceof ReadError) throw new ToolError(e.status === 404 ? 'not_found' : 'invalid_input', e.message)
    throw e
  }
}

const params = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  return p
}

export const describeSchema = tool({
  name: 'describe_schema',
  title: 'Describe the data',
  description:
    'Every table you can read: what it holds, its fields with types and meanings, how it links to other tables, and the allowed values of ' +
    'each list of choices. Name an entity for just that one. Start here before reading a table you have not used.',
  input: { entity: z.string().optional().describe('One table, e.g. "PurchaseOrder"; leave out for all of them') },
  run: async (_tx, i, ctx) => wrap(async () => {
    const s = schemaFor(readerOf(ctx))
    if (!i.entity) return { entities: s.entities.map((e) => ({ name: e.name, scope: e.scope, description: e.description, fields: e.fields.map((f) => f.name) })), enums: s.enums }
    const e = s.entities.find((x) => x.name.toLowerCase() === i.entity!.toLowerCase())
    if (!e) throw new ToolError('not_found', `No table "${i.entity}" you can read.`)
    return { ...e, enums: s.enums.filter((x) => e.fields.some((f) => f.type === x.name)) }
  }),
})

export const queryRecords = tool({
  name: 'query_records',
  title: 'Read a table',
  description:
    'Rows of any table you can read, oldest change first, a page at a time. filters takes field names with values (equals), or a field name ' +
    'with __gte, __lte, __gt, __lt, __in (comma list), __contains or __null, e.g. {"status__in":"SENT,PARTIALLY_RECEIVED"}. q finds words in ' +
    'any text field. Each row carries _meta (updatedAt, version, updatedBy, source). Pass next_cursor back as cursor for the next page.',
  input: {
    entity: z.string().describe('The table, e.g. "PurchaseOrder"'),
    filters: z.record(z.string(), z.string()).optional().describe('Field filters, as above'),
    q: z.string().optional().describe('Words to find in any text field'),
    updated_since: z.string().optional().describe('Only rows changed at or after this ISO time'),
    limit: z.number().int().min(1).max(200).optional().describe('Rows per page, default 50'),
    cursor: z.string().optional(),
  },
  run: async (tx, i, ctx) => wrap(() => {
    const p = params({ q: i.q, updated_since: i.updated_since, limit: i.limit ?? 50, cursor: i.cursor })
    for (const [k, v] of Object.entries(i.filters ?? {})) p.set(k, v)
    return listRecords(tx, i.entity, p, readerOf(ctx), 200)
  }),
})

export const getRecordTool = tool({
  name: 'get_record',
  title: 'Read one record',
  description:
    'One record of any table, by id or by another unique field (by: "poNumber", "sku", "number"…), optionally with its child lists or ' +
    'parent (include: "lines", "vendor"…).',
  input: {
    entity: z.string(), id: z.string().describe('The id, or the value of the field named in by'),
    by: z.string().optional(), include: z.string().optional().describe('Comma-separated related lists or parents'),
  },
  run: async (tx, i, ctx) => wrap(() => getRecord(tx, i.entity, i.id, params({ by: i.by, include: i.include }), readerOf(ctx))),
})

export const changesSinceTool = tool({
  name: 'changes_since',
  title: 'What changed',
  description:
    'The change feed: every insert, update and delete after a seq, oldest first, in the tables you can read. op DELETE means drop the row. ' +
    'Keep next_after and pass it as after next time; start from "0".',
  input: { after: z.string().describe('Last seq you processed, or "0"'), limit: z.number().int().min(1).max(1000).optional() },
  run: async (tx, i, ctx) => wrap(() => changesSince(tx, i.after, i.limit ?? 500, readerOf(ctx))),
})

export const summaryTool = tool({
  name: 'summary',
  title: 'Calculated view',
  description:
    'Runs one of the app\'s own calculations, so the numbers match Mouse\'s: ' +
    Object.entries(SUMMARIES).map(([n, s]) => `${n} (${Object.keys(s.params).join(', ') || 'no parameters'})`).join('; ') +
    '. Use describe_schema or this tool\'s errors for what each parameter means.',
  input: {
    name: z.enum(Object.keys(SUMMARIES) as [string, ...string[]]),
    params: z.record(z.string(), z.string()).optional().describe('e.g. {"products":"Cleo Tee","months":"1,3"}'),
  },
  run: async (tx, i, ctx) => wrap(async () => ({
    summary: i.name, about: SUMMARIES[i.name].description,
    result: await runSummary(tx, i.name, new URLSearchParams(i.params ?? {}), readerOf(ctx), { liveStock: ctx.liveStock }),
  })),
})

export const AGENT_TOOLS = [describeSchema, queryRecords, getRecordTool, changesSinceTool, summaryTool] as McpTool[]
