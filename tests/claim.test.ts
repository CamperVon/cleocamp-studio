import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'
import { bearerKey, callerForKey } from '../lib/core/auth'
import { claimKey, claimState, createClaim } from '../lib/core/claim'

/** One-time key links (26 Dec 2026), on every migration in an in-memory PGlite. */

let pg: PGlite
let server: PGLiteSocketServer
let db: PrismaClient
const later = (days: number) => new Date(Date.now() + days * 864e5)

before(async () => {
  pg = new PGlite()
  const root = new URL('../prisma/migrations/', import.meta.url)
  for (const f of (await readdir(root, { withFileTypes: true })).filter((f) => f.isDirectory()).map((f) => f.name).sort()) await pg.exec(await readFile(new URL(`${f}/migration.sql`, root), 'utf8'))
  const port = 60000 + Math.floor(Math.random() * 5000)
  server = new PGLiteSocketServer({ db: pg, port })
  await server.start()
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres@127.0.0.1:${port}/postgres`, max: 1 }) })
})
after(async () => { await db?.$disconnect(); await server?.stop(); await pg?.close() })

test('a claim link gives the working key once, and nothing stored gives it back', async () => {
  const c = await createClaim(db, 'cleo-muse', 'per_brandon')
  assert.equal((await callerForKey(db, c.key))?.clientId, 'cleo-muse', 'it works before it is claimed, so it can be tested')
  const before = JSON.stringify(await db.apiKey.findUniqueOrThrow({ where: { id: c.keyId } }))
  assert.ok(!before.includes(c.key) && !before.includes(c.code), 'neither the key nor the code is stored')
  assert.equal((await claimState(db, c.code)).state, 'ready')
  assert.equal((await claimState(db, c.code)).state, 'ready', 'looking uses nothing up')

  const taps = await Promise.all([claimKey(db, c.code, null), claimKey(db, c.code, null)])
  const won = taps.filter((t) => 'key' in t)
  assert.equal(won.length, 1, 'two taps at once: one key')
  assert.deepEqual(won[0], { key: c.key, clientName: "Cleo's Muse", issuedById: 'per_brandon' })
  assert.deepEqual(await claimKey(db, c.code, null), { state: 'claimed' })
  const row = await db.apiKey.findUniqueOrThrow({ where: { id: c.keyId } })
  assert.equal(row.claimSealed, null)
  assert.ok(row.claimedAt)
  assert.ok(await callerForKey(db, c.key), 'the claimed key keeps working')
})

test('a wrong code, an expired link and a replaced link give nothing, and the unclaimed key dies', async () => {
  assert.deepEqual(await claimKey(db, 'nonsense', null), { state: 'gone' })
  assert.deepEqual(await claimKey(db, '', null), { state: 'gone' })

  const claimedBefore = await db.apiKey.findFirstOrThrow({ where: { claimedAt: { not: null } } })
  const first = await createClaim(db, 'cleo-muse', 'per_brandon')
  const second = await createClaim(db, 'cleo-muse', 'per_brandon')
  assert.deepEqual(await claimKey(db, first.code, null), { state: 'gone' })
  assert.equal(await callerForKey(db, first.key), null)
  assert.equal((await db.apiKey.findUniqueOrThrow({ where: { id: claimedBefore.id } })).revokedAt, null, 'a key already claimed is left alone')

  assert.deepEqual(await claimKey(db, second.code, null, later(7.1)), { state: 'gone' })
  await db.apiKey.update({ where: { id: second.keyId }, data: { claimExpiresAt: later(-1) } })
  assert.equal(await callerForKey(db, second.key), null)
})

test('the key is read however the header box was filled in', () => {
  const key = 'smk_' + 'a'.repeat(43)
  for (const h of [`Bearer ${key}`, `bearer ${key}`, key, `Bearer Bearer ${key}`, ` Bearer ${key} `]) assert.equal(bearerKey(h), key, h)
  for (const h of [null, '', 'Bearer', `Basic ${key}`, 'Bearer something-else-that-is-long-enough-to-count-as-a-key']) assert.equal(bearerKey(h), null, String(h))
})
