/**
 * Where chat's cache-write money goes (1 Dec 2026). Read-only: reads chat
 * replies' agentUsageJson and prints a report; writes nothing, calls no model.
 *
 *   npx tsx scripts/cache-write-audit.ts [--from 2026-11-01T08:00:00Z] [--to 2026-12-01T08:00:00Z]
 *
 * For every chat reply it splits the cost by request (the first request of a
 * turn against the tool rounds after it) and by kind (cache read, 5-minute
 * write, 1-hour write, uncached input, output), and says why the first
 * request rewrote the live catalogue: the cache had expired (more than five
 * minutes since the previous chat request), the catalogue had changed
 * (its block hash differs from the previous reply's), or neither.
 */
import { db } from '@/lib/db'
import { PRICES } from '@/lib/mouse/prices'

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
const FROM = new Date(arg('--from') ?? '2026-11-01T08:00:00Z')
const TO = new Date(arg('--to') ?? '2026-12-01T08:00:00Z')
const usd = (n: number) => `$${n.toFixed(2)}`

type Req = { model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; cacheWrite1hTokens?: number; durationMs?: number; requestNumber?: number }
type Usage = { requests?: Req[]; route?: { lane?: string; escalated?: boolean; attempt?: { requests?: Req[] } }; context?: { live?: { hash?: string; estTokens?: number }; tail?: { hash?: string; estTokens?: number }; stable?: { hash?: string } }; durationMs?: number }

function parts(r: Req) {
  const p = PRICES[r.model] ?? PRICES['claude-opus-5-5']
  const w1h = r.cacheWrite1hTokens ?? 0
  const w5 = Math.max(0, r.cacheWriteTokens - w1h)
  return { read: (r.cacheReadTokens * p.read) / 1e6, w5: (w5 * p.w5) / 1e6, w1h: (w1h * p.w1h) / 1e6, input: (r.inputTokens * p.in) / 1e6, output: (r.outputTokens * p.out) / 1e6, w5Tokens: w5, w1hTokens: w1h }
}

async function main() {
  const rows = await db.chatMessage.findMany({
    where: { role: 'ASSISTANT', createdAt: { gte: FROM, lt: TO }, agentUsageJson: { not: null as never } },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true, agentUsageJson: true },
  })
  const tot = { read: 0, w5: 0, w1h: 0, input: 0, output: 0 }
  const byReq = new Map<string, typeof tot & { n: number; w5Tokens: number }>()
  const why = new Map<string, { replies: number; w5: number; w5Tokens: number }>()
  const w1hGaps = new Map<string, { replies: number; w1h: number }>()
  const sizes: number[] = []
  let prev: { at: Date; live?: string; tail?: string } | null = null
  let replies = 0

  for (const m of rows) {
    const u = m.agentUsageJson as Usage
    const reqs = [...(u.route?.attempt?.requests ?? []), ...(u.requests ?? [])]
    if (!reqs.length) continue
    replies++
    // The turn started about durationMs before the reply was saved.
    const startedAt = new Date(m.createdAt.getTime() - (u.durationMs ?? 0))
    const gapMin = prev ? (startedAt.getTime() - prev.at.getTime()) / 60000 : Infinity
    reqs.forEach((r, i) => {
      const p = parts(r)
      for (const k of Object.keys(tot) as Array<keyof typeof tot>) tot[k] += p[k]
      const key = i === 0 ? 'request 1' : i === 1 ? 'request 2' : 'request 3+'
      const e = byReq.get(key) ?? { read: 0, w5: 0, w1h: 0, input: 0, output: 0, n: 0, w5Tokens: 0 }
      e.n++; e.read += p.read; e.w5 += p.w5; e.w1h += p.w1h; e.input += p.input; e.output += p.output; e.w5Tokens += p.w5Tokens
      byReq.set(key, e)
    })
    const first = parts(reqs[0])
    const live = u.context?.live?.hash, tail = u.context?.tail?.hash
    if (u.context?.live?.estTokens) sizes.push((u.context.live.estTokens ?? 0) + (u.context.tail?.estTokens ?? 0))
    let reason: string
    if (first.w5Tokens < 1000) reason = 'no live rewrite'
    else if (gapMin > 5) reason = gapMin > 60 ? 'expired (gap > 1 h)' : 'expired (gap 5–60 min)'
    else if (prev && live && prev.live && live !== prev.live) reason = 'catalogue head changed (< 5 min)'
    else if (prev && tail && prev.tail && tail !== prev.tail) reason = 'catalogue tail changed only (< 5 min)'
    else reason = 'unchanged, < 5 min (other prefix change)'
    const w = why.get(reason) ?? { replies: 0, w5: 0, w5Tokens: 0 }
    w.replies++; w.w5 += first.w5; w.w5Tokens += first.w5Tokens
    why.set(reason, w)
    const g = first.w1hTokens < 1000 ? 'no 1 h rewrite' : gapMin > 60 ? '1 h rewrite after > 1 h gap' : '1 h rewrite within the hour'
    const h = w1hGaps.get(g) ?? { replies: 0, w1h: 0 }
    h.replies++; h.w1h += first.w1h
    w1hGaps.set(g, h)
    prev = { at: m.createdAt, live, tail }
  }

  const all = tot.read + tot.w5 + tot.w1h + tot.input + tot.output
  console.log(`# Chat cache audit, ${FROM.toISOString()} to ${TO.toISOString()}\n`)
  console.log(`${replies} replies, ${usd(all)} (list prices, read-lane attempts included).`)
  console.log(`Cache reads ${usd(tot.read)} · 5-min writes ${usd(tot.w5)} · 1-h writes ${usd(tot.w1h)} · uncached input ${usd(tot.input)} · output ${usd(tot.output)}`)
  console.log(`Live + tail catalogue, median: ${sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)] ?? '?'} tokens\n`)
  console.log('## By request within a turn')
  console.log('| | requests | reads | 5-min writes | 1-h writes | uncached input | output | avg 5-min write tokens |')
  console.log('|---|---|---|---|---|---|---|---|')
  for (const k of ['request 1', 'request 2', 'request 3+']) {
    const e = byReq.get(k); if (!e) continue
    console.log(`| ${k} | ${e.n} | ${usd(e.read)} | ${usd(e.w5)} | ${usd(e.w1h)} | ${usd(e.input)} | ${usd(e.output)} | ${Math.round(e.w5Tokens / e.n)} |`)
  }
  console.log('\n## Why the first request rewrote the 5-minute blocks')
  console.log('| reason | replies | 5-min write cost | avg tokens |')
  console.log('|---|---|---|---|')
  for (const [k, v] of [...why.entries()].sort((a, b) => b[1].w5 - a[1].w5)) console.log(`| ${k} | ${v.replies} | ${usd(v.w5)} | ${Math.round(v.w5Tokens / v.replies)} |`)
  console.log('\n## One-hour writes on the first request')
  console.log('| | replies | cost |')
  console.log('|---|---|---|')
  for (const [k, v] of w1hGaps) console.log(`| ${k} | ${v.replies} | ${usd(v.w1h)} |`)
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1) })
