import assert from 'node:assert/strict'
import test from 'node:test'
import { APP, newLines, render, sentenceHtml } from '../lib/mouse/daily-cheese'

test('a line with somewhere to open is a link to that row', () => {
  const html = sentenceHtml({ on: new Date(), tag: 'URGENT', sentence: 'Pull the skirt for Cleo & Jane.', href: `${APP}/items#rec-abc123` })
  assert.match(html, /^<a href="https:\/\/admin\.cleocamp\.com\/items#rec-abc123"/)
  assert.match(html, />Pull the skirt for Cleo &amp; Jane\.<\/a>$/)
  assert.equal(sentenceHtml({ on: new Date(), tag: 'TODAY', sentence: 'No link <here>.' }), 'No link &lt;here&gt;.')
})

test('each app update is announced once: on the first edition that has not carried it', async () => {
  const { WHATS_NEW, unannounced, updateAnchor } = await import('../lib/whats-new')
  const links = { on: '2026-10-08', title: 'Links in Files', text: 'Links.' }
  const stylist = { on: '2026-10-09', title: 'Stylist inventory moved up', text: 'Stylist inventory.', path: '/stylists' }
  const updates = [links, stylist]
  assert.deepEqual(unannounced(updates, []).map((u) => u.text), ['Links.', 'Stylist inventory.'])
  // Editions before 10 Dec 2026 carried the full text.
  assert.deepEqual(unannounced(updates, ['The Daily Cheese\n\nNew:\n- Links.\n']).map((u) => u.text), ['Stylist inventory.'])
  // Later ones carry the title and a link to its anchor, which is what counts.
  const edition = render({ ...base, news: newLines([links], []) }).text
  assert.deepEqual(unannounced(updates, [edition]).map((u) => u.text), ['Stylist inventory.'])
  assert.deepEqual(unannounced(updates, ['Links in Files', 'Stylist inventory moved up']).length, 2, 'a title alone, without its link, is not an announcement')
  assert.deepEqual(unannounced(updates, ['- Links.', `${APP}/whats-new#${updateAnchor(stylist)}`]), [])
  for (const u of WHATS_NEW) {
    assert.ok(u.text.trim() && !/\n/.test(u.text), 'one plain sentence or two, no line breaks')
    assert.ok(u.title.trim() && u.title.split(/\s+/).length <= 8, `a few words, not a paragraph: ${u.title}`)
  }
  const anchors = WHATS_NEW.map(updateAnchor)
  assert.equal(new Set(anchors).size, anchors.length, 'every update has its own anchor')
})

const base = {
  dateLabel: 'Thursday, 10 December', quote: { text: 'Q', who: 'W' }, arranged: { top: [], later: [] },
  customers: [], stale: [], tidy: [], news: [], today: new Date('2026-12-10T00:00:00Z'),
} as Parameters<typeof render>[0]

test('the New block: app updates as short titles linking to their write-up, then what came in from Shopify', async () => {
  const { updateAnchor } = await import('../lib/whats-new')
  const u = { on: '2026-12-09', title: 'Photos on purchase orders', text: 'A photo can now go on a purchase order: it prints on the PO under Reference.' }
  assert.deepEqual(newLines([u], ['Boy Belt - Black is new in the app.']), [
    { text: 'Photos on purchase orders', href: `${APP}/whats-new#${updateAnchor(u)}` },
    { text: 'From Shopify: Boy Belt - Black is new in the app.', href: `${APP}/products` },
  ])
})

test('the email shows titles only, never the full paragraphs, and links to What\'s new', async () => {
  const { WHATS_NEW } = await import('../lib/whats-new')
  // The eleven of 9 and 10 Dec 2026 that Brandon called "a mess".
  const eleven = WHATS_NEW.filter((u) => u.on >= '2026-12-09' && u.on <= '2026-12-10' && u.path !== '/whats-new').slice(0, 11)
  const { text, html } = render({ ...base, news: newLines(eleven, []) })
  assert.equal(eleven.length, 11)
  for (const u of eleven) {
    assert.ok(html.includes(escape(u.title)), u.title)
    assert.ok(!html.includes(escape(u.text)) && !text.includes(u.text), `no full write-up: ${u.title}`)
  }
  assert.match(html, new RegExp(`New in the app \\(${eleven.length}\\)`))
  assert.match(html, /href="https:\/\/admin\.cleocamp\.com\/whats-new"[^>]*>What each one does/)
  assert.ok(!/<details/.test(html.slice(html.indexOf('New in the app'))), 'no drop-down: Gmail shows it open')
  assert.match(text, /What each one does: https:\/\/admin\.cleocamp\.com\/whats-new/)
})

test("What's new groups by day, newest first", async () => {
  const { byDay } = await import('../lib/whats-new')
  const d = byDay([
    { on: '2026-12-08', title: 'A', text: 'a' }, { on: '2026-12-09', title: 'B', text: 'b' }, { on: '2026-12-09', title: 'C', text: 'c' },
  ])
  assert.deepEqual(d.map((x) => [x.on, x.items.map((u) => u.title)]), [['2026-12-09', ['C', 'B']], ['2026-12-08', ['A']]])
})

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
