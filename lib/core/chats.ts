import { TZDate } from '@date-fns/tz'
import type { Tx, Reader } from '@/lib/core/read'
import { ReadError } from '@/lib/core/read'
import { scrubText } from '@/lib/mcp/scrub'
import { seesContacts } from '@/lib/core/entities'
import { PRACTICE_TITLE } from '@/lib/mouse/practice'
import { FROM_CLAUDE_TITLE } from '@/lib/mcp/tell'

/**
 * Conversations with Mouse, read by outside clients (14 Dec 2026). Brandon:
 * Poke could not check that Jane had logged the NYC sale pull on 7 Dec,
 * because it could read every record but not what was said to Mouse.
 *
 * Read only: every function here takes the READ ONLY transaction the caller
 * opened, and nothing here can send, edit or delete a message. It needs the
 * `chats` scope, which a person can switch off for one client on the
 * Connector page without touching that client's other reads or writes.
 *
 * Provenance on every message: thread, message id, time, role, and the
 * sender only as the record tagged it. ChatMessage.personId is set by code
 * from the sender's own sign-in from 14 Dec 2026; before that the sender was
 * never stored, so it is "unknown". The conversation's owner (ChatThread.
 * personId, the person whose main chat it is) is reported beside it as just
 * that, never as the sender. Nothing is inferred from the words.
 *
 * Secrets come out of the text whoever asks (lib/mcp/scrub.ts: keys, cards,
 * bank details, passwords, PINs, government ids), and the answer says when
 * something was withheld. Email addresses and phone numbers stay only for a
 * client holding the contacts or pii scope, as everywhere else. Attachments
 * are named, never served: the bytes are not part of any read.
 */

export const CHAT_SCOPE = 'chats'

export function needsChats(reader: Reader) {
  if (!reader.scopes.includes(CHAT_SCOPE)) {
    throw new ReadError(403, 'scope', 'Reading conversations with Mouse needs the "chats" scope, which this key does not have (it can be switched on for this client on the Connector page).')
  }
}

// ── dates (Los Angeles calendar days) ────────────────────────────────

const YMD = /^\d{4}-\d{2}-\d{2}$/
function laDayStart(ymd: string, plusDays = 0): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(new TZDate(y, m - 1, d + plusDays, 'America/Los_Angeles').getTime())
}
const laDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d)
const laTime = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' }).format(d)

/** date_from / date_to as Los Angeles calendar days, both inclusive. */
export function dateRange(from?: string | null, to?: string | null): { gte?: Date; lt?: Date } {
  for (const [n, v] of [['date_from', from], ['date_to', to]] as const) {
    if (v && !YMD.test(v)) throw new ReadError(400, 'bad_filter', `${n} is a calendar date, YYYY-MM-DD (Los Angeles), not "${v}".`)
  }
  const r: { gte?: Date; lt?: Date } = {}
  if (from) r.gte = laDayStart(from)
  if (to) r.lt = laDayStart(to, 1)
  if (r.gte && r.lt && r.gte >= r.lt) throw new ReadError(400, 'bad_filter', 'date_from is after date_to.')
  return r
}

// ── cursors and limits ───────────────────────────────────────────────

export const DEFAULT_LIMIT = 10
export const MAX_LIMIT = 50
const clampLimit = (n: number | undefined, dflt = DEFAULT_LIMIT, max = MAX_LIMIT) => Math.min(Math.max(Math.trunc(n ?? dflt) || dflt, 1), max)

/** An offset tied to the question it came from, so a cursor cannot be replayed against another one. */
function encodeCursor(kind: string, key: string, offset: number) {
  return Buffer.from(JSON.stringify([kind, key, offset])).toString('base64url')
}
function decodeCursor(kind: string, key: string, s?: string | null): number {
  if (!s) return 0
  try {
    const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'))
    if (Array.isArray(v) && v[0] === kind && v[1] === key && Number.isInteger(v[2]) && v[2] >= 0) return v[2]
  } catch { /* fall through */ }
  throw new ReadError(400, 'bad_cursor', 'That cursor belongs to a different search, or is not one this API gave out. Repeat the same search with the cursor it returned.')
}

// ── people ───────────────────────────────────────────────────────────

type PersonLite = { id: string; name: string }

/** A person by id or name (whole name or first name, any case), or a clear refusal. */
async function resolvePerson(tx: Tx, who: string): Promise<PersonLite> {
  const w = who.trim()
  const people = await tx.person.findMany({ select: { id: true, name: true } })
  const byId = people.find((p) => p.id === w)
  if (byId) return byId
  const lc = w.toLowerCase()
  const exact = people.filter((p) => p.name.toLowerCase() === lc)
  const first = exact.length ? exact : people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === lc)
  if (first.length === 1) return first[0]
  if (first.length > 1) throw new ReadError(400, 'ambiguous_person', `"${who}" fits ${first.map((p) => `${p.name} (${p.id})`).join(', ')}. Pass the id.`)
  throw new ReadError(400, 'unknown_person', `No person called "${who}" in Studio Mouse.`)
}

async function namesFor(tx: Tx, ids: (string | null)[]): Promise<Map<string, string>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))]
  if (!want.length) return new Map()
  const rows = await tx.person.findMany({ where: { id: { in: want } }, select: { id: true, name: true } })
  return new Map(rows.map((r) => [r.id, r.name]))
}

// ── shaping ──────────────────────────────────────────────────────────

const KINDS = ['key', 'card', 'bank details', 'password', 'code', 'id number', 'email', 'phone'] as const

/** Text as a client may see it, and which kinds of thing were taken out. */
export function cleanText(text: string, reader: Reader): { text: string; withheld: string[] } {
  const out = scrubText(text, { keepContacts: seesContacts(reader.scopes) })
  const n = (s: string, k: string) => s.split(`[removed: ${k}]`).length - 1
  return { text: out, withheld: KINDS.filter((k) => n(out, k) > n(text, k)) }
}

export function threadKind(title: string | null): 'practice' | 'from_claude' | 'chat' {
  if (title === PRACTICE_TITLE) return 'practice'
  if (title === FROM_CLAUDE_TITLE) return 'from_claude'
  return 'chat'
}

type Row = {
  id: string; threadId: string; role: 'USER' | 'ASSISTANT'; content: string; createdAt: Date
  personId: string | null; threadTitle: string | null; threadPersonId: string | null
}

const UNKNOWN_NOTE = 'Not tagged on this message (the sender was only stored from 14 Dec 2026, and never for the shared password). Not guessed from the words.'

function senderOf(r: Row, names: Map<string, string>) {
  if (r.role === 'ASSISTANT') return { sender: 'Studio Mouse', sender_person_id: null, sender_source: 'assistant' as const }
  if (r.personId) return { sender: names.get(r.personId) ?? 'unknown', sender_person_id: r.personId, sender_source: 'message_tag' as const }
  return { sender: 'unknown', sender_person_id: null, sender_source: 'not_tagged' as const, sender_note: UNKNOWN_NOTE }
}

function conversationOf(r: Row, names: Map<string, string>) {
  return r.threadPersonId
    ? { person_id: r.threadPersonId, name: names.get(r.threadPersonId) ?? null, note: 'Whose main chat this conversation is. Not proof of who typed any one message.' }
    : null
}

/** An excerpt around the first hit, marked as one; the whole text when it is short or asked for. */
function excerpt(text: string, terms: string[], full: boolean, max = 600) {
  if (full || text.length <= max) return { text, text_is_excerpt: false }
  const lc = text.toLowerCase()
  const at = terms.map((t) => lc.indexOf(t.toLowerCase())).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0
  const start = Math.max(0, Math.min(at - Math.floor(max / 3), text.length - max))
  const cut = text.slice(start, start + max)
  return { text: `${start > 0 ? '…' : ''}${cut}${start + max < text.length ? '…' : ''}`, text_is_excerpt: true, full_length: text.length }
}

function messageOut(r: Row, names: Map<string, string>, reader: Reader, terms: string[], full: boolean) {
  const clean = cleanText(r.content, reader)
  return {
    thread_id: r.threadId,
    message_id: r.id,
    timestamp: r.createdAt.toISOString(),
    la_time: laTime(r.createdAt),
    role: r.role === 'USER' ? 'user' : 'assistant',
    ...senderOf(r, names),
    conversation_of: conversationOf(r, names),
    thread_title: r.threadTitle,
    thread_kind: threadKind(r.threadTitle),
    ...excerpt(clean.text, terms, full),
    ...(clean.withheld.length ? { withheld: clean.withheld } : {}),
  }
}

// ── search ───────────────────────────────────────────────────────────

/** Words and "quoted phrases" from a query, lower case, at most 8. */
export function terms(q: string): string[] {
  const out: string[] = []
  const re = /"([^"]+)"|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(q))) {
    const t = (m[1] ?? m[2]).trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    if (t.length >= 2 && !out.includes(t.toLowerCase())) out.push(t.toLowerCase())
  }
  return out.slice(0, 8)
}

const likeOf = (t: string) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

export type SearchInput = {
  query: string; date_from?: string; date_to?: string; person?: string
  role?: 'user' | 'assistant'; match?: 'all' | 'most'; include_practice?: boolean; full_text?: boolean
  limit?: number; cursor?: string
}

/**
 * Messages whose text holds the query's words, best match first: more of the
 * words, then the whole query as written, then spread across conversations
 * (each conversation's best and earliest hit before any conversation's
 * second, so one busy chat cannot fill the page and the message that started
 * a story comes before the follow-ups), then newest. match "most" (the
 * default) wants every word of a one- or two-word query and at least half of
 * a longer one; "all" wants every one. Tested on the real 3,500 messages
 * (14 Dec 2026): without the spread, Jane's 7 Dec pull list sat on page 3.
 */
export async function searchChatHistory(tx: Tx, input: SearchInput, reader: Reader) {
  needsChats(reader)
  const asked = terms(input.query ?? '')
  if (!asked.length) throw new ReadError(400, 'bad_query', 'Give at least one word of two or more letters to search for.')
  const limit = clampLimit(input.limit)
  const range = dateRange(input.date_from, input.date_to)
  const person = input.person ? await resolvePerson(tx, input.person) : null
  // With a person filter, their own name is the filter, not a word to find:
  // Mouse opens many replies with "Jane," and those would crowd out the answer.
  const nameParts = new Set((person?.name ?? '').toLowerCase().split(/\s+/).filter(Boolean))
  const kept = asked.filter((w) => !nameParts.has(w))
  const words = kept.length ? kept : asked
  const match = input.match ?? 'most'
  // "most": every word of a one- or two-word query, at least half of a longer one.
  const need = match === 'all' || words.length <= 2 ? words.length : Math.ceil(words.length / 2)
  const key = JSON.stringify([words, input.date_from, input.date_to, person?.id, input.role, match, !!input.include_practice])
  const offset = decodeCursor('search', key, input.cursor)

  const params: unknown[] = []
  const p = (v: unknown) => { params.push(v); return `$${params.length}` }
  const score = words.map((w) => `(CASE WHEN m."content" ILIKE ${p(likeOf(w))} THEN 1 ELSE 0 END)`).join(' + ')
  const whole = words.length > 1 ? `(CASE WHEN m."content" ILIKE ${p(likeOf(input.query.trim().replace(/"/g, '')))} THEN 1 ELSE 0 END)` : '0'
  const where: string[] = []
  if (range.gte) where.push(`m."createdAt" >= ${p(range.gte)}`)
  if (range.lt) where.push(`m."createdAt" < ${p(range.lt)}`)
  if (input.role) where.push(`m."role" = ${p(input.role === 'user' ? 'USER' : 'ASSISTANT')}::"ChatRole"`)
  if (person) { const x = p(person.id); where.push(`(m."personId" = ${x} OR t."personId" = ${x})`) }
  if (!input.include_practice) where.push(`(t."title" IS NULL OR t."title" <> ${p(PRACTICE_TITLE)})`)
  const sql = `
    SELECT * FROM (
    SELECT s0.*, ROW_NUMBER() OVER (PARTITION BY s0."threadId" ORDER BY s0."hits" DESC, s0."phrase" DESC, s0."createdAt" ASC, s0."id" ASC) AS "rk" FROM (
      SELECT m."id", m."threadId", m."role"::text AS "role", m."content", m."createdAt", m."personId",
             t."title" AS "threadTitle", t."personId" AS "threadPersonId",
             (${score}) AS "hits", ${whole} AS "phrase"
      FROM "ChatMessage" m JOIN "ChatThread" t ON t."id" = m."threadId"
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ) s0
    WHERE s0."hits" >= ${p(need)}
    ) s1
    ORDER BY s1."hits" DESC, s1."phrase" DESC, s1."rk" ASC, s1."createdAt" DESC, s1."id" DESC
    LIMIT ${p(limit + 1)} OFFSET ${p(offset)}`
  const rows = await tx.$queryRawUnsafe<Array<Row & { hits: number; phrase: number; rk: bigint | number }>>(sql, ...params)
  const page = rows.slice(0, limit)
  const names = await namesFor(tx, page.flatMap((r) => [r.personId, r.threadPersonId]))
  // What Mouse answered: the next reply in the same conversation after each person's message.
  const users = page.filter((r) => r.role === 'USER')
  const replies = users.length
    ? await tx.$queryRawUnsafe<Array<{ forId: string; id: string; content: string; createdAt: Date }>>(`
        SELECT DISTINCT ON (u."id") u."id" AS "forId", a."id", a."content", a."createdAt"
        FROM "ChatMessage" u JOIN "ChatMessage" a ON a."threadId" = u."threadId" AND a."role" = 'ASSISTANT'
          AND (a."createdAt" > u."createdAt" OR (a."createdAt" = u."createdAt" AND a."id" > u."id"))
        WHERE u."id" = ANY($1::text[])
        ORDER BY u."id", a."createdAt" ASC, a."id" ASC`, users.map((u) => u.id))
    : []
  const replyFor = new Map(replies.map((r) => [r.forId, r]))
  const more = rows.length > limit
  return {
    query: input.query,
    words,
    ...(words.length < asked.length ? { not_searched: asked.filter((w) => !words.includes(w)), why_not_searched: 'the person filter already covers their name' } : {}),
    match,
    date_range: { from: input.date_from ?? null, to: input.date_to ?? null, time_zone: 'America/Los_Angeles' },
    person: person ? { id: person.id, name: person.name, matched_on: 'the message\'s sender tag, or the conversation\'s owner' } : null,
    count: page.length,
    results: page.map((r) => {
      const rep = replyFor.get(r.id)
      const clean = rep ? cleanText(rep.content, reader) : null
      return {
        ...messageOut(r, names, reader, words, !!input.full_text),
        matched_words: words.filter((w) => r.content.toLowerCase().includes(w)),
        ...(rep && clean ? {
          mouse_reply: {
            message_id: rep.id, timestamp: rep.createdAt.toISOString(), la_time: laTime(rep.createdAt),
            ...excerpt(clean.text, [], !!input.full_text, 400),
            ...(clean.withheld.length ? { withheld: clean.withheld } : {}),
          },
        } : {}),
      }
    }),
    has_more: more,
    next_cursor: more ? encodeCursor('search', key, offset + limit) : null,
    ...(page.length ? {} : { note: 'No message matched. Try fewer or different words, match "most", or a wider date range.' }),
    how_to_read: 'Each result is one message; a person\'s message carries mouse_reply, Mouse\'s next reply in that conversation. get_chat_thread with its thread_id and around_message_id shows the messages around it, and what Mouse did (its tool calls).',
  }
}

// ── one thread ───────────────────────────────────────────────────────

type ToolCall = { name?: unknown; input?: unknown; status?: unknown; error?: unknown }

/** What Mouse did on a turn: each tool, ok or not, with its input for a client allowed to see customer details. */
function actionsOf(raw: unknown, reader: Reader) {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const pii = reader.scopes.includes('pii')
  return (raw as ToolCall[]).map((c) => {
    const status = typeof c.status === 'string' ? c.status : c.error ? 'failed' : 'ok'
    const out: Record<string, unknown> = { tool: typeof c.name === 'string' ? c.name : 'unknown', status }
    if (c.error) out.error = cleanText(String(c.error).slice(0, 400), reader).text
    if (pii) {
      const s = JSON.stringify(c.input ?? null)
      out.input = cleanText(s.length > 800 ? `${s.slice(0, 800)}…` : s, reader).text
    } else out.input_withheld = 'Tool inputs can hold customer details; they need the pii scope.'
    return out
  })
}

export type ThreadInput = { thread_id: string; around_message_id?: string; limit?: number; cursor?: string; full_text?: boolean }

/**
 * A conversation's messages in the order they were sent, a page at a time.
 * around_message_id starts the first page a few messages before that one (a third of the page, at most 5), so what followed fits.
 */
export async function getChatThread(tx: Tx, input: ThreadInput, reader: Reader) {
  needsChats(reader)
  const limit = clampLimit(input.limit, 20, 100)
  const thread = await tx.chatThread.findUnique({ where: { id: input.thread_id }, select: { id: true, title: true, personId: true, createdAt: true } })
  if (!thread) throw new ReadError(404, 'not_found', `No conversation with id "${input.thread_id}".`)
  const total = await tx.chatMessage.count({ where: { threadId: thread.id } })
  const key = JSON.stringify([thread.id, input.around_message_id ?? null, limit])
  let offset = decodeCursor('thread', key, input.cursor)
  if (!input.cursor && input.around_message_id) {
    const hit = await tx.chatMessage.findFirst({ where: { id: input.around_message_id, threadId: thread.id }, select: { createdAt: true, id: true } })
    if (!hit) throw new ReadError(404, 'not_found', `Message "${input.around_message_id}" is not in this conversation.`)
    const before = await tx.chatMessage.count({ where: { threadId: thread.id, OR: [{ createdAt: { lt: hit.createdAt } }, { createdAt: hit.createdAt, id: { lt: hit.id } }] } })
    // A few messages of lead-in, the rest after: what came of it matters more.
    offset = Math.max(0, before - Math.min(5, Math.floor(limit / 3)))
  }
  const msgs = await tx.chatMessage.findMany({
    where: { threadId: thread.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: offset, take: limit,
    select: { id: true, role: true, content: true, createdAt: true, personId: true, toolCallsJson: true },
  })
  const atts = msgs.length
    ? await tx.$queryRawUnsafe<Array<{ id: string; chatMessageId: string; filename: string; mediaType: string; sizeBytes: number; kept: boolean; createdAt: Date }>>(
        'SELECT "id", "chatMessageId", "filename", "mediaType", "sizeBytes", ("data" IS NOT NULL) AS "kept", "createdAt" FROM "ChatAttachment" WHERE "chatMessageId" = ANY($1::text[]) ORDER BY "createdAt", "id"',
        msgs.map((m) => m.id),
      )
    : []
  const names = await namesFor(tx, [thread.personId, ...msgs.map((m) => m.personId)])
  const more = offset + msgs.length < total
  return {
    thread_id: thread.id,
    title: thread.title,
    kind: threadKind(thread.title),
    started: thread.createdAt.toISOString(),
    conversation_of: thread.personId ? { person_id: thread.personId, name: names.get(thread.personId) ?? null, note: 'Whose main chat this is. Not proof of who typed any one message.' } : null,
    total_messages: total,
    from_position: offset + 1,
    messages: msgs.map((m) => {
      const row: Row = { ...m, role: m.role as Row['role'], threadId: thread.id, threadTitle: thread.title, threadPersonId: thread.personId }
      const { thread_id: _t, thread_title: _tt, thread_kind: _k, conversation_of: _c, ...rest } = messageOut(row, names, reader, [], input.full_text ?? true)
      const files = atts.filter((a) => a.chatMessageId === m.id).map((a) => ({
        attachment_id: a.id, filename: cleanText(a.filename, reader).text, type: a.mediaType, size_bytes: a.sizeBytes,
        file_kept: a.kept, extracted_text: null,
        note: 'File contents are not served. No text extracted from files is stored; Mouse read the file at the time, and its reply says what it took from it.',
      }))
      const actions = m.role === 'ASSISTANT' ? actionsOf(m.toolCallsJson, reader) : undefined
      return { ...rest, ...(files.length ? { attachments: files } : {}), ...(actions ? { actions } : {}) }
    }),
    has_more: more,
    next_cursor: more ? encodeCursor('thread', key, offset + msgs.length) : null,
    ...(offset > 0 ? { earlier: `${offset} earlier ${offset === 1 ? 'message' : 'messages'} not shown; call again without around_message_id to start from the beginning.` } : {}),
  }
}

// ── recent conversations ─────────────────────────────────────────────

export type ListInput = { date_from?: string; date_to?: string; person?: string; include_practice?: boolean; limit?: number; cursor?: string }

/** Conversations with messages in the range, the most recently active first. */
export async function listRecentChatThreads(tx: Tx, input: ListInput, reader: Reader) {
  needsChats(reader)
  const limit = clampLimit(input.limit)
  const range = dateRange(input.date_from, input.date_to)
  const person = input.person ? await resolvePerson(tx, input.person) : null
  const key = JSON.stringify([input.date_from, input.date_to, person?.id, !!input.include_practice])
  const offset = decodeCursor('threads', key, input.cursor)
  const params: unknown[] = []
  const p = (v: unknown) => { params.push(v); return `$${params.length}` }
  const where: string[] = []
  if (range.gte) where.push(`m."createdAt" >= ${p(range.gte)}`)
  if (range.lt) where.push(`m."createdAt" < ${p(range.lt)}`)
  if (person) { const x = p(person.id); where.push(`(m."personId" = ${x} OR t."personId" = ${x})`) }
  if (!input.include_practice) where.push(`(t."title" IS NULL OR t."title" <> ${p(PRACTICE_TITLE)})`)
  const rows = await tx.$queryRawUnsafe<Array<{ id: string; title: string | null; personId: string | null; first: Date; last: Date; n: number; users: number }>>(`
    SELECT t."id", t."title", t."personId", MIN(m."createdAt") AS "first", MAX(m."createdAt") AS "last",
           COUNT(*)::int AS "n", COUNT(*) FILTER (WHERE m."role" = 'USER')::int AS "users"
    FROM "ChatThread" t JOIN "ChatMessage" m ON m."threadId" = t."id"
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    GROUP BY t."id", t."title", t."personId"
    ORDER BY MAX(m."createdAt") DESC, t."id" DESC
    LIMIT ${p(limit + 1)} OFFSET ${p(offset)}`, ...params)
  const page = rows.slice(0, limit)
  // The first thing said in range, so a client can tell conversations apart.
  const openers = page.length
    ? await tx.chatMessage.findMany({
        where: { threadId: { in: page.map((r) => r.id) }, role: 'USER', ...(range.gte || range.lt ? { createdAt: range } : {}) },
        orderBy: [{ createdAt: 'asc' }], select: { threadId: true, content: true },
      })
    : []
  const names = await namesFor(tx, page.map((r) => r.personId))
  const more = rows.length > limit
  return {
    date_range: { from: input.date_from ?? null, to: input.date_to ?? null, time_zone: 'America/Los_Angeles' },
    person: person ? { id: person.id, name: person.name } : null,
    count: page.length,
    threads: page.map((r) => {
      const opener = openers.find((o) => o.threadId === r.id)?.content ?? null
      return {
        thread_id: r.id, title: r.title, kind: threadKind(r.title),
        conversation_of: r.personId ? { person_id: r.personId, name: names.get(r.personId) ?? null } : null,
        first_message_at: r.first.toISOString(), last_message_at: r.last.toISOString(), last_la_date: laDate(r.last),
        messages_in_range: r.n, from_people_in_range: r.users,
        first_said: opener ? excerpt(cleanText(opener, reader).text, [], false, 200).text : null,
      }
    }),
    has_more: more,
    next_cursor: more ? encodeCursor('threads', key, offset + limit) : null,
    ...(page.length ? {} : { note: 'No conversations in that range.' }),
  }
}

/** What goes in the audit log for a chat-history read: never the answer, never a secret. */
export function auditDetail(tool: string, args: Record<string, unknown>, resultCount: number | null) {
  const q = typeof args.query === 'string' ? scrubText(args.query).slice(0, 300) : undefined
  return {
    tool,
    ...(q !== undefined ? { query: q } : {}),
    ...(args.date_from || args.date_to ? { date_from: args.date_from ?? null, date_to: args.date_to ?? null } : {}),
    ...(args.person ? { person: String(args.person).slice(0, 80) } : {}),
    ...(args.thread_id ? { thread_id: String(args.thread_id) } : {}),
    ...(args.entity ? { entity: String(args.entity) } : {}),
    result_count: resultCount,
  }
}
