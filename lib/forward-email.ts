import { attachmentsOf, bodyOf, isCustomerMail, type InboundRow } from '@/lib/email-lookup'

/**
 * Forwarding an email Mouse received, with its attachments (Brandon, 30 Nov
 * 2026: "Lets try and change the attachment issue"). Mouse had told him "I
 * can't forward an email or its PDF yet": send_email could only attach a
 * file kept in Files, so a vendor's invoice PDF that arrived by email could
 * be read but never passed on.
 *
 * send_email takes `forward: <email id>`. The original's text goes under a
 * standard "Forwarded message" header and every attachment is fetched from
 * Resend and attached again, whatever its type. Nothing here sends: the
 * caller keeps send_email's draft-first rule, its known-address check and
 * its team-only rule inside an email run. Customer mail to support@ is never
 * forwarded by Mouse, for the same reason it is never opened (CLAUDE.md §4).
 */

/** Resend refuses a message over 40MB once encoded; base64 adds a third. */
export const FORWARD_MAX_BYTES = 28 * 1024 * 1024
export const FORWARD_MAX_FILES = 20

type AttachmentMeta = { id?: string; filename?: string | null; content_type?: string; download_url?: string }

export type ForwardSource = {
  row: InboundRow
  /** Resend's id for the received email, needed to fetch its attachments. */
  emailId: string | null
  attachmentNames: string[]
}

const laWhen = (d: Date) => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(d)

/** Pure: whether this email can be forwarded at all, and if so what it carries. */
export function forwardSource(row: InboundRow | null, id: string): ForwardSource | { problem: string } {
  if (!row) return { problem: `No email has the id ${id}. Search with query_status "email" and use the id exactly as listed.` }
  if (isCustomerMail(row.toAddress)) {
    return { problem: 'That is customer mail to support@. It is answered and forwarded from the Support page, never by Mouse.' }
  }
  const raw = row.raw as { purged?: boolean; data?: { email_id?: string } } | null
  if (raw?.purged) {
    return { problem: 'That email is over two months old and its text and attachments have been cleared to save space. Ask the person to forward it from their own inbox.' }
  }
  return {
    row,
    emailId: raw?.data?.email_id ?? null,
    attachmentNames: attachmentsOf(row.raw).filter((a) => a.contentType !== 'application/smil').map((a) => a.filename),
  }
}

/** Pure: "Fwd: <subject>", without stacking a second Fwd. */
export function forwardSubject(subject: string | null): string {
  const s = (subject ?? '').trim() || '(no subject)'
  return /^(fwd?|fw):/i.test(s) ? s : `Fwd: ${s}`
}

/** Pure: the person's note, then the original under the usual header. */
export function forwardBody(note: string, row: InboundRow): string {
  const b = bodyOf(row)
  const names = attachmentsOf(row.raw).filter((a) => a.contentType !== 'application/smil').map((a) => a.filename)
  return [
    note.trim(),
    '',
    '---------- Forwarded message ---------',
    `From: ${row.fromAddress}`,
    `Date: ${laWhen(row.receivedAt)}`,
    `Subject: ${row.subject ?? '(no subject)'}`,
    `To: ${row.toAddress}`,
    ...(names.length ? [`Attachments: ${names.join(', ')}`] : []),
    '',
    b.body.trim() || '(The original had no text, only its attachments.)',
  ].join('\n')
}

/**
 * Every attachment of a received email, fetched from Resend. All or nothing:
 * a forward missing one of its files is not the email the person asked to
 * pass on, so any file that cannot be fetched, or a total over the limit,
 * comes back as a problem and the caller sends nothing.
 */
export async function forwardAttachments(
  src: ForwardSource,
  fetcher: typeof fetch = fetch,
  key = process.env.RESEND_API_KEY,
): Promise<{ files: Array<{ filename: string; content: Buffer }> } | { problem: string }> {
  if (!src.attachmentNames.length) return { files: [] }
  if (src.attachmentNames.length > FORWARD_MAX_FILES) {
    return { problem: `That email has ${src.attachmentNames.length} attachments, more than the ${FORWARD_MAX_FILES} one forward can carry.` }
  }
  if (!src.emailId || !key) return { problem: 'Its attachments cannot be fetched (the email has no Resend id on file).' }
  try {
    const r = await fetcher(`https://api.resend.com/emails/receiving/${src.emailId}/attachments`, { headers: { Authorization: `Bearer ${key}` } })
    if (!r.ok) return { problem: `Resend would not list its attachments (HTTP ${r.status}).` }
    const list = ((await r.json()) as { data?: AttachmentMeta[] }).data ?? []
    // SMIL is a carrier's layout file for a picture text, not something a person attached.
    const wanted = list.filter((a) => a.content_type !== 'application/smil')
    const files: Array<{ filename: string; content: Buffer }> = []
    let total = 0
    for (const a of wanted) {
      const name = a.filename?.trim() || 'attachment'
      if (!a.download_url) return { problem: `${name} has no download link from Resend.` }
      const f = await fetcher(a.download_url)
      if (!f.ok) return { problem: `${name} could not be fetched (HTTP ${f.status}).` }
      const content = Buffer.from(await f.arrayBuffer())
      total += content.length
      if (total > FORWARD_MAX_BYTES) return { problem: `Its attachments come to more than ${Math.round(FORWARD_MAX_BYTES / 1024 / 1024)}MB, too large to forward in one email.` }
      files.push({ filename: name, content })
    }
    if (files.length < src.attachmentNames.length) {
      return { problem: 'Resend returned fewer attachments than the email arrived with.' }
    }
    return { files }
  } catch (e) {
    return { problem: `Its attachments could not be fetched (${e instanceof Error ? e.message : 'network error'}).` }
  }
}
