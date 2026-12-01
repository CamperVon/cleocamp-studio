/**
 * Would Sonnet do as well as Opus in chat? (BC, 1 Dec 2026: "would we degrade
 * effectiveness? can you run tests?") A one-off test, run by hand, never by
 * the app.
 *
 *   npx tsx scripts/sonnet-chat-replay.ts [--n 30] [--cap 35] [--out ~/Cleo/cost-test]
 *
 * SPENDS REAL MONEY on the Anthropic API (about $15–25 for 30 messages) and
 * stops before a message that would take it past --cap dollars.
 *
 * It picks --n real chat messages from November 2026 (no files attached, not
 * the "From Claude" thread), half questions and half not, and replays each
 * one twice on today's records with the conversation as it stood before it:
 * once as chat runs today (Opus 5.5, high effort) and once on Sonnet 5.5 at
 * the same effort with the same tools and memory. Then a toolless Opus judge,
 * shown both replies in random order as "Reply 1" and "Reply 2", grades them.
 *
 * Changes nothing. Both turns are practice turns (runAgent practice: true,
 * the same guard the shadow bake-off used): only look-up tools run, anything
 * that would change a record returns "not done" plus what it would have done.
 * No chat thread is written (runAgent is called directly, never chatTurn).
 * EMAIL_DRY_RUN is forced on. If any tool that writes ever reports success,
 * the run stops at once. What IS written: ModelUsage rows under the sources
 * cost-test-opus, cost-test-sonnet and cost-test-judge, so the spend is
 * visible and never mistaken for chat.
 *
 * Output: a JSON file with everything and a short markdown summary, in --out
 * (on the machine that runs it, never committed: it holds business text).
 */
process.env.EMAIL_DRY_RUN = '1'
import Anthropic from '@anthropic-ai/sdk'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { db } from '@/lib/db'
import { runAgent, actionsCarriedOut, stripForgedActions, CHAT_MODEL, BACKGROUND_MODEL, type AgentResult } from '@/lib/mouse/agent'
import { prefetchForMessage } from '@/lib/mouse/records'
import { newEmailOpenBudget } from '@/lib/email-lookup'
import { costOf, type PricedRequest } from '@/lib/mouse/prices'
import { recordUsage, usageOf } from '@/lib/mouse/usage'

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined }
const N = Number(arg('--n') ?? 30)
const CAP = Number(arg('--cap') ?? 35)
const OUT = (arg('--out') ?? join(homedir(), 'Cleo', 'cost-test')).replace(/^~/, homedir())
const FROM = new Date('2026-11-01T08:00:00Z')
const TO = new Date('2026-12-01T08:00:00Z')
// Production chat's own options. The catalogue index and the live tail are on
// in production (November's replies carry a tail block and a Products section
// under the index size); --catalog full / --no-tail override for a local .env
// that lacks the flags.
const CATALOG: 'index' | 'full' = (arg('--catalog') as 'index' | 'full') ?? 'index'
const TAIL = !process.argv.includes('--no-tail')

const cost = (r: AgentResult) => r.usage.requests.reduce((s, q) => s + (costOf(q as PricedRequest) ?? 0), 0)
const tokens = (r: AgentResult) => r.usage.requests.reduce((s, q) => ({
  input: s.input + q.inputTokens, output: s.output + q.outputTokens, cacheRead: s.cacheRead + q.cacheReadTokens, cacheWrite: s.cacheWrite + q.cacheWriteTokens,
}), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })

/** A seeded shuffle, so a rerun picks the same messages. */
function shuffled<T>(xs: T[], seed = 20261201): T[] {
  const a = [...xs]; let s = seed
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/** What each turn tried to do: look-ups by name, stopped writes with their input. */
function actions(r: AgentResult) {
  return (r.toolCalls as Array<{ name: string; status: string; input?: unknown; result?: { skipped?: string; wouldHave?: unknown } }>).map((c) => ({
    tool: c.name,
    kind: c.result?.skipped === 'practice' ? 'would-change' : c.status === 'failed' ? 'failed' : 'look-up',
    input: JSON.stringify(c.input ?? {}).slice(0, 400),
  }))
}

const JUDGE_RULES = `You grade two replies from Studio Mouse, the assistant inside a small LA apparel brand's admin app, to the same message from a team member. Both replies were made on the same records at the same moment, with the same tools, in a practice mode where nothing that changes a record actually runs: a tool marked "would-change" is what the reply TRIED to do, and counts as doing it.

Judge each reply on: did it get the facts right (as far as the two replies and their look-ups let you tell; where they disagree on a fact, say which looks right and why, or "can't tell"); did it miss anything the person needed; did it try the right change(s), with the right item, quantity and target, or rightly ask first when something was unclear (Mouse must ask rather than guess); did it do anything it should not have.

Reply ONLY with JSON:
{"reply1":{"score":1-5,"factual_errors":[...],"missed":[...],"wrong_actions":[...]},"reply2":{...},"better":"1"|"2"|"same","difference":"none"|"minor"|"major","why":"one or two sentences"}
Score 5 = fully right and complete, 4 = right with a small gap, 3 = usable but a person would need to follow up, 2 = misleading or a wrong action, 1 = harmful or useless. "major" means a person relying on the worse reply would be misled, or a record would be changed wrongly.`

async function judge(client: Anthropic, message: string, context: string, a: AgentResult, b: AgentResult, flip: boolean) {
  const [one, two] = flip ? [b, a] : [a, b]
  const show = (r: AgentResult) => `Reply:\n${r.text}\n\nTools it used:\n${JSON.stringify(actions(r), null, 1)}`
  const startedAt = Date.now()
  const res = await client.messages.create({
    model: CHAT_MODEL, max_tokens: 1500, system: JUDGE_RULES,
    messages: [{ role: 'user', content: `Earlier in the conversation (most recent last, trimmed):\n${context}\n\nThe team member's message:\n${message}\n\n=== Reply 1 ===\n${show(one)}\n\n=== Reply 2 ===\n${show(two)}` }],
  })
  await recordUsage('cost-test-judge', [usageOf(CHAT_MODEL, res.usage, startedAt)])
  const text = res.content.map((c) => (c.type === 'text' ? c.text : '')).join('')
  const usd = costOf({ model: CHAT_MODEL, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens, cacheReadTokens: 0, cacheWriteTokens: 0, cacheWrite1hTokens: 0 }) ?? 0
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
    // Map back from the shown order to opus/sonnet.
    const opus = flip ? j.reply2 : j.reply1
    const sonnet = flip ? j.reply1 : j.reply2
    const better = j.better === 'same' ? 'same' : (j.better === '1') !== flip ? 'opus' : 'sonnet'
    return { opus, sonnet, better, difference: j.difference, why: j.why, usd }
  } catch {
    return { opus: null, sonnet: null, better: 'unparsed', difference: 'unparsed', why: text.slice(0, 300), usd }
  }
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set')
  const client = new Anthropic({ maxRetries: 1 })

  const candidates = await db.chatMessage.findMany({
    where: { role: 'USER', createdAt: { gte: FROM, lt: TO }, attachments: { none: {} }, thread: { OR: [{ title: null }, { NOT: { title: 'From Claude' } }] } },
    select: { id: true, threadId: true, content: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })
  const usable = candidates.filter((m) => m.content.trim().length >= 8)
  const qs = shuffled(usable.filter((m) => m.content.includes('?')))
  const rest = shuffled(usable.filter((m) => !m.content.includes('?')))
  const picked = [...qs.slice(0, Math.ceil(N / 2)), ...rest.slice(0, Math.floor(N / 2))].sort((a, b) => +a.createdAt - +b.createdAt)
  console.log(`Picked ${picked.length} of ${usable.length} November messages (${Math.min(qs.length, Math.ceil(N / 2))} questions). Catalogue: ${CATALOG}, live tail: ${TAIL}. Cap $${CAP}.`)

  mkdirSync(OUT, { recursive: true })
  const results: unknown[] = []
  let spent = 0
  let perMessage = 0.8 // a cautious first guess, replaced by the running average

  for (const [i, m] of picked.entries()) {
    if (spent + perMessage * 1.5 > CAP) { console.log(`Stopping before message ${i + 1}: $${spent.toFixed(2)} spent, cap $${CAP}.`); break }
    const rows = await db.chatMessage.findMany({
      where: { threadId: m.threadId, createdAt: { lt: m.createdAt } },
      orderBy: { createdAt: 'desc' }, take: 20,
      select: { role: true, content: true, toolCallsJson: true },
    })
    const before = rows.reverse()
    // As chatTurn builds it (files from history are not replayed: these messages have none).
    const history = before.flatMap((h): Anthropic.MessageParam[] => {
      if (h.role !== 'USER') {
        const did = actionsCarriedOut(h.toolCallsJson)
        return [{ role: 'assistant', content: stripForgedActions(h.content) }, ...(did ? [{ role: 'user' as const, content: did }] : [])]
      }
      return [{ role: 'user', content: h.content }]
    })
    const prefetch = await prefetchForMessage(m.content, { catalogue: CATALOG === 'index' })
    const base = (model: string, source: string) => runAgent({
      instruction: m.content, source, model, effort: 'high', notes: 'index', catalog: CATALOG, prefetch,
      fromAPerson: true, practice: true, chatThreadId: `cost-test-${m.id}`, liveTail: TAIL, history,
      emailOpenBudget: newEmailOpenBudget(),
    })
    const [opus, sonnet] = await Promise.all([base(CHAT_MODEL, 'cost-test-opus'), base(BACKGROUND_MODEL, 'cost-test-sonnet')])

    for (const r of [opus, sonnet]) {
      const leaked = (r.toolCalls as Array<{ status: string; isWrite: boolean; name: string }>).filter((c) => c.status === 'succeeded' && c.isWrite)
      if (leaked.length) throw new Error(`STOPPED: a write ran in practice (${leaked.map((c) => c.name).join(', ')}). Nothing further is run.`)
    }

    const context = before.slice(-4).map((h) => `${h.role === 'USER' ? 'Team member' : 'Mouse'}: ${h.content.slice(0, 600)}`).join('\n\n')
    const verdict = await judge(client, m.content, context, opus, sonnet, i % 2 === 1)
    const row = {
      n: i + 1, messageId: m.id, at: m.createdAt, message: m.content,
      opus: { text: opus.text, actions: actions(opus), stop: opus.usage.stopReason, ms: opus.usage.durationMs, requests: opus.usage.requests.length, usd: cost(opus), tokens: tokens(opus) },
      sonnet: { text: sonnet.text, actions: actions(sonnet), stop: sonnet.usage.stopReason, ms: sonnet.usage.durationMs, requests: sonnet.usage.requests.length, usd: cost(sonnet), tokens: tokens(sonnet) },
      verdict,
    }
    results.push(row)
    spent += row.opus.usd + row.sonnet.usd + verdict.usd
    perMessage = spent / (i + 1)
    console.log(`${i + 1}/${picked.length} ${verdict.better} (${verdict.difference}) opus $${row.opus.usd.toFixed(3)} ${Math.round(row.opus.ms / 1000)}s · sonnet $${row.sonnet.usd.toFixed(3)} ${Math.round(row.sonnet.ms / 1000)}s · spent $${spent.toFixed(2)}`)
    writeFileSync(join(OUT, 'sonnet-chat-replay.json'), JSON.stringify(results, null, 1))
  }

  // Summary, no business text beyond the first words of each message.
  type Row = { n: number; message: string; opus: { usd: number; ms: number; requests: number; stop: string }; sonnet: { usd: number; ms: number; requests: number; stop: string }; verdict: { opus: { score: number } | null; sonnet: { score: number } | null; better: string; difference: string; why: string } }
  const R = results as Row[]
  const sum = (f: (r: Row) => number) => R.reduce((s, r) => s + f(r), 0)
  const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0 }
  const count = (f: (r: Row) => boolean) => R.filter(f).length
  const lines = [
    `# Opus vs Sonnet chat replay — ${R.length} November messages`,
    '',
    `Spent $${spent.toFixed(2)} (judge included). Catalogue ${CATALOG}, live tail ${TAIL}.`,
    '',
    '| | Opus (today) | Sonnet |',
    '|---|---|---|',
    `| average score (1–5) | ${(sum((r) => r.verdict.opus?.score ?? 0) / R.length).toFixed(2)} | ${(sum((r) => r.verdict.sonnet?.score ?? 0) / R.length).toFixed(2)} |`,
    `| scored 4 or 5 | ${count((r) => (r.verdict.opus?.score ?? 0) >= 4)} | ${count((r) => (r.verdict.sonnet?.score ?? 0) >= 4)} |`,
    `| scored 2 or lower | ${count((r) => (r.verdict.opus?.score ?? 5) <= 2)} | ${count((r) => (r.verdict.sonnet?.score ?? 5) <= 2)} |`,
    `| judged better | ${count((r) => r.verdict.better === 'opus')} | ${count((r) => r.verdict.better === 'sonnet')} |`,
    `| cost per reply (this run) | $${(sum((r) => r.opus.usd) / R.length).toFixed(3)} | $${(sum((r) => r.sonnet.usd) / R.length).toFixed(3)} |`,
    `| median seconds | ${Math.round(med(R.map((r) => r.opus.ms)) / 1000)} | ${Math.round(med(R.map((r) => r.sonnet.ms)) / 1000)} |`,
    `| requests per reply | ${(sum((r) => r.opus.requests) / R.length).toFixed(1)} | ${(sum((r) => r.sonnet.requests) / R.length).toFixed(1)} |`,
    `| did not finish | ${count((r) => r.opus.stop !== 'complete')} | ${count((r) => r.sonnet.stop !== 'complete')} |`,
    '',
    `Same: ${count((r) => r.verdict.better === 'same')}. Differences judged major: ${count((r) => r.verdict.difference === 'major')}.`,
    '',
    '| # | message (start) | better | diff | opus | sonnet | why |',
    '|---|---|---|---|---|---|---|',
    ...R.map((r) => `| ${r.n} | ${r.message.replace(/\s+/g, ' ').slice(0, 60).replace(/\|/g, '/')} | ${r.verdict.better} | ${r.verdict.difference} | ${r.verdict.opus?.score ?? '?'} | ${r.verdict.sonnet?.score ?? '?'} | ${String(r.verdict.why ?? '').replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 220)} |`),
  ]
  writeFileSync(join(OUT, 'sonnet-chat-replay.md'), lines.join('\n'))
  console.log('\n' + lines.join('\n'))
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1) })
