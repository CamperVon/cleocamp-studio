import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * When an email from the team may change things directly. Brandon, 2 Oct
 * 2026: "If cleo or brandon or jane emails info / an answer / changing a
 * number it's a waste of time for it to become an email todo, the info needs
 * to change. especially if mouse asked the damn question!" And then: "the
 * reply all scares me. mouse cc's us all right now."
 *
 * Email stays data, never instructions (CLAUDE.md §4), for everyone else. For
 * the three of them, two conditions, both checked in code:
 *  - it really came from them. The From line can be typed by anyone, so the
 *    receiving server's DMARC result must be "pass": the sending domain's own
 *    mail server signed it. A forged "brandon@cleocamp.com" fails that. A
 *    domain with no DMARC record passes on its own DKIM signature instead
 *    (signedForFromDomain, 17 Nov 2026);
 *  - it is addressed TO Mouse. A reply (or reply-all) to Mouse's own email
 *    has mouse@ in To. A thread with a vendor that merely copies Mouse does
 *    not, so talk among people is never taken as an instruction; it stays a
 *    proposal for a tap, as before. The To line is read from the message's
 *    own headers (toLineFromHeaders), never Resend's `to` field.
 *  - copied only, it gets no reply at all unless their own words speak to
 *    Mouse by name (speaksToMouse; Brandon, 14 Oct 2026).
 * Even then nothing goes out and no money moves from an email: those tools
 * are left out, and Mouse replies only to the sender's address on file, with
 * what it changed.
 */

/**
 * Tools a verified team email may NOT use: anything that sends, invoices, moves
 * money or changes who gets mail. A gift (gift_items) is allowed since Brandon,
 * 8 Oct 2026, after Cleo emailed a replacement Bean Bag and Mouse could not
 * make it: a gift only makes a $0 order that waits in Shopify for a person to
 * make the shipping label, so nothing leaves without someone's hand on it.
 * set_order_email is allowed too (Brandon, 12 Oct 2026: "as long as its from
 * us"): it puts an email on a Shopify order, and on its customer only when
 * that has none, never replacing one (lib/shopify-email.ts).
 * send_email is allowed to the team only (Brandon, 15 Oct 2026: "mouse should
 * be able to originate email", after Mouse could not tell Cleo something from
 * his email). Outside the company it still needs the app: text quoted in a
 * thread (a vendor's reply) could otherwise put "email this to X" in front of
 * a Mouse that can send. See teamOnlyRecipients.
 */
// invoice_wholesale and invoice_live_sale may DRAFT from a verified team email
// (Brandon, 16 Oct 2026: "Allow from my email"); each refuses to send from one
// (inEmailRun), so the send is still a person's tap in the app.
export const NOT_FROM_EMAIL = new Set([
  'send_purchase_order', 'send_context_snapshot', 'send_wholesale_draft', 'send_line_sheet',
  'email_invoice_copy', 'refund_friends_family', 'refund_shipping', 'email_order_receipt',
  'cancel_live_sale', 'withdraw_invoice', 'update_person_email', 'update_notification_settings',
  // Takes the newest chat attachment: from an email it would keep the wrong file.
  'keep_file', 'set_colour_photo',
  // Sends our information outside the company.
  'hand_to_muse', 'send_back_to_muse',
])

/** Marks a run started by a team member's email, so send_email can hold it to the team. */
const emailRun = new AsyncLocalStorage<boolean>()
export function asEmailRun<T>(fn: () => Promise<T>): Promise<T> {
  return emailRun.run(true, fn)
}
export function inEmailRun(): boolean {
  return emailRun.getStore() === true
}

/**
 * The addresses that are not the team's, from a run started by email. The
 * team is anyone at cleocamp.com plus the addresses on file for people who
 * are not external. Empty means every recipient is ours. Pure.
 */
export function outsideTeam(addresses: string[], teamEmails: string[]): string[] {
  const team = new Set(teamEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
  return addresses.filter((a) => {
    const x = a.trim().toLowerCase()
    return !/@(send\.)?cleocamp\.com$/.test(x) && !team.has(x)
  })
}

/** Is Mouse's mailbox in the To line (not just copied)? Pure. */
export function addressedToMouse(toAddress: string): boolean {
  return toAddress.toLowerCase().split(',').some((a) => /(^|<|\s)mouse@send\.cleocamp\.com/.test(a.trim()))
}

/** The receiving server's DMARC verdict from a raw message's own top Authentication-Results header. Pure. */
export function dmarcFromHeaders(rawMessage: string): 'pass' | 'fail' | 'unknown' {
  const head = rawMessage.split(/\r?\n\r?\n/)[0] ?? ''
  // Unfold continuation lines, then take the first (topmost) Authentication-Results:
  // the one the receiving server added. Lower ones could have been written by the sender.
  const unfolded = head.replace(/\r?\n[ \t]+/g, ' ')
  const line = unfolded.split(/\r?\n/).find((l) => /^authentication-results:/i.test(l))
  if (!line) return 'unknown'
  const m = /\bdmarc=(\w+)/i.exec(line)
  return !m ? 'unknown' : m[1].toLowerCase() === 'pass' ? 'pass' : 'fail'
}

/** The top Authentication-Results header, unfolded: the one the receiving server added. Pure. */
function topAuthResults(rawMessage: string): string | null {
  const unfolded = (rawMessage.split(/\r?\n\r?\n/)[0] ?? '').replace(/\r?\n[ \t]+/g, ' ')
  return unfolded.split(/\r?\n/).find((l) => /^authentication-results:/i.test(l)) ?? null
}

/** The domain of the From line in a raw message's own headers, lower case. Pure. */
export function fromDomainFromHeaders(rawMessage: string): string | null {
  const head = (rawMessage.split(/\r?\n\r?\n/)[0] ?? '').replace(/\r?\n[ \t]+/g, ' ')
  const line = head.split(/\r?\n/).find((l) => /^from:/i.test(l))
  const m = line ? /@([a-z0-9.-]+)/i.exec(line.replace(/^[^<]*</, '')) : null
  return m ? m[1].toLowerCase().replace(/\.$/, '') : null
}

/**
 * Is the message signed for the From line's own domain, when that domain
 * publishes no DMARC record? Pure.
 *
 * 17 Nov 2026: Brandon wrote from bc@thecampbrand.com (on file as his) and
 * nothing he asked was done, because thecampbrand.com has no DMARC record,
 * so the receiving server can only say dmarc=none. "She needs to be able to
 * change things over email as well." The mail was still signed: Google signs
 * for a Workspace domain without its own DKIM key as
 * d=<domain-with-dashes>.<n>.gappssmtp.com, a key only that Workspace can
 * use. A passing signature for the From domain itself (or a subdomain of it),
 * or that Google key for it, proves what DMARC would: a typed From line is
 * not enough. An explicit dmarc=fail is never overridden.
 */
export function signedForFromDomain(rawMessage: string): boolean {
  const ar = topAuthResults(rawMessage)
  const from = fromDomainFromHeaders(rawMessage)
  if (!ar || !from) return false
  const dmarc = /\bdmarc=(\w+)/i.exec(ar)?.[1]?.toLowerCase()
  if (dmarc && dmarc !== 'none') return dmarc === 'pass'
  const googleKey = `${from.replace(/\./g, '-')}.`
  for (const m of ar.matchAll(/\bdkim=pass\b([^;]*)/gi)) {
    const d = /header\.(?:d|i)=@?([a-z0-9.-]+)/i.exec(m[1])?.[1]?.toLowerCase()
    if (!d) continue
    if (d === from || d.endsWith(`.${from}`)) return true
    if (d.startsWith(googleKey) && /^\d+\.gappssmtp\.com$/.test(d.slice(googleKey.length))) return true
  }
  return false
}

/**
 * The To line from a raw message's own headers, unfolded. Pure.
 *
 * Not Resend's `to` field: that is the address the mail was delivered to,
 * which for anything reaching Mouse is always mouse@, copied or not. Found
 * 14 Oct 2026: Brandon's reply to a vendor (To: the vendor, Cc: mouse@)
 * arrived with `to: mouse@`, so every copied email from the team had been
 * read as written to Mouse, and acted on.
 */
export function toLineFromHeaders(rawMessage: string): string | null {
  return headerLine(rawMessage, 'to')
}

/** The Cc line from a raw message's own headers, unfolded. Pure. */
export function ccLineFromHeaders(rawMessage: string): string | null {
  return headerLine(rawMessage, 'cc')
}

function headerLine(rawMessage: string, name: string): string | null {
  const head = (rawMessage.split(/\r?\n\r?\n/)[0] ?? '').replace(/\r?\n[ \t]+/g, ' ')
  const re = new RegExp(`^${name}:`, 'i')
  const line = head.split(/\r?\n/).find((l) => re.test(l))
  return line ? line.replace(re, '').trim() : null
}

/** The bare, lower-case addresses in a header line or Resend's `to`. Pure. */
export function addressesIn(line: string | null | undefined): string[] {
  return (line ?? '').toLowerCase().match(/[\w.+'-]+@[\w.-]+\.[a-z]{2,}/g) ?? []
}

/**
 * Was Mouse only copied? True when the mailbox the email was delivered to is
 * on the Cc line and not on the To line: it was written to someone else
 * (Brandon, 10 Dec 2026: "If mouse is cc'd on an email she should not
 * interpret that message as something directed to her"). Mail that names our
 * mailbox on neither line (forwarded on by Google, or Bcc) is not called
 * copied, since nothing shows who it was written to. Pure.
 */
export function onlyCopied(deliveredTo: string, toLine: string | null, ccLine: string | null): boolean {
  const ours = addressesIn(deliveredTo).filter((a) => /@send\.cleocamp\.com$/.test(a))
  if (!ours.length || toLine == null) return false
  const to = new Set(addressesIn(toLine))
  const cc = new Set(addressesIn(ccLine))
  return !ours.some((a) => to.has(a)) && ours.some((a) => cc.has(a))
}

/** The sender's own text, above anything quoted or forwarded. Pure. */
export function ownEmailWords(body: string): string {
  const cut = body.search(/\n[ \t]*On [^\n]{3,200}?(?:\n[^\n]{0,200}?)?\bwrote:|\n[ \t]*-{2,}\s*(Original|Forwarded) Message|\n>|\n[ \t]*From:\s/i)
  return cut >= 0 ? body.slice(0, cut) : body
}

/**
 * Does the sender's own text, above anything quoted, speak to Mouse by name?
 * The only way a copied email gets an answer (Brandon, 14 Oct 2026: "If Mouse
 * is cc'd on an email it should not respond unless directly asked a
 * question"). A question to a vendor in the same thread is not Mouse's to
 * answer. Mouse's own address, and quoted text, do not count. Pure.
 */
export function speaksToMouse(body: string): boolean {
  const own = ownEmailWords(body).replace(/[\w.+-]*mouse@[\w.-]+/gi, '')
  return /\b(studio )?mouse\b/i.test(own)
}

/**
 * What the receiving end knows about an inbound email: whether it passed
 * DMARC, and the real To line. One fetch of Resend's record and, when
 * needed, its raw message. Anything unknown counts against: not verified,
 * not addressed to Mouse.
 */
export type InboundFacts = { verified: boolean; toMouse: boolean; toLine: string | null; ccLine: string | null }
export async function inboundFacts(emailId: string | undefined): Promise<InboundFacts> {
  const key = process.env.RESEND_API_KEY
  const none = { verified: false, toMouse: false, toLine: null, ccLine: null }
  if (!emailId || !key) return none
  try {
    const r = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${key}` } })
    if (!r.ok) return none
    const full = (await r.json()) as { authentication?: { dmarc?: string } | null; raw?: { download_url?: string } | null }
    const raw = full.raw?.download_url ? await fetch(full.raw.download_url) : null
    const text = raw?.ok ? await raw.text() : ''
    const dmarc = full.authentication?.dmarc ? (full.authentication.dmarc.toLowerCase() === 'pass' ? 'pass' : 'fail') : dmarcFromHeaders(text)
    const to = text ? toLineFromHeaders(text) : null
    // No DMARC record at the sender's domain: its own signature is the proof.
    const verified = dmarc === 'pass' || (!!text && signedForFromDomain(text))
    return { verified, toMouse: !!to && addressedToMouse(to), toLine: to, ccLine: text ? ccLineFromHeaders(text) : null }
  } catch {
    return none
  }
}

/**
 * The line that opens each email in the nightly read. A copied email says so
 * first, with who it was really written to, because the mailbox it reached is
 * always Mouse's own. Pure.
 */
export function mailHeading(m: { from: string; deliveredTo: string; copied: boolean; toLine: string | null; at: Date }): string {
  const when = m.at.toISOString().slice(0, 16)
  return m.copied
    ? `--- COPIED, FYI only: from ${m.from}, written to ${m.toLine}, you were only cc'd, ${when}\n`
    : `--- from ${m.from} to ${m.deliveredTo}, ${when}\n`
}
