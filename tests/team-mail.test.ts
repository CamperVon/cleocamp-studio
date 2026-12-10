import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addressedToMouse, dmarcFromHeaders, NOT_FROM_EMAIL, signedForFromDomain, fromDomainFromHeaders } from '../lib/mouse/team-mail'

test('only mail sent TO Mouse counts, not mail that copies it', () => {
  assert.equal(addressedToMouse('mouse@send.cleocamp.com'), true)
  assert.equal(addressedToMouse('Studio Mouse <mouse@send.cleocamp.com>, jane@cleocamp.com'), true)
  assert.equal(addressedToMouse('antonio@empire.com'), false)
  assert.equal(addressedToMouse('notmouse@send.cleocamp.com'), false)
})

test("DMARC is read from the receiving server's top header, folded lines and all", () => {
  const real = 'Received: from x\r\nAuthentication-Results: mx.resend;\r\n spf=pass;\r\n dkim=pass header.i=@cleocamp.com;\r\n dmarc=pass header.from=cleocamp.com;\r\nFrom: brandon@cleocamp.com\r\n\r\nbody dmarc=pass'
  assert.equal(dmarcFromHeaders(real), 'pass')
  // A forger can add their own header lower down; the receiver's is on top.
  const forged = 'Authentication-Results: mx.resend; spf=fail; dmarc=fail header.from=cleocamp.com\nAuthentication-Results: fake; dmarc=pass\nFrom: brandon@cleocamp.com\n\nhi'
  assert.equal(dmarcFromHeaders(forged), 'fail')
  assert.equal(dmarcFromHeaders('From: a@b.com\n\nbody'), 'unknown')
})

test('nothing that sends to outsiders or moves money runs from an email', () => {
  for (const t of ['send_purchase_order', 'send_wholesale_draft', 'email_invoice_copy', 'refund_friends_family', 'update_person_email']) assert.ok(NOT_FROM_EMAIL.has(t), t)
})

test('a gift can be made from verified team email; money and sending still cannot', () => {
  assert.equal(NOT_FROM_EMAIL.has('gift_items'), false)
  for (const t of ['refund_friends_family', 'send_purchase_order', 'cancel_live_sale', 'send_wholesale_draft']) assert.ok(NOT_FROM_EMAIL.has(t), t)
})

// Brandon, 15 Oct 2026: "mouse should be able to originate email". To the team only.
test('from an email, send_email reaches the team and nobody else', async () => {
  const { outsideTeam, asEmailRun, inEmailRun } = await import('../lib/mouse/team-mail')
  assert.equal(NOT_FROM_EMAIL.has('send_email'), false)
  const team = ['jane@cleocamp.com', 'cleoschmidt@gmail.com', 'bc@thecampbrand.com']
  assert.deepEqual(outsideTeam(['studio@cleocamp.com', 'brandon@cleocamp.com'], team), [])
  assert.deepEqual(outsideTeam(['Cleoschmidt@Gmail.com', 'bc@thecampbrand.com'], team), [])
  assert.deepEqual(outsideTeam(['michael@calamosilk.com', 'studio@cleocamp.com'], team), ['michael@calamosilk.com'])
  assert.deepEqual(outsideTeam(['someone@cleocamp.com.evil.com'], team), ['someone@cleocamp.com.evil.com'])
  assert.equal(inEmailRun(), false)
  assert.equal(await asEmailRun(async () => inEmailRun()), true)
  assert.equal(inEmailRun(), false)
})

// 14 Oct 2026: Resend's `to` is the delivery address, always mouse@. Brandon's
// reply to a vendor (Cc: mouse@) was read as written to Mouse.
test('the To line comes from the message headers, not the delivery address', async () => {
  const { toLineFromHeaders } = await import('../lib/mouse/team-mail')
  const raw = 'From: Brandon <brandon@cleocamp.com>\r\nTo: michael@calamosilk.com\r\nCc: mouse@send.cleocamp.com, studio@cleocamp.com, ed@calamosilk.com,\r\n  david@calamosilk.com\r\nSubject: Re: Purchase Order 2409\r\n\r\nTo: mouse@send.cleocamp.com in the body does not count'
  const to = toLineFromHeaders(raw)
  assert.equal(to, 'michael@calamosilk.com')
  assert.equal(addressedToMouse(to!), false)
  const direct = 'From: brandon@cleocamp.com\nTo: "Studio Mouse" <mouse@send.cleocamp.com>,\n jane@cleocamp.com\n\nhi'
  assert.equal(addressedToMouse(toLineFromHeaders(direct)!), true)
  assert.equal(toLineFromHeaders('From: a@b.com\n\nbody'), null)
})

test('a copied email gets an answer only when it speaks to Mouse', async () => {
  const { speaksToMouse } = await import('../lib/mouse/team-mail')
  // The real one: a question to the vendor, Mouse only in the quoted thread.
  assert.equal(speaksToMouse('What else do you have in stock that is similar re: white / ivory?\n\nOn Wed, Oct 14, 2026 at 6:23 AM <michael@calamosilk.com> wrote:\n> On Oct 13, 2026, at 7:01 PM, mouse@send.cleocamp.com wrote:\n> — Studio Mouse'), false)
  assert.equal(speaksToMouse('Michael, can you cc mouse@send.cleocamp.com on the invoice?'), false)
  assert.equal(speaksToMouse('Mouse, how many yards of 3103 do we have at Lorena?'), true)
  assert.equal(speaksToMouse('Thanks Michael. @Mouse what did we pay last time?'), true)
})

// Brandon, 16 Oct 2026: "Allow from my email". An invoice may be DRAFTED from
// a verified team email; sending it is still a tap in the app.
test('from a team email an invoice can be drafted but never sent', async () => {
  const { asEmailRun } = await import('../lib/mouse/team-mail')
  const { TOOLS } = await import('../lib/mouse/tools')
  for (const t of ['invoice_wholesale', 'invoice_live_sale']) {
    assert.equal(NOT_FROM_EMAIL.has(t), false, `${t} may draft from email`)
    const r = await asEmailRun(() => TOOLS[t].run({ confirmed: true, draftOrderId: 'gid://shopify/DraftOrder/1', reduceStock: false, ship: false }, {} as never)) as { sent: boolean; reason: string }
    assert.equal(r.sent, false, t)
    assert.match(r.reason, /drafted only, never sent/, t)
  }
})

test("Mouse's email instructions say what the tools allow: an invoice is drafted, never sent", async () => {
  // 16 Oct 2026: the tools allowed a draft but the words still said invoices
  // "cannot be done from an email", so Mouse refused Brandon's Bucatini invoice.
  const { APPLY_RULES } = await import('../lib/mouse/nightly-pass')
  const rules = APPLY_RULES.replace(/\s+/g, ' ')
  assert.match(rules, /An invoice can be DRAFTED from their email/)
  assert.match(rules, /Never pass confirmed: true from an email/)
  assert.doesNotMatch(rules, /invoices and purchase orders, and moving money cannot be done/)
  assert.match(rules, /sending an invoice, purchase orders and moving money cannot be done from an email/)
})

// 17 Nov 2026: an email from a team address whose domain has no DMARC record
// was never verified, so nothing asked in it was done.

const raw = (auth: string, from = 'Brandon <b@brandco.com>') =>
  `Return-Path: <b@brandco.com>\r\nAuthentication-Results: amazonses.com;\r\n ${auth}\r\nFrom: ${from}\r\nTo: mouse@send.cleocamp.com\r\nSubject: Re: x\r\n\r\nbody`

test('no DMARC record, signed by Google for that Workspace domain: verified', () => {
  const r = raw('spf=none; dkim=pass header.i=@brandco-com.20260707.gappssmtp.com; dmarc=none header.from=brandco.com;')
  assert.equal(fromDomainFromHeaders(r), 'brandco.com')
  assert.equal(signedForFromDomain(r), true)
})

test('no DMARC record, signed by the domain itself or a subdomain: verified', () => {
  assert.equal(signedForFromDomain(raw('dkim=pass header.d=brandco.com; dmarc=none;')), true)
  assert.equal(signedForFromDomain(raw('dkim=pass header.d=mail.brandco.com; dmarc=none;')), true)
})

test('a signature for some other domain, or none, is not enough', () => {
  assert.equal(signedForFromDomain(raw('dkim=pass header.d=evil.com; dmarc=none;')), false)
  assert.equal(signedForFromDomain(raw('dkim=pass header.i=@evil-com.20260707.gappssmtp.com; dmarc=none;')), false)
  assert.equal(signedForFromDomain(raw('dkim=pass header.d=notbrandco.com; dmarc=none;')), false)
  assert.equal(signedForFromDomain(raw('dkim=fail header.d=brandco.com; dmarc=none;')), false)
  assert.equal(signedForFromDomain(raw('spf=none; dmarc=none;')), false)
})

test('an explicit DMARC fail is never overridden by a signature', () => {
  assert.equal(signedForFromDomain(raw('dkim=pass header.d=brandco.com; dmarc=fail;')), false)
  assert.equal(signedForFromDomain(raw('dkim=pass header.d=brandco.com; dmarc=pass;')), true)
})

test('only the top Authentication-Results counts: a sender-written one below is ignored', () => {
  const r = `Authentication-Results: amazonses.com; dkim=none; dmarc=none;\r\nAuthentication-Results: fake; dkim=pass header.d=brandco.com;\r\nFrom: b@brandco.com\r\n\r\nx`
  assert.equal(signedForFromDomain(r), false)
})

// Brandon, 10 Dec 2026: "If mouse is cc'd on an email she should not intepret
// that message as something directed to her." Every email, not only the team's.
test('an email that only copies Mouse is marked copied, from its own headers', async () => {
  const { ccLineFromHeaders, onlyCopied, toLineFromHeaders } = await import('../lib/mouse/team-mail')
  const raw = 'From: Brandon <brandon@cleocamp.com>\r\nTo: Michael <michael@calamosilk.com>\r\nCc: Studio Mouse <mouse@send.cleocamp.com>,\r\n jane@cleocamp.com\r\nSubject: swatches\r\n\r\nMichael, can you send the swatches by Friday?\nTo: mouse@send.cleocamp.com'
  const to = toLineFromHeaders(raw)
  const cc = ccLineFromHeaders(raw)
  assert.equal(cc, 'Studio Mouse <mouse@send.cleocamp.com>, jane@cleocamp.com')
  // Resend's delivery address is always Mouse's, copied or not.
  assert.equal(onlyCopied('mouse@send.cleocamp.com', to, cc), true)

  // Written to Mouse, copying others: hers.
  assert.equal(onlyCopied('mouse@send.cleocamp.com', 'mouse@send.cleocamp.com', 'brandon@cleocamp.com'), false)
  // In both lines: written to her.
  assert.equal(onlyCopied('mouse@send.cleocamp.com', 'Mouse <MOUSE@send.cleocamp.com>', 'mouse@send.cleocamp.com'), false)
  // Another of our mailboxes copied, Mouse's own address nowhere.
  assert.equal(onlyCopied('po@send.cleocamp.com', 'antonio@empire.com', 'po@send.cleocamp.com'), true)
  assert.equal(onlyCopied('po@send.cleocamp.com', 'po@send.cleocamp.com', null), false)
})

test('when the headers do not show Mouse copied, the email is read as before', async () => {
  const { onlyCopied } = await import('../lib/mouse/team-mail')
  // Headers could not be fetched.
  assert.equal(onlyCopied('mouse@send.cleocamp.com', null, null), false)
  // Forwarded on by Google, or Bcc: our mailbox is on neither line.
  assert.equal(onlyCopied('studio@send.cleocamp.com', 'studio@cleocamp.com', null), false)
  // A lookalike in Cc is not ours.
  assert.equal(onlyCopied('mouse@send.cleocamp.com', 'michael@calamosilk.com', 'notmouse@send.cleocamp.com'), false)
})

test('the nightly read opens a copied email by saying it is an FYI', async () => {
  const { mailHeading } = await import('../lib/mouse/team-mail')
  const at = new Date('2026-12-10T14:00:00Z')
  const copied = mailHeading({ from: 'brandon@cleocamp.com (Brandon)', deliveredTo: 'mouse@send.cleocamp.com', copied: true, toLine: 'michael@calamosilk.com', at })
  assert.match(copied, /^--- COPIED, FYI only/)
  assert.match(copied, /written to michael@calamosilk\.com/)
  assert.doesNotMatch(copied, /to mouse@/)
  const direct = mailHeading({ from: 'michael@calamosilk.com', deliveredTo: 'mouse@send.cleocamp.com', copied: false, toLine: 'mouse@send.cleocamp.com', at })
  assert.equal(direct, '--- from michael@calamosilk.com to mouse@send.cleocamp.com, 2026-12-10T14:00\n')
})
