import { asPerson } from '@/lib/mouse/actor'
import { completedWrites } from '@/lib/mouse/outcomes'
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { chatTurn } from '@/lib/mouse/agent'
import { isSheet, sheetText } from '@/lib/sheet-text'
import { currentPersonId } from '@/lib/session'
import { PRACTICE_TITLE } from '@/lib/mouse/practice'
import { scheduleShadowSmoke } from '@/lib/mouse/shadow-smoke'
import { scheduleShadowBakeoff } from '@/lib/mouse/shadow-bakeoff'

export const maxDuration = 300

type InAttachment = { filename: string; mediaType: string; base64: string }

// Claude reads images natively and PDFs as documents; spreadsheets (Excel,
// CSV) are read out as text first (lib/sheet-text.ts, 15 Nov 2026). Vercel's
// own function payload limit (4.5MB, fixed on Hobby) would reject anything
// much bigger than this before it even reached us, but that lands as an
// opaque 413. Checking here first means a message the person can act on.
const ALLOWED_TYPES = /^(application\/pdf|image\/(jpeg|png|webp)|text\/csv|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)$/
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024
const MAX_ATTACHMENTS = 3
const PAGES = new Set(['Products', 'Components', 'ToDo', 'Stylists', 'Wholesale', 'Claude Connector'])

// Lets the client pick a conversation back up after navigating away or
// refreshing — every turn is already persisted, the UI just never reloaded
// it. Returns messages in the same shape the client renders, oldest first.
export async function GET(req: NextRequest) {
  // Your latest conversation, from whichever device you last used (12 Oct 2026).
  // Only with a personal sign-in: the shared password stays per-device.
  if (req.nextUrl.searchParams.get('latest') === '1') {
    const personId = await currentPersonId()
    if (!personId) return NextResponse.json({ threadId: null, lastAt: null })
    const last = await db.chatMessage.findFirst({
      where: { thread: { personId } }, orderBy: { createdAt: 'desc' }, select: { threadId: true, createdAt: true },
    })
    return NextResponse.json({ threadId: last?.threadId ?? null, lastAt: last?.createdAt.toISOString() ?? null })
  }
  const threadId = req.nextUrl.searchParams.get('threadId')
  if (!threadId) return NextResponse.json({ error: 'threadId required' }, { status: 400 })

  const thread = await db.chatThread.findUnique({
    where: { id: threadId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
        include: { attachments: { select: { filename: true } } },
      },
    },
  })
  if (!thread) return NextResponse.json({ error: 'no such thread' }, { status: 404 })

  return NextResponse.json({
    threadId: thread.id,
    practice: thread.title === PRACTICE_TITLE,
    messages: thread.messages.map((m) => ({
      // The persisted id travels to the client so a reply can be reported as
      // a gap later — a gap report points at the message rather than copying
      // it, so whoever picks it up reads the live thread, including whatever
      // was said after.
      id: m.id,
      role: m.role === 'USER' ? 'user' : 'assistant',
      text: m.content,
      model: m.model ?? undefined,
      attachments: m.attachments.length ? m.attachments : undefined,
      writes: completedWrites(m.toolCallsJson),
      at: m.createdAt.toISOString(),
    })),
  })
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now()
  const body = (await req.json()) as {
    threadId?: string
    message: string
    attachments?: InAttachment[]
    /** Start the conversation as practice. Only read when it is new; after that the thread decides. */
    practice?: boolean
    /** Sent from the "Tell Mouse" box on one of these pages (app/ui/page-chat.tsx). */
    page?: string
  }
  const message = body.message ?? ''
  const attachments = body.attachments ?? []

  if (!message.trim() && attachments.length === 0) {
    return NextResponse.json({ error: 'empty message' }, { status: 400 })
  }
  if (attachments.length > MAX_ATTACHMENTS) {
    return NextResponse.json({ error: `send at most ${MAX_ATTACHMENTS} files at a time` }, { status: 400 })
  }
  for (const a of attachments) {
    if (!ALLOWED_TYPES.test(a.mediaType)) {
      return NextResponse.json(
        { error: `can't read ${a.filename || 'that file'} — send a PDF, JPG, PNG, WEBP, Excel (.xlsx) or CSV` },
        { status: 400 },
      )
    }
    if (Buffer.byteLength(a.base64, 'base64') > MAX_ATTACHMENT_BYTES) {
      return NextResponse.json(
        { error: `${a.filename || 'that file'} is too big — keep attachments under 4MB` },
        { status: 400 },
      )
    }
  }

  // The client names a new conversation itself (a random UUID) and remembers
  // it BEFORE sending. iPhone Safari drops a request in flight the moment you
  // switch tab or leave the app; the turn still finishes and saves here, but
  // a first message used to learn its thread id only from the response it
  // never got — so there was nothing to go back and fetch the reply from.
  const clientNamed = typeof body.threadId === 'string' && /^[0-9a-f-]{36}$/i.test(body.threadId)
  const title = body.practice === true ? PRACTICE_TITLE : undefined
  const thread = body.threadId
    ? (await db.chatThread.findUnique({ where: { id: body.threadId } })) ??
      (clientNamed ? await db.chatThread.create({ data: { id: body.threadId, title } }) : null)
    : await db.chatThread.create({ data: { title } })
  if (!thread) return NextResponse.json({ error: 'no such thread' }, { status: 404 })
  const practice = thread.title === PRACTICE_TITLE
  // The main chat's conversation is the sender's, to open on any of their
  // devices. A page box keeps its own thread and is not tagged.
  const owner = body.page ? null : await currentPersonId()
  if (owner && !thread.personId) await db.chatThread.update({ where: { id: thread.id }, data: { personId: owner } })

  // A photo of an invoice with no caption still needs an instruction — tell
  // Studio Mouse to look at it rather than sending it an empty message.
  const instruction = message.trim() || "Here's a document — take a look."

  // Who typed it, from their own sign-in (null for the shared password), so a
  // later read of the history can name the sender without guessing.
  const typedBy = await currentPersonId()
  await db.chatMessage.create({
    data: {
      threadId: thread.id,
      role: 'USER',
      content: instruction,
      personId: typedBy,
      attachments: attachments.length
        ? {
            create: attachments.map((a) => ({
              filename: a.filename || 'attachment',
              mediaType: a.mediaType,
              data: a.base64,
              sizeBytes: Buffer.byteLength(a.base64, 'base64'),
            })),
          }
        : undefined,
    },
  })

  // Tell Mouse who is typing, when the session says so.
  //
  // Somebody who signed in with the shared password is genuinely anonymous and
  // stays that way — null here is an ordinary answer, not a failure, and
  // nothing refuses to run for want of a name. Somebody who opened their own
  // link is Cleo or Jane or Brandon, and Mouse can say so in what it writes
  // instead of every note being authored by the building.
  //
  // The name rides on the instruction rather than being stored on the message,
  // so the chat still shows people their own words back rather than a row of
  // "[Cleo]" prefixes on everything they say.
  const personId = await currentPersonId()
  const person = personId
    ? await db.person.findUnique({ where: { id: personId }, select: { name: true, role: true } })
    : null
  // Which page's box it came from, for Mouse only: the chat shows people their
  // own words back. A note typed on Products is usually about a product.
  const page = PAGES.has(body.page ?? '') ? body.page : null
  const said = page ? `(Typed in the box on the ${page} page.) ${instruction}` : instruction
  const authored = person
    ? `[${person.name}${person.role ? `, ${person.role}` : ''}] ${said}`
    : said

  // A spreadsheet goes to Mouse as its rows; one that will not open says so.
  const forMouse = await Promise.all(attachments.map(async (a) => ({
    mediaType: a.mediaType, base64: a.base64, filename: a.filename,
    ...(isSheet(a.mediaType) ? { text: await sheetText(a.mediaType, a.base64).catch(() => `(${a.filename || 'This spreadsheet'} could not be opened. Ask for it saved again as .xlsx or .csv.)`) } : {}),
  })))

  const r = await asPerson(personId, () => chatTurn(
    thread.id,
    authored,
    forMouse,
    practice ? 'chat-practice' : 'chat',
    practice,
  ))

  const saved = await db.chatMessage.create({
    data: {
      threadId: thread.id, role: 'ASSISTANT',
      content: r.text || '(no reply)',
      toolCallsJson: r.toolCalls.length ? (r.toolCalls as never) : undefined,
      model: r.model,
      agentUsageJson: r.usage as never,
    },
  })

  // Once ever, in production: the transient-layout smoke check as a shadow
  // job, after this response has gone (lib/mouse/shadow-smoke.ts). It changes
  // nothing about this reply.
  if (r.usage.stopReason === 'complete') {
    scheduleShadowSmoke(startedAt)
    // The one-time shadow bake-off (lib/mouse/shadow-bakeoff.ts): one scenario
    // per completed chat, after the reply has gone, until the set is done.
    scheduleShadowBakeoff(startedAt)
  }

  return NextResponse.json({
    threadId: thread.id,
    practice,
    messageId: saved.id,
    reply: r.text,
    writes: r.writes,
    model: r.model,
  })
}
