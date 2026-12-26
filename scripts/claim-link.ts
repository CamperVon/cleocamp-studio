/**
 * Make a key for an outside client, test it against the live app, and print a
 * one-time link that hands it over (lib/core/claim.ts).
 *
 *   npx tsx scripts/claim-link.ts cleo-muse --issued-by per_brandon
 *
 * The key is never printed. If any check fails the key is revoked and no link
 * is given. The checks change nothing: three reads and one dry run.
 */
import { db } from '@/lib/db'
import { CLAIM_DAYS, createClaim } from '@/lib/core/claim'

const APP = 'https://admin.cleocamp.com'

async function check(key: string, clientId: string) {
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
  const rpc = async (method: string, params: unknown) => {
    const r = await fetch(`${APP}/api/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    if (!r.ok) throw new Error(`${method} answered ${r.status}`)
    const j = await r.json() as { error?: { message: string }; result: Record<string, unknown> }
    if (j.error || j.result.isError) throw new Error(`${method} was refused: ${j.error?.message ?? JSON.stringify(j.result.content).slice(0, 300)}`)
    return j.result
  }
  const me = await (await fetch(`${APP}/api/v1`, { headers })).json() as { client?: string; client_name?: string; works_for?: string; scopes?: string[] }
  if (me.client !== clientId) throw new Error(`the key opened as ${me.client ?? 'nobody'}, not ${clientId}`)
  console.log(`✓ opens as ${me.client_name} (${me.client}), for ${me.works_for ?? 'nobody in particular'}; scopes ${me.scopes?.join(', ')}`)
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claim-link check', version: '1' } })
  const tools = (await rpc('tools/list', {})).tools as unknown[]
  console.log(`✓ MCP connects: ${tools.length} tools`)
  await rpc('tools/call', { name: 'list_products', arguments: {} })
  console.log('✓ reads products')
  await rpc('tools/call', { name: 'make_change', arguments: { operation: 'add_note', input: { content: 'Connection check', supersedes: 'none' }, idempotency_key: `claim-check-${Date.now()}`, reason: 'Checking the key before it is handed over', dry_run: true } })
  console.log('✓ may write (dry run, nothing saved)')
}

async function main() {
  const [clientId] = process.argv.slice(2)
  const i = process.argv.indexOf('--issued-by')
  const by = i > 0 ? process.argv[i + 1] : ''
  const [client, person] = await Promise.all([
    db.apiClient.findUnique({ where: { id: clientId ?? '' }, select: { id: true } }),
    db.person.findUnique({ where: { id: by }, select: { id: true, email: true } }),
  ])
  if (!client || !person) throw new Error('Usage: npx tsx scripts/claim-link.ts <client id> --issued-by <person id>')
  if (!person.email) throw new Error('Whoever issues it needs an email on file: that is where "claimed" goes.')
  const c = await createClaim(db, client.id, person.id)
  try {
    await check(c.key, client.id)
  } catch (e) {
    await db.apiKey.update({ where: { id: c.keyId }, data: { revokedAt: new Date(), claimSealed: null } })
    throw new Error(`Check failed, so the key was revoked and there is no link: ${e instanceof Error ? e.message : e}`)
  }
  console.log(`\nGood for ${CLAIM_DAYS} days, once:\n${APP}/claim#${c.code}`)
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1 }).finally(() => db.$disconnect())
