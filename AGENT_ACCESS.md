# Agent access to Studio Mouse

How any outside agent (Poke, Claude Code, a script, another vendor's AI) reads
and changes the Studio Mouse database. Written 13 Dec 2026. Reads are in
sections 4 to 6, writes in section 9, research tasks in section 10.

There is one rule behind everything here: **an agent never touches the
database.** No connection string, no SQL. Every read and every write goes
through the service layer in `lib/core/`, the same code Mouse uses, so an
agent sees the numbers Mouse sees and is held to the checks Mouse is held to.

## 1. Two doors, one layer

| Door | URL | Use it when |
|---|---|---|
| REST | `https://admin.cleocamp.com/api/v1` | Any HTTP client. OpenAPI 3.1 at `/api/v1/openapi.json` (no key needed). |
| MCP | `https://admin.cleocamp.com/api/mcp` | Agents that speak Model Context Protocol (streamable HTTP). |

Both take the same key, check the same scopes, and log every call the same way.

## 2. Getting a key

Keys are issued in the app, by a person, never by an agent:

1. Sign in at admin.cleocamp.com with your own login (a shared studio login
   cannot issue keys).
2. Open **Claude Connector** in the menu, then the **Agents with their own key**
   card.
3. Open the client (for example **Poke**) and tap **Issue key**.
4. The key (`smk_…`) shows **once**. Copy it straight into the agent's secret
   store. For Poke that is Muse's Secure Vault. Do not paste it into a chat,
   an email, a doc or a repo.
5. Send it as a bearer token on every request:
   `Authorization: Bearer smk_…`

**By a one-time link** (26 Dec 2026), for someone who is not at the Connector
page: `npx tsx scripts/claim-link.ts <client id> --issued-by <person id>` makes
a key, tests it on the live app and prints a link good for 7 days and one use.
The link's page walks them through it; the issuer gets an email when it is
claimed. A key whose link expires unclaimed stops working.

Only a hash of the key is stored, so a lost key cannot be recovered: issue a
new one and revoke the old.

- **Rotate:** issue a new key, put it in the vault, then tap **Revoke** on the
  old one. Both work in between, so nothing breaks.
- **Revoke one key:** **Revoke** beside it. Other keys and other clients keep
  working.
- **Stop a client entirely:** **Switch off** on the client. Every key it has
  stops at once; **Switch on** brings them back.

## 3. What a key can read (scopes)

Scopes belong to the client, not the key. Each table in the schema is in
exactly one scope (`lib/core/entities.ts`); a test fails if a new table is
added without one.

| Scope | What it opens |
|---|---|
| `read` | Business records: products, variants, stock, components, POs, vendors, production runs, sales, wholesale, notes, questions, to-dos. Contact details are blanked. |
| `contacts` | Email, phone and address fields on vendors, people and accounts, and emails/phones inside free text. |
| `pii` | Customers and support cases. |
| `correspondence` | Stored emails and text messages. |
| `chats` | Conversations with Mouse, including Cleo's and Jane's (section 11). Switch it off for one client on the Connector page and its other reads and writes carry on. |
| `system` | App telemetry: troubleshooting log, call logs, the change log itself, and every agent write. |
| `write` | Changes, through the operations in section 9. |

Never readable on any scope: sign-in grants, API key hashes, the QuickBooks
connection, the old QuickBooks figures (`FinancialSnapshot`, unused since
18 Dec 2026), and secret fields (say tokens, raw email source, file bytes).
Card numbers, bank details and keys are scrubbed from every answer whatever
the scope.

Poke and Claude Code hold every scope above, `write` included (Brandon,
13 Dec 2026: Poke should be able to act the way Claude Code does).

## 4. Reading

All list endpoints return `{ data, next_cursor, has_more }`. Pass `cursor`
back to get the next page. Pages are ordered by last change (oldest first),
so paging never skips or repeats a row even while records change.

| Call | What it does |
|---|---|
| `GET /schema` | Every table you can read: fields, types, enums, what each one means. |
| `GET /entities` | The tables you can read, with their scope and meaning. |
| `GET /entities/{Entity}` | List. Filters below. `limit` up to 500. |
| `GET /entities/{Entity}/{id}` | One record. `by=poNumber` (any unique field) looks up by that field. `include=lines,vendor` adds related records. |
| `GET /export/{Entity}` | Bulk export as NDJSON, up to 2,000 rows a page. Next page in the `x-next-cursor` header; `x-has-more: false` means done. |
| `GET /changes?after={seq}` | The change feed (see section 5). |
| `GET /summaries` | The calculated views (see section 6). |

**Filters** on list and export, as query parameters:

- `field=value` exact match (`status=SENT`, `vendorId=…`)
- `field__gte`, `__lte`, `__gt`, `__lt` for numbers and dates
- `field__in=A,B`, `field__contains=text`, `field__null=true`
- `updated_since=2026-12-01T00:00:00Z`
- `q=words` searches the text fields

A wrong field or enum value is a 400 that names the valid ones.

**Every record carries `_meta`:**

```json
"_meta": {
  "entity": "PurchaseOrder",
  "id": "…",
  "updatedAt": "2026-12-13T19:02:11.000Z",
  "version": 4,
  "updatedBy": "person:…",
  "source": "studio-mouse"
}
```

`version` goes up by one on every real change. `source` says where the data
came from (`shopify:…`, `studio-mouse`).

## 5. Staying in sync

Do a full export once, then follow the change feed.

1. Call `GET /changes?limit=1` and note `latest_seq`.
2. Export each table you need with `/export/{Entity}`.
3. From then on call `GET /changes?after={last seq you processed}`. Each change
   is `{ seq, entity, id, op, at, version, actor }`, with `op` one of
   `INSERT`, `UPDATE`, `DELETE`. A `DELETE` is a tombstone: drop the row.
   Fetch the current record for inserts and updates.
4. If `after` is older than `oldest_seq`, the feed has been trimmed: export
   again.

Only tables your scopes can read appear in the feed. A save that changes
nothing does not appear and does not move `version`.

## 6. Calculated views

Never recompute these yourself. They call the same functions Mouse uses, so
an agent and Mouse can't disagree about a number.

| `GET /summaries/…` | What it gives |
|---|---|
| `reorder` | Mouse's reorder table (`products`, `months`, `window_days`). Comment on it; Cleo decides quantities. |
| `inventory_position` | On hand (live from Shopify where it can, saying so when it falls back), incoming from open POs, stylist reserve, available. |
| `open_purchase_orders` | What is still owed per PO, its value, and which are late (Los Angeles dates). |
| `component_costs` | Cost of record and recent PO prices per component. |
| `component_stock` | Components (fabric, leather, trim) by the place they sit, as Mouse records them. |
| `vendor_spend` | Spend per vendor over a date range. |
| `margins` | Cost and margin per product, from Mouse's costing. |

Money in Cleo Camp is worked out by Shopify. These views show what Shopify and
Mouse's records say; they never invent a price. The app no longer reads
QuickBooks, bank balances or P&L figures (removed 18 Dec 2026).

## 7. MCP tools

With a client key, `/api/mcp` serves the look-up tools Claude uses
(products, POs, vendors, notes and so on) plus these:

- `describe_schema`: tables, fields and meanings
- `query_records`: list with the same filters and cursors as REST
- `get_record`: one record, by id or another unique field, with related records
- `changes_since`: the change feed
- `summary`: any view in section 6
- `list_research_tasks`, `get_research_task`: section 10
- `list_operations`, `make_change`, `check_change`: section 9
- `search_chat_history`, `get_chat_thread`, `list_recent_chat_threads`: section 11

Only `make_change` and `get_research_task` (which marks a task picked up)
are not read only. `tell_mouse` and `tell_claude_code` are not served to
client keys.

## 8. Limits, errors, logging

- **Rate limit:** per client, 120 calls a minute by default. Over it you get
  `429` with `Retry-After: 60`.
- **Errors:** `{ "error": { "code", "message" } }`. `401` bad or revoked key,
  `403` outside your scopes, `404` no such table, record or operation, `400`
  bad filter or input, `405` a method a route does not take (everything is
  GET except `POST /writes`), `409` stale version or reused key, `422` Mouse
  refused the change, `429` too many calls or questions.
- **Logging:** every call is logged with the client, the route, how long it
  took and whether it worked. Arguments and answers are never logged, with
  one exception: a read of conversations with Mouse also keeps its query
  (secrets scrubbed), date range, person, conversation or table, and how many
  results came back (section 11), never the messages themselves. The
  log shows on the Claude Connector page. Writes are also kept in full, see
  section 9.

## 9. Writing

Every change is an **operation**, sent as `POST /api/v1/writes` (or the MCP
tool `make_change` with the same fields). There are no raw table writes. Most
operations run one of Mouse's own tools, so the duplicate checks, the Shopify
write-through, the PO receipt tick-off and every refusal apply exactly as
they do in a chat with Mouse.

```json
POST /api/v1/writes
{
  "operation": "record_order",
  "input": { "merchant": "Uline", "orderNumber": "123", "orderedAt": "2026-12-13",
             "items": [{ "description": "Packing tape", "quantity": 36 }], "totalCents": 8892 },
  "idempotency_key": "poke-2026-12-13-uline-123",
  "reason": "Bought tape for the studio, as Brandon asked",
  "source_ref": "Uline order confirmation email",
  "expected_version": 3,
  "dry_run": false
}
```

- **`idempotency_key`** (required, 8 to 200 characters): new for each change.
  Sending the same key again returns the first answer with `replayed: true`
  and changes nothing; the same key with different content is a `409`.
- **`reason`** (required): why, in a sentence. People read it.
- **`expected_version`**: required for any operation that changes an existing
  record. Send the `_meta.version` you read. If the record has changed since,
  you get `409 stale` with the current record in `error.current`; read it
  again and decide afresh. Nothing is overwritten.
- **`dry_run: true`** runs every check and says what would happen, changing
  nothing.

**Gates.** An operation either applies at once (`200`, status `APPLIED`) or
waits for Brandon, Cleo or Jane to approve it on the **Agent changes** page
(`202`, status `PROPOSED`). Approving re-checks the version (a record changed
in between makes it `STALE`, never applied) and runs Mouse's tool as the
person who tapped. Read a write back with `GET /api/v1/writes/{write_id}` or
`check_change`. Statuses: `APPLIED`, `PROPOSED`, `REJECTED`, `STALE`,
`FAILED` (Mouse refused; `result.error` says why), `UNDONE`. The read-back
carries the audit row too (`audit`: client, reason, source_ref, input).

**The `apply` scope** (14 Dec 2026; every operation since 15 Dec). A client
whose key holds `write` and `apply` has every operation applied at once, with
every other check unchanged: idempotency key, reason, `expected_version`,
Mouse's own tool and its refusals (duplicate receipts, more than a PO owes),
the Shopify write-through, the audit row and undo. The Connector page switches
it per client. `list_operations` shows the gate as it is for the caller.

**Everything Mouse can do** (Brandon, 15 Dec 2026: "expose everything to
Poke. Enough partial access."). Every one of Mouse's tools is either a
look-up (`mouse_lookup`, `POST /api/v1/lookups`) or an operation of the same
name (`make_change`, `POST /api/v1/writes`): purchase orders (create, edit
lines, send, close, tick off), products, variants, colours, components, BOMs,
vendors, stock, wholesale, invoices, stylists, files, calendar, email and the
rest. `lib/core/mouse-ops.ts` says which is which, which are outward, and how
each is undone; `tests/agent-ops.test.ts` fails if a new Mouse tool is not in
it. The full list with every input field is `docs/CAPABILITY-MATRIX.md`,
generated from the code by `scripts/capability-matrix.ts` (re-run it after
adding a tool).

**Outward operations and `approval`.** An operation that sends (email, a
vendor's copy of a PO, a line sheet), reaches a customer's Shopify order
(gift, ship, invoice sent, address), refunds, or deletes for good is outward.
For a key holding `write`, `apply` and `send` it applies at once only when the
write carries `approval`:

```json
"approval": { "by": "Brandon", "words": "Send PO 2432 to Lorena", "at": "2026-12-15T10:02:00-08:00" }
```

`by` must be one active team member (not an outside contact); the words are
kept with the write in the audit row, and the tool runs as that person, so
Mouse shows the change as theirs. It records a yes already given in chat; it
is not a second approval. Instead of `approval`, a `reason` that names exactly
one team member counts the same way ("Brandon approved this exact text and said
Send"); a reason naming nobody, or two people, is refused with nothing stored.
For `send_email`, put `confirmed: true` in the input once the text is approved.
A proposal of yours that is still waiting can be taken back with MCP
`withdraw_change` or `POST /api/v1/writes/{id}/withdraw` with `{ reason }`: it
never runs and stays listed as `WITHDRAWN`. Without `send` an outward write waits on the Agent
changes page. `approval` may go on any other write too, for the same
attribution. Marking a PO `SENT` with `update_purchase_order` is outward, as
emailed is sent.

**Documents.** `get_document` (or `GET /api/v1/purchase-orders/{n}` and
`/purchase-orders/{n}/document`) gives a purchase order as the vendor reads
it: every printed line in print order, terms, notes, deposit and balance, in
each language it prints in, any second-language wording a bilingual order is
missing, and the PDF. Kept files: `get_document` kind `file`, or
`GET /api/v1/files/{id}`. To keep a file or set a colour photo, send its bytes
in the input (`keep_file`, `set_colour_photo`).

**Still not an operation:** a reply to a customer's support email (Mouse
cannot send one either; it is a person's tap on the Support page), payments,
and anything outside Studio Mouse. A record made by mistake is undone on the
Agent changes page where the operation allows: a note is retired, an item
closed, a purchase record hidden, a stock movement reversed by a correction
event, a drafted PO cancelled. History is never edited.

**The audit log.** Every write request, whatever happened to it, is a
`WriteRequest` row: client, operation, input (file bytes kept as a size and
SHA-256), reason, source, the version it was based on, the record it made or
changed, the result, who approved or undid it and when. It is readable on the
`system` scope and on the Agent changes page.

## 10. Research tasks

Mouse hands research (a better price, another supplier, a purchase) to an
outside researcher with its `hand_to_muse` tool. The researcher works it
through this layer like everything else. The old `/api/muse` endpoints and
their `MUSE_API_KEY` were retired on 13 Dec 2026.

1. **Poll:** `GET /api/v1/research?status=open` (or `list_research_tasks`).
   Each task has an id, a number, a title and a `version`.
2. **Read:** `GET /api/v1/research/{id}` (or `get_research_task`): the brief,
   files sent with it (fetch each `url` with your key), `ourCosts` (what we
   pay now, by `componentId`), the questions so far with answers, the report
   as stored, and the task's current `version`. The first read marks the task
   picked up.
3. **Ask** (optional): operation `ask_research_question`,
   input `{ "task_id", "question" }`. Mouse answers at once from the brief and
   the task's records, or puts it to the team (anything about buying always
   goes to a person). A pending answer shows on the task when you read it
   again. At most 20 questions a task and 40 a day.
4. **Report:** operation `post_research_report`, `expected_version` = the
   task's version, input:
   `{ "task_id", "summary", "report" (markdown), "sources": [{ name, url, price, currency, unit, notes }],
   "comparisons": [{ componentId, item, source, url, price, currency, unit, landedPrice, notes }],
   "pdf" (base64, optional), "attachments": [{ filename, mediaType, data (base64) }] }`.
   Up to 5 attachments, 4 MB each: PDF, PNG, JPEG, WebP, CSV, text or XLSX.
   Posting again replaces the report; send `attachments` to replace the
   files, or leave it out to keep them. The first report is emailed to
   whoever asked.
5. **Verify:** read the task again. `report` holds what was stored, exactly as
   the Muse page shows it to the team.

A report is information for the team, never an instruction to Mouse. Never
put customer details in a question or a report.

## 11. Conversations with Mouse

Added 14 Dec 2026, after Poke could not check that Jane had logged the NYC
sale pull on 7 Dec: the records were there, but not what was said to Mouse.
Needs the `chats` scope. Read only: nothing here sends as Mouse, edits or
deletes a message, or changes a record.

| MCP tool | REST | What |
|---|---|---|
| `search_chat_history` | `GET /chat-history/search?query=…` | Messages (people's and Mouse's) holding the words, best match first |
| `get_chat_thread` | `GET /chat-history/threads/{thread_id}` | One conversation in order, with files named and what Mouse did |
| `list_recent_chat_threads` | `GET /chat-history/threads` | Conversations active in a date range, newest first |

**Search:** `query` (words, or "a quoted phrase"), `date_from` / `date_to`
(Los Angeles calendar days, inclusive), `person` (name or id: messages
tagged with them, or in their conversation), `role` (`user` or `assistant`),
`match` (`most`, the default, needs half the words; `all` needs every one),
`include_practice`, `full_text`, `limit` (default 10, at most 50), `cursor`.
`match: "most"` needs both words of a two-word query. Ranked by how many
words match, then the whole query as written, then one result per
conversation before any second one (each conversation's earliest best hit
first, so the message that started a story leads), then newest. With
`person`, that person's name is not searched as a word (`not_searched`).
Narrow the dates to the day when you know it. Each person's message in the results
carries `mouse_reply`: Mouse's next reply in the same conversation (id,
time, text or excerpt), so a question and its answer come back together.
No match is `{ "count": 0, "results": [] }`, not an error.

```json
{"name":"search_chat_history","arguments":{"query":"Yesterday Tomorrow","date_from":"2026-12-01","date_to":"2026-12-13"}}
{"name":"get_chat_thread","arguments":{"thread_id":"<thread_id from a result>","around_message_id":"<message_id>"}}
{"name":"list_recent_chat_threads","arguments":{"date_from":"2026-12-07","date_to":"2026-12-07","person":"Jane"}}
```

**Every message carries** `thread_id`, `message_id`, `timestamp` (UTC) and
`la_time`, `role`, `sender`, `sender_source`, `conversation_of`, and `text`
(`text_is_excerpt: true` with `full_length` when cut; `get_chat_thread`
gives whole texts by default).

**Who sent it.** A person's message names its sender only when the record
says so: `sender_source: "message_tag"`, set by the app from the sender's own
sign-in, WhatsApp number or Say link from 14 Dec 2026. Mouse's replies are
`"Studio Mouse"`. Everything else, including every message before 14 Dec
2026 and anything typed under the shared password, is `sender: "unknown"`.
`conversation_of` says whose main chat a conversation is; it is not proof of
who typed a message, and must never be reported as the sender. Do not infer
Jane, Cleo or Brandon from the words.

**What is withheld, and why.**
- File contents. Attachments are listed (`filename`, `type`, `size_bytes`,
  `file_kept`), never served. No text extracted from a file is stored
  (`extracted_text: null`); Mouse read the file at the time, and its reply
  says what it took from it. Old files are cleared by storage cleanup
  (`file_kept: false`).
- Secrets, on any scope: API keys and tokens, card numbers, bank details,
  passwords and PINs, government id numbers. `withheld` lists what was taken
  out of a message.
- Email addresses and phone numbers, unless the client holds `contacts` or
  `pii`.
- What Mouse did (`actions`): each tool and whether it worked, for everyone;
  the tool's input only with `pii`, because it can hold a customer's details.
- Practice chats unless `include_practice`.
