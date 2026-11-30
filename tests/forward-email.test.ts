import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { InboundRow } from '../lib/email-lookup'
import { FORWARD_MAX_BYTES, forwardAttachments, forwardBody, forwardSource, forwardSubject, type ForwardSource } from '../lib/forward-email'
import { TOOLS } from '../lib/mouse/tools'

// Mouse could not forward an email or its PDF (30 Nov 2026). Synthetic mail; no real addresses.

const row = (o: Partial<InboundRow> = {}): InboundRow => ({
  id: 'cm0001abcdefghijklmnopqrstu',
  fromAddress: 'Vendor <billing@example-vendor.com>',
  toAddress: 'mouse@send.example.com',
  subject: 'Invoice 118',
  text: 'Please find our invoice attached.',
  html: null,
  raw: { data: { email_id: 're_123', attachments: [{ filename: 'Invoice-118.pdf', content_type: 'application/pdf' }] } },
  receivedAt: new Date(Date.UTC(2026, 10, 28, 18, 0)),
  ...o,
})

const src = (o: Partial<InboundRow> = {}) => {
  const s = forwardSource(row(o), 'x')
  assert.ok(!('problem' in s))
  return s as ForwardSource
}

test('a received email can be forwarded and names its attachments', () => {
  const s = src()
  assert.equal(s.emailId, 're_123')
  assert.deepEqual(s.attachmentNames, ['Invoice-118.pdf'])
})

test('an unknown id, customer mail and cleared mail are refused', () => {
  assert.match((forwardSource(null, 'nope') as { problem: string }).problem, /No email has the id nope/)
  assert.match((forwardSource(row({ toAddress: 'support@send.example.com' }), 'x') as { problem: string }).problem, /customer mail/)
  assert.match((forwardSource(row({ raw: { purged: true } }), 'x') as { problem: string }).problem, /cleared/)
})

test('subject gets one Fwd, never two', () => {
  assert.equal(forwardSubject('Invoice 118'), 'Fwd: Invoice 118')
  assert.equal(forwardSubject('Fwd: Invoice 118'), 'Fwd: Invoice 118')
  assert.equal(forwardSubject('FW: x'), 'FW: x')
  assert.equal(forwardSubject(null), 'Fwd: (no subject)')
})

test('the body is the note, then the original under a forwarded header', () => {
  const b = forwardBody('Jane, for the books.', row())
  assert.ok(b.startsWith('Jane, for the books.\n\n---------- Forwarded message ---------'))
  assert.match(b, /From: Vendor <billing@example-vendor\.com>/)
  assert.match(b, /Subject: Invoice 118/)
  assert.match(b, /Attachments: Invoice-118\.pdf/)
  assert.match(b, /Date: Sat, Nov 28, 2026, 10:00 AM/) // Los Angeles time
  assert.ok(b.endsWith('Please find our invoice attached.'))
  assert.match(forwardBody('', row({ text: null, html: '<p>Only <b>HTML</b></p>' })), /Only HTML/)
  assert.match(forwardBody('', row({ text: null })), /had no text, only its attachments/)
})

const fakeFetch = (files: Record<string, { ok?: boolean; bytes?: number }>, listOk = true): typeof fetch =>
  (async (url: string) => {
    if (url.includes('/emails/receiving/')) {
      return {
        ok: listOk, status: listOk ? 200 : 404,
        json: async () => ({ data: Object.keys(files).map((n) => ({ filename: n, content_type: n.endsWith('.smil') ? 'application/smil' : 'application/pdf', download_url: `https://dl/${n}` })) }),
      }
    }
    const name = url.split('/').pop()!
    const f = files[name]
    return { ok: f.ok !== false, status: f.ok === false ? 500 : 200, arrayBuffer: async () => new Uint8Array(f.bytes ?? 10).buffer }
  }) as unknown as typeof fetch

test('every attachment is fetched and attached again', async () => {
  const got = await forwardAttachments(src(), fakeFetch({ 'Invoice-118.pdf': { bytes: 1234 } }), 'key')
  assert.ok('files' in got)
  assert.equal(got.files.length, 1)
  assert.equal(got.files[0].filename, 'Invoice-118.pdf')
  assert.equal(got.files[0].content.length, 1234)
})

test('no attachments means nothing is fetched', async () => {
  let called = false
  const got = await forwardAttachments(src({ raw: { data: { email_id: 're_1', attachments: [] } } }), (async () => { called = true }) as unknown as typeof fetch, 'key')
  assert.deepEqual(got, { files: [] })
  assert.equal(called, false)
})

test('a carrier SMIL layout file is not forwarded or counted', async () => {
  const s = src({ raw: { data: { email_id: 're_1', attachments: [{ filename: 'a.pdf', content_type: 'application/pdf' }, { filename: 'layout.smil', content_type: 'application/smil' }] } } })
  assert.deepEqual(s.attachmentNames, ['a.pdf'])
  const got = await forwardAttachments(s, fakeFetch({ 'a.pdf': {}, 'layout.smil': {} }), 'key')
  assert.ok('files' in got)
  assert.deepEqual(got.files.map((f) => f.filename), ['a.pdf'])
})

test('all or nothing: a failed fetch, a failed list or too much size sends nothing', async () => {
  assert.ok('problem' in await forwardAttachments(src(), fakeFetch({ 'Invoice-118.pdf': { ok: false } }), 'key'))
  assert.ok('problem' in await forwardAttachments(src(), fakeFetch({ 'Invoice-118.pdf': {} }, false), 'key'))
  assert.ok('problem' in await forwardAttachments(src(), fakeFetch({ 'Invoice-118.pdf': { bytes: FORWARD_MAX_BYTES + 1 } }), 'key'))
  assert.ok('problem' in await forwardAttachments(src(), fakeFetch({}), 'key')) // Resend lists fewer than arrived
  assert.ok('problem' in await forwardAttachments({ ...src(), emailId: null }, fakeFetch({}), 'key'))
})

test('send_email offers forward and no longer demands a subject', () => {
  const def = TOOLS.send_email.def
  const props = (def.input_schema as { properties: Record<string, unknown>; required: string[] })
  assert.ok('forward' in props.properties)
  assert.ok(!props.required.includes('subject'))
  assert.match(def.description ?? '', /FORWARD/)
})
