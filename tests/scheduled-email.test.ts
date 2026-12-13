import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSendAt, describeSendAt, scheduledTag, scheduleState, CANCELED_TAG, laWallToUtc } from '../lib/scheduled-email'
import { TOOLS } from '../lib/mouse/tools'
import { TOOL_KINDS } from '../lib/mouse/tool-kinds'
import { classifyResult } from '../lib/mouse/outcomes'

// Sat 12 Dec 2026, 9:25 PM Pacific: when Cleo asked for Monday's email to Jane.
const NOW = new Date('2026-12-13T05:25:00Z')

test('a Los Angeles time is read as Los Angeles time, winter and summer', () => {
  const got = parseSendAt('2026-12-14 08:00', NOW)
  assert.ok('at' in got)
  assert.equal(got.at.toISOString(), '2026-12-14T16:00:00.000Z') // PST, UTC-8
  assert.equal(describeSendAt(got.at), 'Mon 14 Dec, 8:00 AM Pacific')
  assert.equal(laWallToUtc(2026, 7, 1, 8, 0)!.toISOString(), '2026-07-01T15:00:00.000Z') // PDT, UTC-7
})

test('other spellings of the same time agree', () => {
  for (const s of ['2026-12-14T08:00', '2026-12-14 8:00 am', '2026-12-14 08:00:00', '2026-12-14 8:00AM']) {
    const got = parseSendAt(s, NOW)
    assert.ok('at' in got, s)
    assert.equal(got.at.toISOString(), '2026-12-14T16:00:00.000Z', s)
  }
  const pm = parseSendAt('2026-12-14 1:30 pm', NOW)
  assert.ok('at' in pm)
  assert.equal(pm.at.toISOString(), '2026-12-14T21:30:00.000Z')
})

test('words, the past, too far ahead and impossible times are refused, not guessed', () => {
  for (const s of ['Monday morning', '14 Dec 8am', '2026-12-14', '2026-12-12 20:00', '2027-02-01 08:00', '2026-02-30 08:00', '2026-12-14 25:00', '2027-03-14 02:30']) {
    const got = parseSendAt(s, s.startsWith('2027-03') ? new Date('2027-03-01T00:00:00Z') : NOW)
    assert.ok('problem' in got, s)
  }
})

test('the scheduled time and a cancellation ride on sentBy and read back', () => {
  const at = new Date('2026-12-14T16:00:00Z')
  const by = 'chat (send_email)' + scheduledTag(at)
  assert.deepEqual(scheduleState(by, NOW), { scheduled: true, at, status: 'waiting' })
  assert.equal((scheduleState(by, new Date('2026-12-15T00:00:00Z')) as { status: string }).status, 'sent')
  assert.equal((scheduleState(by + CANCELED_TAG, NOW) as { status: string }).status, 'canceled')
  assert.deepEqual(scheduleState('chat (send_email)', NOW), { scheduled: false })
  assert.deepEqual(scheduleState(null, NOW), { scheduled: false })
})

test('send_email offers send_at, and the cancel tool is real and counted as a change', () => {
  const props = (TOOLS.send_email.def.input_schema as { properties: Record<string, unknown> }).properties
  assert.ok('send_at' in props)
  assert.ok('cancel_scheduled_email' in TOOLS)
  assert.equal(TOOL_KINDS.cancel_scheduled_email, 'changes')
})

test('a held email is a success, not a failed tool; a refused cancel is a failure', () => {
  assert.deepEqual(classifyResult('send_email', { scheduled: true, goesOutAt: 'Mon 14 Dec, 8:00 AM Pacific' }), { status: 'succeeded', isWrite: true })
  assert.equal(classifyResult('cancel_scheduled_email', { ok: false, canceled: false, reason: 'x' }).status, 'failed')
})

test('a bad send_at is refused before anything is looked up or drafted', async () => {
  const r = await TOOLS.send_email.run({ to: 'jane@cleocamp.com', subject: 'Greta Lee pull', body: 'x', send_at: 'Monday morning' }) as { sent: boolean; reason: string }
  assert.equal(r.sent, false)
  assert.match(r.reason, /Nothing was drafted or sent/)
})

test('sendEmail refuses to schedule attachments, even in a dry run', async () => {
  process.env.EMAIL_DRY_RUN = '1'
  const { sendEmail } = await import('../lib/email')
  const r = await sendEmail({ to: ['a@b.co'], subject: 's', text: 't', scheduledAt: '2026-12-14T16:00:00Z', attachments: [{ filename: 'f.pdf', content: Buffer.from('x') }] })
  assert.equal(r.sent, false)
  const ok = await sendEmail({ to: ['a@b.co'], subject: 's', text: 't', scheduledAt: '2026-12-14T16:00:00Z' })
  assert.equal(ok.sent, true)
})
