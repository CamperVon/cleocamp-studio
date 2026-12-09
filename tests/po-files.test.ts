import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { attachedSentence, pdfPhotos, poEmailAttachments, type PoFile } from '../lib/po-files'
import { LINK_KINDS, poNumberOf, recordHref } from '../lib/files'
import { renderPoSnapshot, type PoForPdf } from '../lib/po-pdf'
import { TOOLS } from '../lib/mouse/tools'
import { TOOL_KINDS } from '../lib/mouse/tool-kinds'
import { NOT_FROM_EMAIL } from '../lib/mouse/team-mail'

// Synthetic files and order; nothing here is real data, and no database,
// email sender or remote image is touched.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')
const f = (over: Partial<PoFile>): PoFile => ({ id: 'f1', title: 'Print photo', filename: 'print.jpg', mediaType: 'image/jpeg', data: JPEG, url: null, ...over })

test('a purchase order is something a kept file can link to, found by number and opened by id', () => {
  assert.ok((LINK_KINDS as readonly string[]).includes('purchase_order'))
  for (const s of ['2431', 'PO 2431', 'po2431', '#2431', ' PO #2431 ']) assert.equal(poNumberOf(s), '2431')
  assert.equal(recordHref('purchase_order', 'cuid123'), '/po/cuid123')
})

test('only JPEG and PNG files with bytes print on the PDF; links and other types do not', () => {
  const photos = pdfPhotos([
    f({}),
    f({ id: 'f2', title: 'Swatch', mediaType: 'image/png', filename: 's.png' }),
    f({ id: 'f3', title: 'Spec', mediaType: 'application/pdf', filename: 'spec.pdf' }),
    f({ id: 'f4', title: 'Drive', mediaType: 'text/uri-list', data: '', url: 'https://drive.google.com/x' }),
    f({ id: 'f5', title: 'Moving', mediaType: 'image/gif', filename: 'm.gif' }),
  ])
  assert.deepEqual(photos.map((p) => p.title), ['Print photo', 'Swatch'])
  assert.equal(photos[0].src, `data:image/jpeg;base64,${JPEG}`)
})

test('every kept file with bytes goes on the email, and too much is refused rather than half sent', () => {
  const r = poEmailAttachments([f({}), f({ id: 'f3', title: 'Spec', mediaType: 'application/pdf', filename: 'spec.pdf' }), f({ id: 'f4', title: 'Drive', data: '', url: 'https://drive.google.com/x' })])
  assert.ok(!('problem' in r))
  assert.deepEqual(r.attachments.map((a) => a.filename), ['print.jpg', 'spec.pdf'])
  assert.deepEqual(r.titles, ['Print photo', 'Spec'])
  assert.equal(r.attachments[0].content[0], 0xff)
  const big = poEmailAttachments([f({ data: Buffer.alloc(3000).toString('base64') })], 2000)
  assert.ok('problem' in big)
  assert.match(big.problem, /more than/)
  assert.deepEqual(poEmailAttachments([]), { attachments: [], titles: [] })
})

test('what Mouse says once a file is on an order, including that a sent order needs resending', () => {
  assert.match(attachedSentence('2431', 'Pink print', true, false), /prints on the PDF under Reference and goes with the PO email\.$/)
  assert.match(attachedSentence('2431', 'Spec', false, false), /only JPEG and PNG/)
  assert.match(attachedSentence('2431', 'Pink print', true, true), /already has this order without it/)
})

test('Mouse has the tool, it counts as a change, and it is allowed from a verified team email', () => {
  assert.ok(TOOLS.attach_file_to_po)
  assert.equal(TOOL_KINDS.attach_file_to_po, 'changes')
  assert.ok(!NOT_FROM_EMAIL.has('attach_file_to_po'))
  // keep_file can link a photo sent in chat straight to an order.
  assert.match(JSON.stringify(TOOLS.keep_file.def.input_schema), /purchase_order/)
  assert.match(TOOLS.send_purchase_order.def.description ?? '', /Reference/)
})

test('a photo kept on the order prints on the PO PDF under Reference', async () => {
  // A real 1x1 PNG, so the renderer has something it can decode.
  const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const po = {
    id: 'fixture', poNumber: 'TEST-300', status: 'DRAFT', language: 'en',
    orderedAt: null, createdAt: new Date('2026-12-09T19:00:00Z'), expectedAt: null,
    forProduct: null, contactLines: null, deliverTo: 'TEST MAKER', paymentTerms: null, notes: 'TEST DATA — NOT A REAL ORDER',
    vendor: { name: 'Test Mill', legalName: null, contactName: null, address: null },
    lines: [{ id: 'line-1', component: null, productVariant: null, description: 'Printed silk', qtyOrdered: 300, unit: 'metres', unitCostCents: 780 }],
    photos: [{ title: 'TEST pink print photo', src }],
  } as unknown as PoForPdf
  const defaults = { billToLines: 'TEST COMPANY', confirmLine: 'Please confirm receipt.', contactLines: 'Test' }
  const bytes = await renderPoSnapshot(po, defaults)
  const without = await renderPoSnapshot({ ...po, photos: [] } as unknown as PoForPdf, defaults)
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  assert.ok(bytes.length > without.length, 'the photo adds an image to the file')
  try { execFileSync('pdftotext', ['-v'], { stdio: 'pipe' }) } catch { return }
  const dir = '/tmp/studio-mouse-pdf-qa'
  await mkdir(dir, { recursive: true })
  await writeFile(`${dir}/with-photo.pdf`, bytes)
  await writeFile(`${dir}/without-photo.pdf`, without)
  const text = (n: string) => execFileSync('pdftotext', [`${dir}/${n}.pdf`, '-'], { encoding: 'utf8' })
  assert.match(text('with-photo'), /REFERENCE/)
  assert.match(text('with-photo'), /TEST pink print photo/)
  assert.doesNotMatch(text('without-photo'), /REFERENCE/)
})
