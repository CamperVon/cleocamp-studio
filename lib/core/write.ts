import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Db } from '@/lib/core/read'
import type { Via } from '@/lib/mouse/actor'
import { isOutward, MOUSE_EXPOSURE } from '@/lib/core/mouse-ops'

/**
 * Writes by outside clients (Brandon, 13 Dec 2026: Poke "just needs to be
 * able to act the way you, Claude Code does (w/o coding changes)").
 *
 * Every write is an OPERATION. Most operations run one of Mouse's own tools,
 * the same code a chat turn runs, so a client is held to exactly the rules
 * Mouse is: the duplicate checks, the Shopify write-through, the PO receipt
 * tick-off, the refusals. Nothing here re-implements a business rule.
 *
 * Every write also needs:
 *   - an idempotency key: the same key again returns the first result, and
 *     the same key with different content is refused;
 *   - a reason, and optionally a source reference (an email id, a URL);
 *   - for a change to an existing record, the version the client read
 *     (`expected_version`); a record changed since is refused with its
 *     current state, never overwritten.
 * A dry run checks all of that and says what would happen, changing nothing.
 *
 * The GATE decides what happens next. APPLY runs it now. PROPOSE stores it
 * for Brandon, Cleo or Jane to approve on the Agent changes page, where
 * approving re-checks the version and runs the same tool as the approver.
 * A client whose key holds the `apply` scope has the PROPOSE operations
 * marked `appliesWithScope` run at once instead (Brandon, 14 Dec 2026: Poke
 * gets the facts or his approval in chat first, so approving again in Mouse
 * was double work). That is a per-client permission switched on the Connector
 * page, never a rule for one named agent; every other check still holds.
 * Since 15 Dec 2026 every Mouse tool that changes something is an operation
 * (Brandon: "expose everything to Poke"). The ones that send, reach a
 * customer's order, refund or delete for good are OUTWARD: applied at once
 * only for a key holding `send` as well, with `approval` naming who on the
 * team said to and their words (the record of a yes already given in chat,
 * not a second one), and the tool then runs as that person. Customer support
 * replies are still not an operation: Mouse cannot send them either; they are
 * a person's tap on the Support page (see lib/core/mouse-ops.ts).
 *
 * Every request, whatever its outcome, is a WriteRequest row: the audit log
 * and the approval queue in one.
 */

export type Gate = 'APPLY' | 'PROPOSE'
export type Status = 'APPLIED' | 'PROPOSED' | 'REJECTED' | 'STALE' | 'FAILED' | 'UNDONE' | 'WITHDRAWN'

export class WriteError extends Error {
  constructor(public status: 400 | 403 | 404 | 409 | 422 | 429, public code: string, message: string, public detail?: unknown) { super(message) }
}

/** Runs one of Mouse's tools as a person (null: nobody). Injected in tests. */
export type ToolRunner = (tool: string, input: Record<string, unknown>, personId: string | null, via?: Via | null) => Promise<unknown>

const runMouseTool: ToolRunner = async (tool, input, personId, via) => {
  const [{ TOOLS }, { asPerson }] = await Promise.all([import('@/lib/mouse/tools'), import('@/lib/mouse/actor')])
  const t = TOOLS[tool]
  if (!t) throw new Error(`Mouse has no tool "${tool}"`)
  // A client has no chat: tools that read a chat thread (keep_file) have operations of their own.
  return asPerson(personId, () => t.run(input, {}), via ?? null)
}

/** The Mouse tool definitions, for building input schemas. Loaded lazily (they pull in the whole app). */
export async function mouseToolDefs(names: string[]): Promise<Record<string, { description: string; input_schema: JsonSchema }>> {
  const { TOOLS } = await import('@/lib/mouse/tools')
  const out: Record<string, { description: string; input_schema: JsonSchema }> = {}
  for (const n of names) if (TOOLS[n]) out[n] = { description: String(TOOLS[n].def.description ?? ''), input_schema: TOOLS[n].def.input_schema as JsonSchema }
  return out
}

export type JsonSchema = { type?: string; properties?: Record<string, { type?: string; enum?: string[]; items?: unknown; description?: string }>; required?: string[] }

type Target = { entity: string; id: string; version: number; current: unknown }

type Op = {
  summary: string
  gate: Gate
  /** Reaches outside the app or cannot be undone, for this input: needs the `send` scope and an approval to apply at once (lib/core/mouse-ops.ts). */
  outward?: (input: Record<string, unknown>) => boolean
  /** How it is reversed, in words, for the capability matrix. */
  undoText?: string
  /** For a write that made a record the result does not name by id: find it. */
  recordOf?: (db: Db, result: unknown) => Promise<{ entity: string; id: string } | null>
  /** A PROPOSE operation that runs at once for a client holding the `apply` scope. */
  appliesWithScope?: true
  /** The Mouse tool this runs. */
  tool?: string
  /** Or its own code, for records Mouse has no tool for. */
  run?: (db: Db, input: Record<string, unknown>) => Promise<unknown>
  /** Own input schema (for `run` operations); tool operations use the tool's. */
  input?: z.ZodType<Record<string, unknown>>
  /** The existing record this changes, for the version check. */
  target?: (db: Db, input: Record<string, unknown>) => Promise<Target | null>
  /** Checks that refuse before anything is stored (dry runs included): throw a WriteError. */
  precheck?: (db: Db, input: Record<string, unknown>) => Promise<void>
  /** What the audit row keeps of the input, when the input carries file bytes. */
  stored?: (input: Record<string, unknown>) => Record<string, unknown>
  /** The table a new record lands in, so the audit row names what was made. */
  creates?: string
  /** Mark what it created as written through the API. */
  after?: (db: Db, result: unknown) => Promise<void>
  /** Reverse it. Returns what was done. */
  undo?: (db: Db, result: unknown, createdAt: Date, personId: string, run: ToolRunner) => Promise<string>
}

const idOf = (r: unknown): string | null => {
  const o = r as Record<string, unknown> | null
  return o && typeof o.id === 'string' ? o.id : null
}

const markSource = (table: 'note' | 'actionItem') => async (db: Db, r: unknown) => {
  const id = idOf(r)
  if (!id) return
  if (table === 'note') await db.note.updateMany({ where: { id }, data: { source: 'API' } })
  else await db.actionItem.updateMany({ where: { id }, data: { source: 'API' } })
}

const itemTarget = async (db: Db, i: Record<string, unknown>): Promise<Target | null> => {
  const r = await db.actionItem.findUnique({ where: { id: String(i.id ?? '') }, select: { id: true, version: true, title: true, resolved: true, urgent: true, dueDate: true, detail: true } })
  return r && { entity: 'ActionItem', id: r.id, version: r.version, current: r }
}

/** Close an item this client created (never one it only found already open). */
const closeCreated = async (db: Db, r: unknown, createdAt: Date) => {
  const id = idOf(r)
  const item = id ? await db.actionItem.findUnique({ where: { id }, select: { createdAt: true, resolved: true } }) : null
  if (!item || item.createdAt < createdAt) return 'Nothing to undo: it matched an item that was already open, which is left as it was.'
  if (item.resolved) return 'Already closed.'
  await db.actionItem.update({ where: { id: id! }, data: { resolved: true, resolvedAt: new Date(), resolutionNote: 'Undone: entered by an outside assistant by mistake.' } })
  return 'Closed it as undone.'
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, 'An ISO date, YYYY-MM-DD')
const cents = z.number().int().min(0).max(100_000_000)

const orderItem = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive().max(1_000_000),
  unitPriceCents: cents.optional(),
  sku: z.string().max(120).optional(),
  url: z.string().url().max(2000).optional(),
}).strict()

const ORDER_STATUS = ['ORDERED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'] as const

const recordOrderInput = z.object({
  merchant: z.string().min(1).max(200),
  orderNumber: z.string().min(1).max(120),
  orderedAt: date,
  items: z.array(orderItem).min(1).max(200),
  currency: z.enum(['USD', 'EUR', 'GBP', 'CAD']).optional(),
  subtotalCents: cents.optional(),
  shippingCents: cents.optional(),
  taxCents: cents.optional(),
  totalCents: cents,
  shipTo: z.string().max(1000).optional(),
  carrier: z.string().max(120).optional(),
  trackingNumber: z.string().max(200).optional(),
  estimatedDelivery: date.optional(),
  status: z.enum(ORDER_STATUS).optional(),
  notes: z.string().max(4000).optional(),
}).strict()

const updateOrderInput = z.object({
  id: z.string().min(1),
  status: z.enum(ORDER_STATUS).optional(),
  carrier: z.string().max(120).optional(),
  trackingNumber: z.string().max(200).optional(),
  estimatedDelivery: date.optional(),
  deliveredAt: date.optional(),
  notes: z.string().max(4000).optional(),
}).strict()

const day = (s: unknown) => (s ? new Date(String(s).length === 10 ? `${s}T12:00:00-08:00` : String(s)) : undefined)

// ── research tasks (parity with the retired /api/muse, Brandon 13 Dec 2026) ──

const openTask = async (db: Db, id: unknown) => {
  const t = await db.researchTask.findUnique({ where: { id: String(id ?? '') }, select: { id: true, status: true, version: true, number: true, title: true, reportedAt: true, summary: true } })
  if (!t || t.status === 'CANCELLED') throw new WriteError(404, 'not_found', 'No such research task.')
  if (t.status === 'CLOSED') throw new WriteError(409, 'closed', `Research task ${t.number} is closed.`)
  return t
}

const askInput = z.object({ task_id: z.string().min(1), question: z.string().min(1) }).strict()

const reportInput = z.object({
  task_id: z.string().min(1),
  summary: z.string(),
  report: z.string(),
  sources: z.array(z.record(z.string(), z.unknown())).optional(),
  comparisons: z.array(z.record(z.string(), z.unknown())).optional(),
  pdf: z.string().optional().describe('The report as a PDF, base64, at most 4 MB.'),
  attachments: z.array(z.object({ filename: z.string(), mediaType: z.string(), data: z.string().describe('base64') }).strict()).optional()
    .describe('Up to 5 files (PDF, PNG, JPEG, WebP, CSV, text, XLSX), 4 MB each. Sending a list replaces the files a previous post attached; leaving it out keeps them.'),
}).strict()

const lazyMuse = () => import('@/lib/muse')

/** A file's bytes are kept in Files, not in the audit row: the row keeps a fingerprint. */
const withoutBytes = (i: Record<string, unknown>) => {
  const fp = (b64: string) => ({ bytes: Buffer.byteLength(b64, 'base64'), sha256: createHash('sha256').update(b64).digest('hex') })
  const out: Record<string, unknown> = { ...i }
  if (typeof i.pdf === 'string') out.pdf = fp(i.pdf)
  if (Array.isArray(i.attachments)) out.attachments = (i.attachments as Array<{ filename: string; mediaType: string; data: string }>).map((a) => ({ filename: a.filename, mediaType: a.mediaType, ...fp(a.data) }))
  return out
}

const RESEARCH_OPS: Record<string, Op> = {
  ask_research_question: {
    summary: 'Ask a question on a research task. Mouse answers at once from the brief and the task\'s records, or puts it to the team; the answer then appears on the task when you read it back.',
    gate: 'APPLY', input: askInput, creates: 'ResearchQuestion',
    precheck: async (db, i) => {
      const { checkQuestion, LIMITS } = await lazyMuse()
      const t = await openTask(db, i.task_id)
      const q = checkQuestion({ question: i.question })
      if ('error' in q) throw new WriteError(400, 'invalid_input', q.error)
      const asked = await db.researchQuestion.count({ where: { taskId: t.id } })
      if (asked >= LIMITS.questionsPerTask) throw new WriteError(429, 'too_many_questions', `At most ${LIMITS.questionsPerTask} questions on one task. Post the report with what you have, and say what is still open.`)
      const { laMidnight } = await import('@/lib/dates')
      const today = await db.researchQuestion.count({ where: { createdAt: { gte: laMidnight(0) } } })
      if (today >= LIMITS.questionsPerDay) throw new WriteError(429, 'too_many_questions', 'Too many questions today. Try again tomorrow.')
    },
    run: async (_db, i) => {
      const { answerMuse, checkQuestion } = await lazyMuse()
      const q = checkQuestion({ question: i.question }) as { question: string }
      const r = await answerMuse(String(i.task_id), q.question)
      return {
        id: r.id, task_id: i.task_id, status: r.status, answer: r.answer,
        ...(r.status === 'pending' ? { note: 'Mouse has put this to the team. The answer will be on the task when you next read it.' } : {}),
      }
    },
  },
  post_research_report: {
    summary: 'Post the report on a research task: summary, markdown report, sources, comparisons by componentId, an optional PDF and attachments. Posting again replaces it. Shown to the team on the Muse page and emailed to whoever asked, the first time. Needs expected_version (the task\'s version).',
    gate: 'APPLY', input: reportInput, stored: withoutBytes,
    target: async (db, i) => {
      const r = await db.researchTask.findUnique({ where: { id: String(i.task_id ?? '') }, select: { id: true, version: true, number: true, title: true, status: true, reportedAt: true, summary: true } })
      return r && r.status !== 'CANCELLED' ? { entity: 'ResearchTask', id: r.id, version: r.version, current: r } : null
    },
    precheck: async (db, i) => {
      await openTask(db, i.task_id)
      const { checkReport } = await lazyMuse()
      const r = checkReport(i)
      if ('error' in r) throw new WriteError(400, 'invalid_input', r.error)
    },
    run: async (_db, i) => {
      const { checkReport, recordReport } = await lazyMuse()
      const r = checkReport(i)
      if ('error' in r) return r
      await recordReport(String(i.task_id), r)
      return { task_id: i.task_id, status: 'reported', sources: r.sources.length, comparisons: r.comparisons.length, pdf: !!r.pdf, attachments: r.attachments?.length ?? null, read_back: `GET /api/v1/research/${i.task_id}` }
    },
  },
}

// ── files from a client that has no chat (15 Dec 2026) ─────────────

const fileBytes = z.object({ filename: z.string().min(1).max(200), mediaType: z.string().min(3).max(120), data: z.string().min(1).describe('base64, at most 4 MB') }).strict()
const fileLink = z.object({ kind: z.enum(['product', 'component', 'vendor', 'purchase_order']), id: z.string().min(1) }).strict()

const keepFileInput = z.object({
  title: z.string().min(1).max(300), file: fileBytes,
  links: z.array(fileLink).max(50).optional().describe('What it is about. A photo kept on a purchase order prints on its PDF and goes with the PO email.'),
  notes: z.string().max(4000).optional(),
}).strict()

const colourPhotoInput = z.object({ productId: z.string().min(1), colorwayId: z.string().min(1), file: fileBytes }).strict()

const fingerprint = (i: Record<string, unknown>) => {
  const f = i.file as { filename: string; mediaType: string; data: string } | undefined
  if (!f) return i
  return { ...i, file: { filename: f.filename, mediaType: f.mediaType, bytes: Buffer.byteLength(f.data, 'base64'), sha256: createHash('sha256').update(f.data).digest('hex') } }
}

const FILE_OPS: Record<string, Op> = {
  keep_file: {
    summary: 'Keep a file in Files (Mouse\'s keep_file), sent as bytes since a client has no chat attachment: a colour card, a spec sheet, a reference photo. Link it to products, components, vendors or a PO; a photo on a PO prints on it and goes with its email.',
    gate: 'PROPOSE', appliesWithScope: true, input: keepFileInput, stored: fingerprint, creates: 'StoredFile',
    run: async (_db, i) => {
      const { keepFile } = await import('@/lib/files')
      const f = i.file as { filename: string; mediaType: string; data: string }
      const links = ((i.links as Array<{ kind: string; id: string }> | undefined) ?? []).map((l) => ({ kind: l.kind, recordId: l.id }))
      const r = await keepFile({ title: String(i.title), filename: f.filename, mediaType: f.mediaType, base64: f.data, notes: (i.notes as string) ?? null, links })
      return r.ok ? { kept: true, id: r.id, title: i.title, linked: links.length } : { kept: false, error: r.error }
    },
  },
  set_colour_photo: {
    summary: 'Give a colour that is not on Shopify a photo (Mouse\'s set_colour_photo), sent as bytes. A colour Shopify sells takes its photo from Shopify and is refused.',
    gate: 'PROPOSE', appliesWithScope: true, input: colourPhotoInput, stored: fingerprint,
    run: async (_db, i) => {
      const { setColourPhoto } = await import('@/lib/variant-photos')
      const r = await setColourPhoto(null, i, i.file as { filename: string; mediaType: string; data: string })
      return r.ok ? r : { ...r, error: (r as { reason?: string }).reason ?? 'Refused.' }
    },
  },
}

/** Cancel a PO this client drafted, while it is still a draft. */
const undoDraftPo = async (db: Db, r: unknown) => {
  const n = (r as { poNumber?: unknown } | null)?.poNumber
  if (typeof n !== 'string') return 'Nothing to undo: no purchase order was made.'
  const po = await db.purchaseOrder.findUnique({ where: { poNumber: n }, select: { status: true } })
  if (!po) return `PO ${n} is gone already.`
  if (po.status !== 'DRAFT') return `PO ${n} is ${po.status} now, not a draft, so it was left as it is. Cancel or close it in the app.`
  await db.purchaseOrder.update({ where: { poNumber: n }, data: { status: 'CANCELLED' } })
  await db.note.create({ data: { entityType: 'PURCHASE_ORDER', entityId: n, source: 'SYSTEM', content: `Draft PO ${n} cancelled: an outside assistant's draft, undone on the Agent changes page.` } })
  return `Cancelled draft PO ${n} (kept, marked CANCELLED).`
}

const HAND_WRITTEN: Record<string, Op> = {
  add_note: {
    summary: 'Record something worth keeping (Mouse\'s add_note). Mouse reads it labelled as written by an outside assistant.',
    gate: 'APPLY', tool: 'add_note', after: markSource('note'), creates: 'Note',
    undo: async (db, r) => {
      const id = idOf(r)
      if (!id) return 'Nothing to undo.'
      await db.note.updateMany({ where: { id, supersededAt: null }, data: { supersededAt: new Date() } })
      return 'Retired the note (kept, no longer read as current).'
    },
  },
  raise_question: {
    summary: 'Raise an open question for the team (Mouse\'s raise_question).',
    gate: 'APPLY', tool: 'raise_question', after: markSource('actionItem'), creates: 'ActionItem',
    undo: async (db, r, at) => closeCreated(db, r, at),
  },
  create_todo: {
    summary: 'Add a to-do for a person (Mouse\'s create_todo).',
    gate: 'APPLY', tool: 'create_todo', after: markSource('actionItem'), creates: 'ActionItem',
    undo: async (db, r, at) => closeCreated(db, r, at),
  },
  update_todo: {
    summary: 'Change an open to-do or question in place (Mouse\'s update_todo). Needs expected_version.',
    gate: 'APPLY', tool: 'update_todo', target: itemTarget,
  },
  resolve_item: {
    summary: 'Close a to-do or question with what happened (Mouse\'s resolve_item). Needs expected_version.',
    gate: 'APPLY', tool: 'resolve_item', target: itemTarget,
  },
  record_order: {
    summary: 'Record a purchase completed for the business: merchant, order number, items, prices, shipping, tax, ship-to, carrier, tracking, delivery estimate.',
    gate: 'APPLY', input: recordOrderInput, creates: 'OrderRecord',
    run: async (db, i) => {
      const dup = await db.orderRecord.findUnique({ where: { merchant_orderNumber: { merchant: String(i.merchant), orderNumber: String(i.orderNumber) } }, select: { id: true } })
      if (dup) return { error: `Order ${i.orderNumber} from ${i.merchant} is already recorded (${dup.id}). Use update_order_record to change it.` }
      return db.orderRecord.create({
        data: {
          merchant: String(i.merchant), orderNumber: String(i.orderNumber), orderedAt: day(i.orderedAt)!,
          items: i.items as never, currency: (i.currency as string) ?? 'USD',
          subtotalCents: (i.subtotalCents as number) ?? null, shippingCents: (i.shippingCents as number) ?? null,
          taxCents: (i.taxCents as number) ?? null, totalCents: i.totalCents as number,
          shipTo: (i.shipTo as string) ?? null, carrier: (i.carrier as string) ?? null, trackingNumber: (i.trackingNumber as string) ?? null,
          estimatedDelivery: day(i.estimatedDelivery) ?? null, status: (i.status as string) ?? 'ORDERED', notes: (i.notes as string) ?? null,
        },
        select: { id: true, merchant: true, orderNumber: true, totalCents: true, status: true },
      })
    },
    undo: async (db, r) => {
      const id = idOf(r)
      if (!id) return 'Nothing to undo.'
      await db.orderRecord.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } })
      return 'Marked the order record as entered by mistake (kept, hidden from lists).'
    },
  },
  update_order_record: {
    summary: 'Update a recorded purchase: status, carrier, tracking, delivery estimate or date, notes. Needs expected_version.',
    gate: 'APPLY', input: updateOrderInput,
    target: async (db, i) => {
      const r = await db.orderRecord.findFirst({ where: { id: String(i.id), deletedAt: null } })
      return r && { entity: 'OrderRecord', id: r.id, version: r.version, current: r }
    },
    run: async (db, i) => db.orderRecord.update({
      where: { id: String(i.id) },
      data: {
        ...(i.status !== undefined ? { status: String(i.status) } : {}),
        ...(i.carrier !== undefined ? { carrier: String(i.carrier) } : {}),
        ...(i.trackingNumber !== undefined ? { trackingNumber: String(i.trackingNumber) } : {}),
        ...(i.estimatedDelivery !== undefined ? { estimatedDelivery: day(i.estimatedDelivery) } : {}),
        ...(i.deliveredAt !== undefined ? { deliveredAt: day(i.deliveredAt) } : {}),
        ...(i.notes !== undefined ? { notes: String(i.notes) } : {}),
      },
      select: { id: true, status: true, trackingNumber: true, estimatedDelivery: true, deliveredAt: true },
    }),
  },
  update_purchase_order: {
    summary: 'Change a purchase order: dates, status, deposit paid, received, terms, notes (Mouse\'s update_purchase_order). Waits for a person unless the key holds the apply scope, because the notes and terms print on what the vendor receives. Needs expected_version.',
    gate: 'PROPOSE', appliesWithScope: true, tool: 'update_purchase_order',
    target: async (db, i) => {
      const r = await db.purchaseOrder.findUnique({ where: { poNumber: String(i.poNumber ?? '').replace(/^PO\s*/i, '') }, select: { id: true, version: true, poNumber: true, status: true, orderedAt: true, expectedAt: true, receivedAt: true, notes: true } })
      return r && { entity: 'PurchaseOrder', id: r.id, version: r.version, current: r }
    },
  },
  log_inventory_event: {
    summary: 'Record a stock movement: received, used, counted, shipped (Mouse\'s log_inventory_event). Waits for a person unless the key holds the apply scope. Finished goods change Shopify; a component at a vendor (atVendorId) changes that vendor\'s stock. Mouse\'s duplicate checks apply.',
    gate: 'PROPOSE', appliesWithScope: true, tool: 'log_inventory_event',
    undo: async (_db, r, _at, personId, run) => {
      const eventId = (r as { eventId?: unknown } | null)?.eventId
      if (typeof eventId !== 'string') return 'Nothing to undo: no stock event was written.'
      const out = await run('correct_inventory_event', { eventId, note: 'Undone: an outside assistant\'s entry, reversed on the Agent changes page.' }, personId) as { error?: string }
      return out?.error ? `Could not reverse it: ${out.error}` : 'Reversed with a correction event (the ledger is never edited).'
    },
  },
  update_component: {
    summary: 'Change a component: price, lead time, vendor, names (Mouse\'s update_component). Waits for a person unless the key holds the apply scope, since a cost of record feeds every margin. Needs expected_version.',
    gate: 'PROPOSE', appliesWithScope: true, tool: 'update_component',
    target: async (db, i) => {
      const r = await db.component.findUnique({ where: { id: String(i.id ?? '') }, select: { id: true, version: true, name: true, unitCostCents: true, leadTimeDays: true, vendorId: true } })
      return r && { entity: 'Component', id: r.id, version: r.version, current: r }
    },
  },
  ...RESEARCH_OPS,
  ...FILE_OPS,
}

/**
 * Every other Mouse tool that changes something, as an operation of the same
 * name (Brandon, 15 Dec 2026: "expose everything"). Each runs Mouse's own tool
 * with Mouse's checks; it applies at once for a key holding write and apply,
 * and waits on the Agent changes page otherwise. lib/core/mouse-ops.ts says
 * which are outward and how each is undone.
 */
function generated(): Record<string, Op> {
  const out: Record<string, Op> = {}
  for (const [tool, e] of Object.entries(MOUSE_EXPOSURE)) {
    if (e.as !== 'operation' || HAND_WRITTEN[tool]) continue
    out[tool] = {
      summary: `Mouse's ${tool} tool, with every check it makes. list_operations gives its full description and fields.`,
      gate: 'PROPOSE', appliesWithScope: true, tool,
      ...(tool === 'create_purchase_order' ? {
        summary: 'Draft a purchase order (Mouse\'s create_purchase_order). Always a DRAFT: nothing is sent. Answers with the PO number. Vendor, lines (componentId, productVariantId or a description), dates, currency, deposit percent, payment terms, delivery address, notes, and language (en, es, it, en_es, en_it) with the second-language wording (descriptionAlt, unitAlt, paymentTermsAlt, notesAlt) for a bilingual document. Read the document back with get_document.',
        undo: async (db: Db, r: unknown) => undoDraftPo(db, r),
        recordOf: async (db: Db, r: unknown) => {
          const n = (r as { poNumber?: unknown } | null)?.poNumber
          const po = typeof n === 'string' ? await db.purchaseOrder.findUnique({ where: { poNumber: n }, select: { id: true } }) : null
          return po && { entity: 'PurchaseOrder', id: po.id }
        },
      } : {}),
    }
  }
  return out
}

export const OPERATIONS: Record<string, Op> = { ...HAND_WRITTEN, ...generated() }
for (const [name, o] of Object.entries(OPERATIONS)) {
  const e = MOUSE_EXPOSURE[name]
  if (e?.as === 'operation') {
    if (e.outward) o.outward = (i) => isOutward(name, i)
    o.undoText = e.undo
  }
}

// ── input checks for tool operations ─────────────────────────────────

/** Check input against a Mouse tool's JSON schema: known keys, required keys, basic types. */
export function checkToolInput(schema: JsonSchema, input: Record<string, unknown>): string | null {
  const props = schema.properties ?? {}
  for (const k of Object.keys(input)) if (!(k in props)) return `Unknown field "${k}". Fields: ${Object.keys(props).join(', ')}.`
  for (const k of schema.required ?? []) if (input[k] === undefined || input[k] === null || input[k] === '') return `"${k}" is required.`
  for (const [k, v] of Object.entries(input)) {
    const p = props[k]
    if (v === undefined || v === null) continue
    const t = p.type
    if (t === 'string' && typeof v !== 'string') return `"${k}" must be text.`
    if (t === 'number' && typeof v !== 'number') return `"${k}" must be a number.`
    if (t === 'boolean' && typeof v !== 'boolean') return `"${k}" must be true or false.`
    if (t === 'array' && !Array.isArray(v)) return `"${k}" must be a list.`
    if (p.enum && !p.enum.includes(String(v))) return `"${k}" must be one of ${p.enum.join(', ')}.`
  }
  return null
}

/** A Mouse tool's result that says it did not do it. Their refusals come back as { error }, not as throws. */
export function toolRefused(r: unknown): string | null {
  const o = r as Record<string, unknown> | null
  if (!o || typeof o !== 'object') return null
  if (typeof o.error === 'string' && o.error) return o.error
  for (const k of ['saved', 'applied', 'updated', 'resolved', 'handed']) if (o[k] === false) return typeof o.reason === 'string' ? o.reason : `Mouse's tool answered ${k}: false.`
  return null
}

// ── the request ──────────────────────────────────────────────────────

export type Writer = { clientId: string; scopes: readonly string[] }
export type WriteBody = {
  operation?: unknown; input?: unknown; idempotency_key?: unknown; reason?: unknown
  source_ref?: unknown; expected_version?: unknown; dry_run?: unknown; approval?: unknown
}
export type WriteDeps = { db: Db; runTool?: ToolRunner }

const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)))
const hashOf = (op: string, input: unknown) => createHash('sha256').update(JSON.stringify([op, input])).digest('hex')

/**
 * What happens to this operation for a client with these scopes. An outward
 * change (an email, a customer's order, a refund, a permanent delete) applies
 * at once only with the `send` scope as well, and then only with an approval
 * (performWrite refuses it without one); otherwise it waits for a person.
 */
export function gateFor(op: Pick<Op, 'gate' | 'appliesWithScope' | 'outward'>, scopes: readonly string[], input?: Record<string, unknown>): Gate {
  const applies = op.gate === 'PROPOSE' && op.appliesWithScope && scopes.includes('write') && scopes.includes('apply')
  if (!applies) return op.gate
  if (input && op.outward?.(input) && !scopes.includes('send')) return 'PROPOSE'
  return 'APPLY'
}

export type Approval = { personId: string; by: string; words: string; at: string | null }

/**
 * Who on the team said to do this, and their words. Required for an outward
 * change applied at once; optional otherwise. Either way the tool then runs as
 * that person, so Mouse's records carry their name, and the words are kept in
 * the audit row. It records an approval given in chat; it is not a second one.
 */
export async function checkApproval(db: Db, raw: unknown): Promise<Approval | null> {
  if (raw === undefined || raw === null) return null
  const a = raw as { by?: unknown; words?: unknown; at?: unknown }
  if (typeof raw !== 'object' || typeof a.by !== 'string' || !a.by.trim() || typeof a.words !== 'string' || a.words.trim().length < 2) {
    throw new WriteError(400, 'approval', 'approval is { by: the team member\'s name or id, words: what they said, verbatim, at?: ISO time }.')
  }
  const by = a.by.trim()
  const people = await db.person.findMany({ where: { active: true, external: false, OR: [{ id: by }, { name: { equals: by, mode: 'insensitive' } }, { name: { startsWith: `${by} `, mode: 'insensitive' } }] }, select: { id: true, name: true } })
  if (people.length !== 1) throw new WriteError(400, 'approval', people.length ? `"${by}" matches ${people.length} people: give the id.` : `"${by}" is not a team member on file. Name Brandon, Cleo or Jane (or their id).`)
  return { personId: people[0].id, by: people[0].name, words: a.words.trim().slice(0, 2000), at: typeof a.at === 'string' ? a.at.slice(0, 40) : null }
}

/**
 * An approval recorded in the reason instead of the approval field (Brandon,
 * 15 Dec 2026: "confirmed:true plus a reason recording Brandon's approval
 * means apply now"). It counts only when the reason names exactly one team
 * member on file as a whole word, so "Brandon approved the exact text and
 * said Send" runs as Brandon; a reason naming nobody, or two people, does not.
 */
export async function approvalFromReason(db: Db, reason: string): Promise<Approval | null> {
  const people = await db.person.findMany({ where: { active: true, external: false }, select: { id: true, name: true } })
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean)
  const said = new Set(words(reason))
  const firstNames = new Map<string, Array<{ id: string; name: string }>>()
  for (const p of people) { const f = words(p.name)[0]; if (f) firstNames.set(f, [...(firstNames.get(f) ?? []), p]) }
  const named = [...firstNames].filter(([f]) => said.has(f))
  if (named.length !== 1 || named[0][1].length !== 1) return null
  const p = named[0][1][0]
  return { personId: p.id, by: p.name, words: reason.slice(0, 2000), at: null }
}

/** The operations, with the gate each has for the caller when its scopes are given. */
export function listOperations(scopes?: readonly string[]) {
  return Object.entries(OPERATIONS).map(([name, o]) => ({
    name, summary: o.summary, gate: scopes ? gateFor(o, scopes) : o.gate,
    ...(o.appliesWithScope ? { applies_now_with_scope: 'apply' } : {}),
    ...(o.outward ? { outward: 'Sends, reaches a customer or cannot be undone (for some or all input): applies at once only with the send scope and an approval.' } : {}),
    needs_expected_version: !!o.target, mouse_tool: o.tool ?? null, undoable: !!o.undo,
    undo: o.undoText ?? (o.undo ? 'Undo on the Agent changes page.' : 'No automatic undo: change it back with another operation.'),
  }))
}

/** The JSON schema of each operation's input, for the OpenAPI document and MCP. */
export async function operationSchemas(): Promise<Record<string, unknown>> {
  const defs = await mouseToolDefs(Object.values(OPERATIONS).map((o) => o.tool!).filter(Boolean))
  const out: Record<string, unknown> = {}
  for (const [name, o] of Object.entries(OPERATIONS)) out[name] = o.tool ? defs[o.tool]?.input_schema : z.toJSONSchema(o.input!)
  return out
}

/** Mouse's own description of each operation that runs one of its tools. */
export async function operationDescriptions(): Promise<Record<string, string>> {
  const defs = await mouseToolDefs(Object.values(OPERATIONS).map((o) => o.tool!).filter(Boolean))
  const out: Record<string, string> = {}
  for (const [name, o] of Object.entries(OPERATIONS)) out[name] = o.tool ? `${o.tool === name ? '' : `${o.summary} `}${defs[o.tool]?.description ?? o.summary}`.trim() : o.summary
  return out
}

async function validate(name: string, op: Op, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (op.input) {
    const r = op.input.safeParse(input)
    if (!r.success) throw new WriteError(400, 'invalid_input', r.error.issues.map((x) => `${x.path.join('.') || 'input'}: ${x.message}`).join('; '))
    return r.data
  }
  const defs = await mouseToolDefs([op.tool!])
  const bad = checkToolInput(defs[op.tool!].input_schema, input)
  if (bad) throw new WriteError(400, 'invalid_input', `${name}: ${bad}`)
  return input
}

/** One write from a client. Returns the status to answer with and the body. */
export async function performWrite(deps: WriteDeps, w: Writer, body: WriteBody): Promise<{ status: number; body: Record<string, unknown> }> {
  const run = deps.runTool ?? runMouseTool
  if (!w.scopes.includes('write')) throw new WriteError(403, 'scope', 'Writing needs the "write" scope, which this key does not have.')
  const name = String(body.operation ?? '')
  const op = OPERATIONS[name]
  if (!op) throw new WriteError(404, 'unknown_operation', `No operation "${name}". GET /api/v1/operations lists them.`)
  const key = typeof body.idempotency_key === 'string' ? body.idempotency_key.trim() : ''
  if (key.length < 8 || key.length > 200) throw new WriteError(400, 'idempotency_key', 'Every write needs an idempotency_key (8 to 200 characters), new for each change you mean to make.')
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (!reason) throw new WriteError(400, 'reason', 'Every write needs a reason: why you are making it, in a sentence.')
  if (reason.length > 2000) throw new WriteError(400, 'reason', 'Keep the reason under 2,000 characters.')
  const sourceRef = typeof body.source_ref === 'string' && body.source_ref.trim() ? body.source_ref.trim().slice(0, 500) : null
  const raw = body.input && typeof body.input === 'object' && !Array.isArray(body.input) ? body.input as Record<string, unknown> : {}
  const input = await validate(name, op, raw)
  const hash = hashOf(name, input)
  const dryRun = body.dry_run === true
  let approval = await checkApproval(deps.db, body.approval)
  const gate = gateFor(op, w.scopes, input)
  const outward = !!op.outward?.(input)
  if (outward && gate === 'APPLY' && !approval) approval = await approvalFromReason(deps.db, reason)
  if (outward && gate === 'APPLY' && !approval) {
    throw new WriteError(400, 'approval_required', `${name} with this input reaches outside the app or cannot be undone. Say who on the team approved it: approval: { by, words } with their exact words, or a reason that names them ("Brandon approved this exact text and said Send"). Nothing was stored.`)
  }

  if (!dryRun) {
    const seen = await deps.db.writeRequest.findUnique({ where: { clientId_idempotencyKey: { clientId: w.clientId, idempotencyKey: key } } })
    if (seen) {
      if (seen.requestHash !== hash) throw new WriteError(409, 'idempotency_conflict', 'That idempotency_key was already used for a different write. Use a new key for a new change.')
      return { status: 200, body: { ...answer(seen), replayed: true } }
    }
  }

  let target: Target | null = null
  if (op.target) {
    target = await op.target(deps.db, input)
    if (!target) throw new WriteError(404, 'not_found', `${name}: the record it changes was not found.`)
    if (typeof body.expected_version !== 'number') throw new WriteError(400, 'expected_version', `${name} changes an existing ${target.entity}: send expected_version, the _meta.version you read (now ${target.version}).`)
    if (body.expected_version !== target.version) throw new WriteError(409, 'stale', `${target.entity} ${target.id} changed since you read it (you sent version ${body.expected_version}, it is now ${target.version}). Read it again and decide afresh.`, json(target.current))
  }

  if (op.precheck) await op.precheck(deps.db, input)

  if (dryRun) {
    return {
      status: 200,
      body: {
        dry_run: true, operation: name, would: gate === 'APPLY' ? 'apply now' : 'wait for a person to approve on the Agent changes page',
        gate, outward, runs_as: approval?.by ?? null, input: json(op.stored ? op.stored(input) : input), record: target ? { entity: target.entity, id: target.id, version: target.version, current: json(target.current) } : null,
        note: op.tool ? `Runs Mouse's ${op.tool} tool, with every check it makes. Some of those (duplicates, what a PO still owes) only run for real, so a dry run that passes can still be refused.` : undefined,
      },
    }
  }

  const base = {
    clientId: w.clientId, idempotencyKey: key, requestHash: hash, operation: name, reason, sourceRef, gate,
    // The approval rides with the input it approved, so the audit row and the Agent changes page show it.
    input: json({ ...(op.stored ? op.stored(input) : input), ...(approval ? { _approval: approval } : {}) }),
    recordEntity: target?.entity ?? null, recordId: target?.id ?? null, recordVersion: target?.version ?? null,
  }
  let row
  try {
    row = await deps.db.writeRequest.create({ data: { ...base, status: gate === 'APPLY' ? 'FAILED' : 'PROPOSED' } })
  } catch (e) {
    // Two requests with one key at once: the other one won.
    if ((e as { code?: string }).code === 'P2002') throw new WriteError(409, 'idempotency_conflict', 'That idempotency_key is being used by another request right now.')
    throw e
  }
  if (gate === 'PROPOSE') return { status: 202, body: answer(row) }

  const done = await execute(deps.db, op, name, input, approval?.personId ?? null, run, await viaOf(deps.db, w.clientId))
  const saved = await deps.db.writeRequest.update({ where: { id: row.id }, data: { status: done.ok ? 'APPLIED' : 'FAILED', result: json(done.result), ...(await made(deps.db, op, done.ok, done.result)) } })
  return { status: done.ok ? 200 : 422, body: answer(saved) }
}

/** For a write that made a record, the audit row names it. */
const made = async (db: Db, op: Op, ok: boolean, result: unknown) => {
  if (ok && op.recordOf) {
    const r = await op.recordOf(db, result).catch(() => null)
    return r ? { recordEntity: r.entity, recordId: r.id } : {}
  }
  const id = ok && op.creates ? idOf(result) : null
  return id ? { recordEntity: op.creates!, recordId: id } : {}
}

/** The client as its records name it. */
async function viaOf(db: Db, clientId: string): Promise<Via | null> {
  const c = await db.apiClient.findUnique({ where: { id: clientId }, select: { name: true, personId: true } })
  return c && { name: c.name, owned: !!c.personId }
}

async function execute(db: Db, op: Op, name: string, input: Record<string, unknown>, personId: string | null, run: ToolRunner, via: Via | null): Promise<{ ok: boolean; result: unknown }> {
  let result: unknown
  // The approval is kept beside the input, never passed to the tool.
  const { _approval: _a, ...clean } = input
  void _a
  input = clean
  try {
    result = op.run ? await op.run(db, input) : await run(op.tool!, input, personId, via)
  } catch (e) {
    return { ok: false, result: { error: `${name} failed: ${e instanceof Error ? e.message : String(e)}` } }
  }
  const refused = toolRefused(result)
  if (refused) return { ok: false, result: { error: refused, detail: json(result) } }
  if (op.after) await op.after(db, result)
  return { ok: true, result }
}

type Row = {
  id: string; operation: string; status: string; gate: string; result: unknown; recordEntity: string | null; recordId: string | null; createdAt: Date; decidedAt?: Date | null
  clientId?: string; reason?: string; sourceRef?: string | null; recordVersion?: number | null; input?: unknown; decisionNote?: string | null; undoneAt?: Date | null
}

function answer(r: Row): Record<string, unknown> {
  const msg: Record<string, string> = {
    APPLIED: 'Done. A person can still undo it on the Agent changes page where the operation allows.', PROPOSED: 'Waiting for Brandon, Cleo or Jane to approve it on the Agent changes page. Poll GET /api/v1/writes/{id}.',
    FAILED: 'Not done: Mouse refused it. The result says why.', REJECTED: 'A person rejected it.', STALE: 'Not applied: the record changed before it was approved.',
    UNDONE: 'It was applied, then undone by a person.', WITHDRAWN: 'You withdrew it before anyone decided; nothing ran.',
  }
  return {
    write_id: r.id, operation: r.operation, status: r.status, gate: r.gate, message: msg[r.status] ?? r.status, result: r.result ?? null,
    record: r.recordId ? { entity: r.recordEntity, id: r.recordId, version_read: r.recordVersion ?? null } : null, created_at: r.createdAt, decided_at: r.decidedAt ?? null,
    // The audit row as the team sees it on the Agent changes page.
    audit: { client: r.clientId ?? null, reason: r.reason ?? null, source_ref: r.sourceRef ?? null, input: r.input ?? null, decision_note: r.decisionNote ?? null, undone_at: r.undoneAt ?? null },
  }
}

/** A client reading back one of its own writes. */
export async function getWrite(db: Db, w: Writer, id: string) {
  const r = await db.writeRequest.findFirst({ where: { id, clientId: w.clientId } })
  if (!r) throw new WriteError(404, 'not_found', 'No write with that id from this client.')
  return answer(r)
}

// ── what a person does on the Agent changes page ─────────────────────

/** Approve a proposal: re-check the version, then run it as the person approving. */
export async function approveWrite(deps: WriteDeps, id: string, personId: string, note?: string) {
  const run = deps.runTool ?? runMouseTool
  const r = await deps.db.writeRequest.findUnique({ where: { id } })
  if (!r || r.status !== 'PROPOSED') throw new WriteError(409, 'not_pending', 'That change is no longer waiting.')
  const op = OPERATIONS[r.operation]
  if (!op) throw new WriteError(409, 'unknown_operation', `"${r.operation}" is no longer an operation.`)
  const input = r.input as Record<string, unknown>
  const decided = { decidedById: personId, decidedAt: new Date(), decisionNote: note?.trim() || null }
  if (op.target) {
    const now = await op.target(deps.db, input)
    if (!now || now.version !== r.recordVersion) {
      await deps.db.writeRequest.update({ where: { id }, data: { status: 'STALE', ...decided, result: { error: now ? `It changed since the assistant read it (version ${r.recordVersion}, now ${now.version}).` : 'The record is gone.' } } })
      return { status: 'STALE' as const }
    }
  }
  const done = await execute(deps.db, op, r.operation, input, personId, run, await viaOf(deps.db, r.clientId))
  await deps.db.writeRequest.update({ where: { id }, data: { status: done.ok ? 'APPLIED' : 'FAILED', ...decided, result: json(done.result), ...(await made(deps.db, op, done.ok, done.result)) } })
  return { status: done.ok ? 'APPLIED' as const : 'FAILED' as const, result: done.result }
}

/**
 * A client takes back one of its own proposals before anyone decides on it
 * (Brandon, 15 Dec 2026: "so a mistaken proposal can be deleted without me").
 * Only its own, only while it is still waiting; nothing runs. The row stays,
 * as WITHDRAWN with the client's reason, because the audit log is never edited away.
 */
export async function withdrawWrite(db: Db, w: Writer, id: string, reason: unknown) {
  if (!w.scopes.includes('write')) throw new WriteError(403, 'scope', 'Withdrawing a change needs the "write" scope.')
  const why = typeof reason === 'string' ? reason.trim() : ''
  if (!why) throw new WriteError(400, 'reason', 'Say why you are withdrawing it, in a sentence.')
  const r = await db.writeRequest.findFirst({ where: { id, clientId: w.clientId } })
  if (!r) throw new WriteError(404, 'not_found', 'No write with that id from this client.')
  const n = await db.writeRequest.updateMany({ where: { id, clientId: w.clientId, status: 'PROPOSED' }, data: { status: 'WITHDRAWN', decidedAt: new Date(), decisionNote: `Withdrawn by the assistant: ${why.slice(0, 2000)}` } })
  if (!n.count) throw new WriteError(409, 'not_pending', `That change is no longer waiting (it is ${r.status}), so there is nothing to withdraw.`)
  return answer(await db.writeRequest.findUniqueOrThrow({ where: { id } }))
}

export async function rejectWrite(db: Db, id: string, personId: string, note?: string) {
  const n = await db.writeRequest.updateMany({ where: { id, status: 'PROPOSED' }, data: { status: 'REJECTED', decidedById: personId, decidedAt: new Date(), decisionNote: note?.trim() || null } })
  if (!n.count) throw new WriteError(409, 'not_pending', 'That change is no longer waiting.')
}

/** Undo an applied write, where its operation knows how. Never an edit of history: a new change. */
export async function undoWrite(deps: WriteDeps, id: string, personId: string) {
  const run = deps.runTool ?? runMouseTool
  const r = await deps.db.writeRequest.findUnique({ where: { id } })
  if (!r || r.status !== 'APPLIED') throw new WriteError(409, 'not_applied', 'Only an applied change can be undone.')
  const op = OPERATIONS[r.operation]
  if (!op?.undo) throw new WriteError(422, 'no_undo', 'This kind of change has no automatic undo. Change it back in the app, or tell Mouse.')
  const said = await op.undo(deps.db, r.result, r.createdAt, personId, run)
  await deps.db.writeRequest.update({ where: { id }, data: { status: 'UNDONE', undoneById: personId, undoneAt: new Date(), decisionNote: [r.decisionNote, `Undo: ${said}`].filter(Boolean).join(' ') } })
  return said
}
