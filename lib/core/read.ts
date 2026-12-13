import type { Prisma, PrismaClient } from '@/generated/prisma/client'
import {
  canRead, delegateName, DICTIONARY, findModel, readableFields, ruleFor, seesContacts,
} from '@/lib/core/entities'
import type { DictField, DictModel } from '@/lib/core/schema-parse'
import { scrub } from '@/lib/mcp/scrub'

/**
 * Reading any table, the same way for every outside client (13 Dec 2026):
 * list with filters and a cursor, get one, export in pages, and the change
 * feed. Every read runs in a transaction set READ ONLY, so Postgres itself
 * refuses a write whatever this code does. What a client sees is decided in
 * lib/core/entities.ts and nowhere else.
 */

export type Db = PrismaClient
export type Tx = Prisma.TransactionClient

/** Who is reading. scopes come from the client's ApiClient row. */
export type Reader = { clientId: string; personId: string | null; scopes: readonly string[] }

export class ReadError extends Error {
  constructor(public status: 400 | 403 | 404, public code: string, message: string) { super(message) }
}

/** Run reads inside a READ ONLY transaction. */
export async function readOnly<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    return fn(tx)
  }, { timeout: 25_000, maxWait: 10_000 })
}

const RESERVED = new Set(['cursor', 'limit', 'q', 'updated_since', 'include', 'by', 'format'])
export const MAX_LIMIT = 500
export const EXPORT_LIMIT = 2000
/** Stay well under Vercel's 4.5 MB response cap. */
export const EXPORT_MAX_BYTES = 3_500_000

/** The model a reader asked for, or a clear refusal. */
export function modelFor(name: string, reader: Reader): DictModel {
  const m = findModel(name)
  if (!m || ruleFor(m.name).scope === 'never') throw new ReadError(404, 'unknown_entity', `No entity called "${name}". GET /api/v1/schema lists them.`)
  if (!canRead(m.name, reader.scopes)) throw new ReadError(403, 'scope', `Reading ${m.name} needs the "${ruleFor(m.name).scope}" scope, which this key does not have.`)
  return m
}

/** The entities this reader can see, for the schema endpoint. */
export function visibleModels(reader: Reader): DictModel[] {
  return DICTIONARY.models.filter((m) => canRead(m.name, reader.scopes))
}

const hasField = (m: DictModel, f: string) => m.fields.some((x) => x.name === f)

// ── values in and out ────────────────────────────────────────────────

function coerce(f: DictField, raw: string): unknown {
  switch (f.type) {
    case 'Int': case 'Float': {
      const n = Number(raw)
      if (!Number.isFinite(n)) throw new ReadError(400, 'bad_filter', `${f.name} takes a number, not "${raw}".`)
      return n
    }
    case 'BigInt': {
      if (!/^-?\d+$/.test(raw)) throw new ReadError(400, 'bad_filter', `${f.name} takes a whole number, not "${raw}".`)
      return BigInt(raw)
    }
    case 'Decimal': {
      if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new ReadError(400, 'bad_filter', `${f.name} takes a number, not "${raw}".`)
      return raw
    }
    case 'Boolean': {
      if (raw !== 'true' && raw !== 'false') throw new ReadError(400, 'bad_filter', `${f.name} takes true or false.`)
      return raw === 'true'
    }
    case 'DateTime': {
      const d = new Date(raw)
      if (Number.isNaN(d.getTime())) throw new ReadError(400, 'bad_filter', `${f.name} takes a date or time (ISO 8601), not "${raw}".`)
      return d
    }
    default: {
      if (f.kind === 'enum') {
        const e = DICTIONARY.enums.find((x) => x.name === f.type)
        if (e && !e.values.includes(raw)) throw new ReadError(400, 'bad_filter', `${f.name} is one of ${e.values.join(', ')}.`)
      }
      return raw
    }
  }
}

/** JSON-safe: dates as ISO strings, decimals as strings, big integers as numbers when they fit. */
export function plain(v: unknown): unknown {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString()
  if (Array.isArray(v)) return v.map(plain)
  if (typeof v === 'object') {
    const d = v as { toFixed?: unknown; constructor?: { name?: string } }
    if (typeof d.toFixed === 'function' && d.constructor?.name?.includes('Decimal')) return String(v)
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, plain(x)]))
  }
  return v
}

// ── where, order, cursor ─────────────────────────────────────────────

/**
 * Filters from query parameters: `field=value` (equals), and the suffixes
 * __gte, __lte, __gt, __lt, __in (comma list), __contains (text, any case)
 * and __null (true or false). Plus q (words found in any text field) and
 * updated_since.
 */
export function whereFrom(m: DictModel, params: URLSearchParams, reader: Reader): Record<string, unknown> {
  const fields = new Map(readableFields(m).map((f) => [f.name, f]))
  const contactOnly = new Set(seesContacts(reader.scopes) ? [] : ruleFor(m.name).contactFields ?? [])
  const and: Record<string, unknown>[] = []
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue
    const [name, op = 'eq'] = key.split('__')
    const f = fields.get(name)
    if (!f || contactOnly.has(name)) throw new ReadError(400, 'bad_filter', `${m.name} has no field "${name}" to filter on.`)
    if (f.list) throw new ReadError(400, 'bad_filter', `${name} is a list and cannot be filtered on here.`)
    switch (op) {
      case 'eq': and.push({ [name]: coerce(f, raw) }); break
      case 'gte': case 'lte': case 'gt': case 'lt': and.push({ [name]: { [op]: coerce(f, raw) } }); break
      case 'in': and.push({ [name]: { in: raw.split(',').map((x) => coerce(f, x.trim())) } }); break
      case 'contains':
        if (f.type !== 'String') throw new ReadError(400, 'bad_filter', `${name}__contains works on text only.`)
        and.push({ [name]: { contains: raw, mode: 'insensitive' } }); break
      case 'null': and.push(raw === 'true' ? { [name]: null } : { NOT: { [name]: null } }); break
      default: throw new ReadError(400, 'bad_filter', `Unknown filter "__${op}". Use __gte, __lte, __gt, __lt, __in, __contains or __null.`)
    }
  }
  const since = params.get('updated_since')
  if (since) {
    if (!hasField(m, 'updatedAt')) throw new ReadError(400, 'bad_filter', `${m.name} does not keep an updated time; use the change feed.`)
    and.push({ updatedAt: { gte: coerce({ name: 'updated_since', type: 'DateTime', kind: 'scalar', optional: false, list: false }, since) } })
  }
  const q = params.get('q')?.trim()
  if (q) {
    const text = [...fields.values()].filter((f) => f.type === 'String' && !f.list && !contactOnly.has(f.name))
    if (!text.length) throw new ReadError(400, 'bad_filter', `${m.name} has no text to search.`)
    for (const w of q.split(/\s+/).slice(0, 8)) {
      and.push({ OR: text.map((f) => ({ [f.name]: { contains: w, mode: 'insensitive' } })) })
    }
  }
  return and.length ? { AND: and } : {}
}

type CursorKey = [string | null, string]

export const encodeCursor = (k: CursorKey) => Buffer.from(JSON.stringify(k)).toString('base64url')
export function decodeCursor(s: string): CursorKey {
  try {
    const k = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'))
    if (Array.isArray(k) && k.length === 2 && typeof k[1] === 'string') return k as CursorKey
  } catch { /* fall through */ }
  throw new ReadError(400, 'bad_cursor', 'That cursor is not one this API gave out.')
}

/** Oldest change first, then id: the order a copy is kept in sync with. */
function orderFor(m: DictModel) {
  return hasField(m, 'updatedAt') ? [{ updatedAt: 'asc' }, { [m.idField]: 'asc' }] : [{ [m.idField]: 'asc' }]
}

function afterCursor(m: DictModel, c: CursorKey): Record<string, unknown> {
  const idField = m.fields.find((f) => f.name === m.idField)!
  const id = coerce(idField, c[1])
  if (!hasField(m, 'updatedAt')) return { [m.idField]: { gt: id } }
  const at = new Date(c[0] ?? 0)
  return { OR: [{ updatedAt: { gt: at } }, { updatedAt: at, [m.idField]: { gt: id } }] }
}

// ── shaping a record ─────────────────────────────────────────────────

function selectFor(m: DictModel) {
  return Object.fromEntries(readableFields(m).map((f) => [f.name, true]))
}

type Who = Map<string, { actor: string | null; at: Date }>

/** Who last changed each row, from the change feed. */
async function lastChangedBy(tx: Tx, entity: string, ids: string[]): Promise<Who> {
  const out: Who = new Map()
  if (!ids.length) return out
  const rows = await tx.$queryRawUnsafe<Array<{ rowId: string; actor: string | null; at: Date }>>(
    'SELECT DISTINCT ON ("rowId") "rowId", "actor", "at" FROM "ChangeLog" WHERE "entity" = $1 AND "rowId" = ANY($2::text[]) ORDER BY "rowId", "seq" DESC',
    entity, ids,
  )
  for (const r of rows) out.set(r.rowId, { actor: r.actor, at: r.at })
  return out
}

/** One row as a client sees it: contact fields only with the scope, free text scrubbed, provenance in _meta. */
export function shape(m: DictModel, row: Record<string, unknown>, reader: Reader, who?: Who) {
  const rule = ruleFor(m.name)
  const contacts = seesContacts(reader.scopes)
  const out: Record<string, unknown> = {}
  for (const f of readableFields(m)) {
    if (!(f.name in row)) continue
    out[f.name] = !contacts && rule.contactFields?.includes(f.name) ? null : plain(row[f.name])
  }
  const id = String(row[m.idField])
  const w = who?.get(id)
  const meta = {
    entity: m.name,
    id,
    updatedAt: plain(row.updatedAt ?? row.createdAt ?? null),
    version: typeof row.version === 'number' ? row.version : null,
    updatedBy: w?.actor ?? null,
    source: typeof row.source === 'string' ? `${rule.system ?? 'studio-mouse'}:${String(row.source).toLowerCase()}` : rule.system ?? 'studio-mouse',
  }
  return { ...scrub(out, { keepContacts: contacts }), _meta: meta }
}

function delegate(tx: Tx, m: DictModel) {
  const d = (tx as unknown as Record<string, { findMany: (a: unknown) => Promise<Record<string, unknown>[]>; findFirst: (a: unknown) => Promise<Record<string, unknown> | null> }>)[delegateName(m.name)]
  if (!d) throw new ReadError(404, 'unknown_entity', `No entity called "${m.name}".`)
  return d
}

// ── list, get, export ────────────────────────────────────────────────

export async function listRecords(tx: Tx, entity: string, params: URLSearchParams, reader: Reader, max = MAX_LIMIT) {
  const m = modelFor(entity, reader)
  const limit = Math.min(Math.max(Number(params.get('limit') ?? 100) || 100, 1), max)
  const where = whereFrom(m, params, reader)
  const cursor = params.get('cursor')
  const full = cursor ? { AND: [where, afterCursor(m, decodeCursor(cursor))] } : where
  const rows = await delegate(tx, m).findMany({ where: full, orderBy: orderFor(m), take: limit + 1, select: selectFor(m) })
  const page = rows.slice(0, limit)
  const who = await lastChangedBy(tx, m.name, page.map((r) => String(r[m.idField])))
  const last = page[page.length - 1]
  const hasMore = rows.length > limit
  return {
    entity: m.name,
    data: page.map((r) => shape(m, r, reader, who)),
    has_more: hasMore,
    next_cursor: hasMore && last ? encodeCursor([last.updatedAt instanceof Date ? last.updatedAt.toISOString() : null, String(last[m.idField])]) : null,
  }
}

/**
 * One record, by id or by another unique field (`by=poNumber`), with child
 * lists on request (`include=lines`), each child shaped by its own rules.
 */
export async function getRecord(tx: Tx, entity: string, key: string, params: URLSearchParams, reader: Reader) {
  const m = modelFor(entity, reader)
  const by = params.get('by') ?? m.idField
  const byField = m.fields.find((f) => f.name === by)
  if (!byField || (by !== m.idField && !byField.unique)) throw new ReadError(400, 'bad_lookup', `${m.name} can be looked up by ${[m.idField, ...m.fields.filter((f) => f.unique).map((f) => f.name)].join(' or ')}.`)
  const row = await delegate(tx, m).findFirst({ where: { [by]: coerce(byField, key) }, select: selectFor(m) })
  if (!row) throw new ReadError(404, 'not_found', `No ${m.name} with ${by} "${key}".`)
  const id = String(row[m.idField])
  const record: Record<string, unknown> = shape(m, row, reader, await lastChangedBy(tx, m.name, [id]))
  const wanted = (params.get('include') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  for (const rel of wanted) {
    const f = m.fields.find((x) => x.name === rel && x.kind === 'relation')
    const child = f ? findModel(f.relationTo!) : null
    if (!f || !child) throw new ReadError(400, 'bad_include', `${m.name} has no related list "${rel}".`)
    if (!canRead(child.name, reader.scopes)) throw new ReadError(403, 'scope', `Reading ${child.name} needs the "${ruleFor(child.name).scope}" scope.`)
    // The child's field that points back at this record.
    const back = child.fields.find((x) => x.kind === 'relation' && x.relationTo === m.name && x.relationFields?.length)
    const own = f.relationFields?.[0]
    let where: Record<string, unknown>
    if (f.list && back?.relationFields) where = { [back.relationFields[0]]: id }
    else if (!f.list && own) where = { [child.idField]: row[own] ?? '__none__' }
    else throw new ReadError(400, 'bad_include', `"${rel}" cannot be included; read ${child.name} with a filter instead.`)
    const kids = await delegate(tx, child).findMany({ where, orderBy: orderFor(child), take: 500, select: selectFor(child) })
    const who = await lastChangedBy(tx, child.name, kids.map((k) => String(k[child.idField])))
    const shaped = kids.map((k) => shape(child, k, reader, who))
    record[rel] = f.list ? shaped : shaped[0] ?? null
  }
  return record
}

/** One page of a table as NDJSON lines, kept under the response size cap. */
export async function exportPage(tx: Tx, entity: string, params: URLSearchParams, reader: Reader) {
  const p = new URLSearchParams(params)
  if (!p.get('limit')) p.set('limit', String(EXPORT_LIMIT))
  const page = await listRecords(tx, entity, p, reader, EXPORT_LIMIT)
  const lines: string[] = []
  let bytes = 0
  let cut: Record<string, unknown> | null = null
  for (const r of page.data) {
    const line = JSON.stringify(r)
    if (bytes + line.length > EXPORT_MAX_BYTES && lines.length) { cut = r; break }
    lines.push(line)
    bytes += line.length + 1
  }
  let next = page.next_cursor
  if (cut) {
    // Stopped early for size: continue from the last row sent.
    const sent = page.data[lines.length - 1] as { _meta: { id: string; updatedAt: string | null } }
    next = encodeCursor([sent._meta.updatedAt, sent._meta.id])
  }
  return { ndjson: lines.join('\n') + (lines.length ? '\n' : ''), count: lines.length, next_cursor: next, has_more: !!next }
}

// ── the change feed ──────────────────────────────────────────────────

/**
 * Everything that changed after `after` (a seq this feed gave out; 0 for the
 * start), oldest first, in the tables this reader can see. A deleted row is
 * op DELETE: drop it from your copy. oldest_seq says how far back the feed
 * goes; if your `after` is below it, re-export instead. latest_seq is the
 * newest change of all: note it before a full export, then follow from it.
 */
export async function changesSince(tx: Tx, after: string | null, limit: number, reader: Reader) {
  if (after && !/^\d+$/.test(after)) throw new ReadError(400, 'bad_cursor', 'after is a seq number from this feed.')
  const take = Math.min(Math.max(limit || 500, 1), 1000)
  const entities = visibleModels(reader).map((m) => m.name)
  const [rows, oldest, latest] = await Promise.all([
    tx.changeLog.findMany({ where: { seq: { gt: BigInt(after ?? '0') }, entity: { in: entities } }, orderBy: { seq: 'asc' }, take: take + 1 }),
    tx.changeLog.findFirst({ orderBy: { seq: 'asc' }, select: { seq: true } }),
    tx.changeLog.findFirst({ orderBy: { seq: 'desc' }, select: { seq: true } }),
  ])
  const page = rows.slice(0, take)
  const last = page[page.length - 1]
  return {
    changes: page.map((c) => ({ seq: plain(c.seq), entity: c.entity, id: c.rowId, op: c.op, at: plain(c.at), actor: c.actor, version: c.version })),
    next_after: last ? String(last.seq) : after ?? '0',
    has_more: rows.length > take,
    oldest_seq: oldest ? String(oldest.seq) : null,
    latest_seq: latest ? String(latest.seq) : '0',
  }
}

/** The data dictionary, for the entities this reader can see. */
export function schemaFor(reader: Reader) {
  const contacts = seesContacts(reader.scopes)
  const models = visibleModels(reader).map((m) => {
    const rule = ruleFor(m.name)
    const relations = m.fields.filter((f) => f.kind === 'relation' && canRead(f.relationTo!, reader.scopes))
    return {
      name: m.name,
      description: m.doc ?? null,
      scope: rule.scope,
      source: rule.system ?? 'studio-mouse',
      id_field: m.idField,
      tracks_changes: hasField(m, 'version'),
      fields: readableFields(m).map((f) => ({
        name: f.name, type: f.type, kind: f.kind, nullable: f.optional, list: f.list,
        ...(f.id ? { id: true } : {}), ...(f.unique ? { unique: true } : {}),
        ...(!contacts && rule.contactFields?.includes(f.name) ? { withheld: 'needs the contacts scope' } : {}),
        description: f.doc ?? null,
      })),
      relations: relations.map((f) => ({ name: f.name, to: f.relationTo, many: f.list, via: f.relationFields ?? null })),
    }
  })
  const used = new Set(models.flatMap((m) => m.fields.filter((f) => f.kind === 'enum').map((f) => f.type)))
  return {
    entities: models,
    enums: DICTIONARY.enums.filter((e) => used.has(e.name)).map((e) => ({ name: e.name, values: e.values, description: e.doc ?? null })),
  }
}
