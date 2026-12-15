/**
 * Writes docs/CAPABILITY-MATRIX.md from the code itself (15 Dec 2026): every
 * Mouse capability, the MCP tool or operation that reaches it, the scope it
 * needs, its input fields, what it returns, what it touches outside the
 * database, and how it is undone. Generated, so it cannot drift from what an
 * agent actually gets. Run: npx tsx scripts/capability-matrix.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'

process.env.DATABASE_URL ??= 'postgresql://matrix@127.0.0.1:1/none'

type Prop = { type?: string; enum?: string[]; description?: string; items?: { properties?: Record<string, Prop>; required?: string[] } }
type Schema = { properties?: Record<string, Prop>; required?: string[] }

const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
const firstSentence = (s: string) => { const m = s.replace(/\s+/g, ' ').trim().match(/^(.{20,260}?[.!?])(\s|$)/); return m ? m[1] : s.slice(0, 240) }

function fields(schema: Schema | undefined): string {
  if (!schema?.properties) return '(none)'
  const req = new Set(schema.required ?? [])
  return Object.entries(schema.properties).map(([k, p]) => {
    let t = p.enum ? p.enum.join('/') : p.type ?? 'any'
    if (p.type === 'array' && p.items?.properties) t = `[{${Object.keys(p.items.properties).map((x) => (p.items!.required ?? []).includes(x) ? `${x}*` : x).join(', ')}}]`
    return `\`${k}${req.has(k) ? '*' : ''}\` ${t}`
  }).join(', ')
}

/** What a tool's own code reaches beyond the database, read from its source. */
function touches(src: string, tool: string): string {
  const start = src.indexOf(`\n  ${tool}: {`)
  const next = src.slice(start + 5).search(/\n  [a-z_]+: \{\n/)
  const seg = src.slice(start, next < 0 ? undefined : start + 5 + next)
  const out: string[] = []
  if (/shopify|Shopify/.test(seg)) out.push('Shopify')
  if (/sendEmail|send-email|po-send|resend|sendPurchaseOrder|emailInvoice|mailTo/i.test(seg)) out.push('email')
  if (/calendar/i.test(seg) && /google|gcal|calendarEvent/i.test(seg)) out.push('calendar')
  if (/hand_to_muse|send_back_to_muse|researchTask/.test(seg)) out.push('research task for the outside researcher')
  return out.length ? out.join(', ') : 'database only'
}

async function main() {
  const [{ TOOLS }, { TOOL_KINDS }, { MOUSE_EXPOSURE }, write, { SUMMARIES }, { ENTITY_RULES }, { AGENT_TOOLS }] = await Promise.all([
    import('@/lib/mouse/tools'), import('@/lib/mouse/tool-kinds'), import('@/lib/core/mouse-ops'), import('@/lib/core/write'),
    import('@/lib/core/summaries'), import('@/lib/core/entities'), import('@/lib/core/mcp-tools'),
  ])
  const src = readFileSync(new URL('../lib/mouse/tools.ts', import.meta.url), 'utf8')
  const schemas = await write.operationSchemas() as Record<string, Schema>
  const POKE = ['read', 'contacts', 'pii', 'correspondence', 'chats', 'system', 'write', 'apply', 'send']
  const L: string[] = []
  const p = (s = '') => L.push(s)

  p('# Studio Mouse: capability matrix for agents')
  p()
  p(`Generated from the code by \`scripts/capability-matrix.ts\` on ${new Date().toISOString().slice(0, 10)}. Every capability Studio Mouse has, and how any agent client with a key reaches it. Nothing here names an agent: a client with the same scopes gets the same capabilities.`)
  p()
  const ops = Object.entries(MOUSE_EXPOSURE).filter(([, e]) => e.as === 'operation').length
  const looks = Object.entries(MOUSE_EXPOSURE).filter(([, e]) => e.as === 'lookup').length
  const held = Object.entries(MOUSE_EXPOSURE).filter(([, e]) => e.as === 'not_exposed')
  p(`**Coverage:** Mouse has ${Object.keys(TOOLS).length} tools. ${ops} are write operations, ${looks} are look-ups, ${held.length} are held back. A test (\`tests/agent-ops.test.ts\`) fails if a new Mouse tool is added without being exposed here or given a written reason.`)
  p()
  p('## How to call')
  p()
  p('| Kind | MCP tool | REST | Scope |')
  p('|---|---|---|---|')
  p('| Read any table | `describe_schema`, `query_records`, `get_record`, `changes_since` | `GET /api/v1/schema`, `/entities/{entity}[/{id}]`, `/export/{entity}`, `/changes` | the table\'s scope (below) |')
  p('| Calculated views | `summary` | `GET /api/v1/summaries/{name}` | read |')
  p('| Mouse\'s look-ups | `mouse_lookup` | `POST /api/v1/lookups` | as listed per look-up |')
  p('| Make a change | `make_change` | `POST /api/v1/writes` | write (+ apply to apply at once, + send for outward) |')
  p('| Check a change | `check_change` | `GET /api/v1/writes/{id}` | write |')
  p('| List operations and look-ups, with schemas | `list_operations` | `GET /api/v1/operations` | any |')
  p('| Documents (PO as the vendor reads it, PDF; kept files) | `get_document` | `GET /api/v1/purchase-orders/{n}`, `/purchase-orders/{n}/document`, `/files/{id}` | read |')
  p('| Conversations with Mouse | `search_chat_history`, `get_chat_thread`, `list_recent_chat_threads` | `GET /api/v1/chat-history/…` | chats |')
  p('| Research tasks | `list_research_tasks`, `get_research_task` + operations | `GET /api/v1/research…` | read, write |')
  p()
  p('**Every write** carries an `idempotency_key` (the same key returns the first result and never makes a second record), a `reason`, optionally a `source_ref`, `expected_version` for a change to an existing record (a stale one is refused with the record as it is now, nothing written), `dry_run`, and `approval` `{ by, words, at? }`: who on the team said to and their words. With approval the change runs as that person, so Mouse shows it as theirs. Every request is a `WriteRequest` row (the audit log), shown on the Agent changes page, where a person can undo what has an undo.')
  p()
  p('**Gates for a key with `write` + `apply`:** every operation applies at once. **Outward** operations (they send, reach a customer\'s order, refund, or delete for good) apply at once only with the `send` scope too and an `approval`; without `send` they wait on the Agent changes page for a person\'s tap. A key with `write` alone proposes everything except the always-apply records (notes, to-dos, questions, purchase records, research).')
  p()
  p('**Errors:** `400 invalid_input / reason / idempotency_key / expected_version / approval / approval_required`, `403 scope`, `404 not_found / unknown_operation / unknown_lookup`, `409 stale / idempotency_conflict`, `422` Mouse\'s tool refused (the `result.error` says why; a refusal writes nothing). A Mouse tool makes its changes in the order its own code does; where one tool makes several writes they are not one transaction unless that tool says so, which is the same as in a chat with Mouse.')
  p()

  p('## Write operations (every Mouse tool that changes something)')
  p()
  p('Output for every operation: `{ write_id, operation, status, gate, message, result, record, audit }`, where `result` is Mouse\'s tool result as Mouse sees it (for `create_purchase_order`: `poNumber`, `status`, `totalDollars`, `lines`, `document`, what was carried over).')
  p()
  p('| Operation | What it does | Gate for Poke | Outward when | Touches | Input (* required) | Undo |')
  p('|---|---|---|---|---|---|---|')
  const opNames = Object.keys(write.OPERATIONS).sort()
  for (const name of opNames) {
    const o = write.OPERATIONS[name]
    const e = MOUSE_EXPOSURE[name]
    const desc = o.tool ? String(TOOLS[o.tool]?.def.description ?? '') : o.summary
    const outward = e?.as === 'operation' && e.outward ? (e.outward === true ? 'always' : name === 'update_purchase_order' ? 'status SENT' : 'confirmed: true') : '—'
    const gate = write.gateFor(o, POKE, {}) === 'APPLY' ? (outward === '—' ? 'applies' : 'applies with approval') : 'waits for a person'
    const undo = o.undoText ?? (o.undo ? 'Undo on the Agent changes page.' : 'No automatic undo: change it back with another operation.')
    p(`| \`${name}\` | ${esc(firstSentence(desc))} | ${gate} | ${outward} | ${o.tool ? touches(src, o.tool) : 'database only'} | ${esc(fields(schemas[name]))} | ${esc(undo)} |`)
  }
  p()

  p('## Look-ups (Mouse\'s own, change nothing)')
  p()
  p('Output: `{ lookup, result }`, `result` being exactly what Mouse gets.')
  p()
  p('| Look-up | What it does | Scopes | Touches | Input (* required) |')
  p('|---|---|---|---|---|')
  for (const [name, e] of Object.entries(MOUSE_EXPOSURE).sort()) {
    if (e.as !== 'lookup') continue
    p(`| \`${name}\` | ${esc(firstSentence(String(TOOLS[name].def.description ?? '')))} | ${e.scopes.join(' + ')} | ${touches(src, name)} | ${esc(fields(TOOLS[name].def.input_schema as Schema))} |`)
  }
  p()

  p('## Calculated views')
  p()
  p('| Summary | What it returns | Parameters |')
  p('|---|---|---|')
  for (const [name, s] of Object.entries(SUMMARIES)) p(`| \`${name}\` | ${esc(firstSentence(s.description))} | ${Object.keys(s.params).join(', ') || '—'} |`)
  p()

  p('## Tables (read with query_records / get_record / changes_since)')
  p()
  p('Every field of every table below is readable with the scope shown; contact fields need `contacts` or `pii`. Fields never returned on any scope: secrets and raw file bytes (files come through `get_document`).')
  p()
  const byScope: Record<string, string[]> = {}
  for (const [m, r] of Object.entries(ENTITY_RULES)) (byScope[r.scope] ??= []).push(m)
  p('| Scope | Tables |')
  p('|---|---|')
  for (const [s, ms] of Object.entries(byScope).sort()) p(`| ${s === 'never' ? '**none** (never readable)' : `\`${s}\``} | ${ms.sort().join(', ')} |`)
  p()

  p('## MCP tools for a client key')
  p()
  for (const t of AGENT_TOOLS) p(`- \`${t.name}\`: ${esc(firstSentence(t.description))}`)
  p()

  p('## Not exposed, and why')
  p()
  for (const [name, e] of held) p(`- \`${name}\`: ${(e as { reason: string }).reason}`)
  p('- **Sending a reply to a customer\'s support email.** Mouse has no tool for it either. Customer mail is the least trusted input there is (CLAUDE.md §4): a reply goes only when Brandon, Cleo or Jane taps Send on the Support page, and the tap is what applies a cancel or refund. Support cases, their drafted replies and their status are readable (`SupportCase`, `pii` scope).')
  p('- **Raw SQL, a database connection string, or a direct table write.** By design (Brandon, 13 Dec 2026): every agent reads and writes through this one service layer, so every check Mouse makes holds.')
  p('- **`tell_mouse` and `tell_claude_code`.** They exist for a person\'s own Claude chat. An agent with a key does what they do directly: anything Mouse can do is an operation, and a bug goes in with `note_problem`.')
  p('- **QuickBooks invoices and payments.** Mouse cannot see them either (Brandon, 6 Nov 2026: no direct QuickBooks connection). P&L figures Mouse records are readable (`FinancialSnapshot`); `record_financials` records new ones.')
  p('- **A PO\'s balance as paid.** Mouse has no such field: the deposit is recorded (`update_purchase_order` `depositPaidAt`), the balance is the PO total less the deposit (`get_document` gives both), and a balance payment is recorded as a note on the PO (`add_note`).')
  p('- **Keys, sign-in grants, the QuickBooks connection row.** Credentials, never readable on any scope.')
  p()
  p(`Tools by Mouse's own kind: ${Object.entries(Object.values(TOOL_KINDS).reduce<Record<string, number>>((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {})).map(([k, n]) => `${k} ${n}`).join(', ')}.`)

  writeFileSync(new URL('../docs/CAPABILITY-MATRIX.md', import.meta.url), L.join('\n') + '\n')
  console.log(`docs/CAPABILITY-MATRIX.md: ${opNames.length} operations, ${looks} look-ups, ${held.length} held back`)
  process.exit(0)
}

main().catch((e) => { console.error(e); process.exit(1) })
