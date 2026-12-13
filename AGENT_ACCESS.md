# Agent access to Studio Mouse

How any outside agent (Poke, Claude Code, a script, another vendor's AI) reads
the Studio Mouse database. Written 13 Dec 2026. Phase 1 is **read only**;
writes come in Phase 2 and are described at the end so nobody builds around
their absence.

There is one rule behind everything here: **an agent never touches the
database.** No connection string, no SQL. Every read goes through the service
layer in `lib/core/`, the same code Mouse uses, so an agent sees the numbers
Mouse sees, worked out the same way.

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
| `chats` | Conversations with Mouse, including Cleo's and Jane's. |
| `system` | App telemetry: troubleshooting log, call logs, the change log itself. |

Never readable on any scope: sign-in grants, API key hashes, the QuickBooks
connection, and secret fields (say tokens, raw email source, file bytes).
Card numbers, bank details and keys are scrubbed from every answer whatever
the scope.

Poke and Claude Code hold every scope above (Brandon, 13 Dec 2026: Poke should
be able to act the way Claude Code does).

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
came from (`shopify:…`, `quickbooks`, `studio-mouse`).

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
| `cash_inputs` | Latest bank snapshot, open PO commitments, unpaid wholesale. |

Money in Cleo Camp is worked out by Shopify and QuickBooks. These views show
what those systems and Mouse's records say; they never invent a price.

## 7. MCP tools

With a client key, `/api/mcp` serves the look-up tools Claude uses
(products, POs, vendors, notes and so on) plus five general ones:

- `describe_schema`: tables, fields and meanings
- `query_records`: list with the same filters and cursors as REST
- `get_record`: one record, by id or another unique field, with related records
- `changes_since`: the change feed
- `summary`: any view in section 6

Every tool is marked read only. `tell_mouse` and `tell_claude_code` are not
served to client keys.

## 8. Limits, errors, logging

- **Rate limit:** per client, 120 calls a minute by default. Over it you get
  `429` with `Retry-After: 60`.
- **Errors:** `{ "error": { "code", "message" } }`. `401` bad or revoked key,
  `403` outside your scopes, `404` no such table or record, `400` bad filter,
  `405` anything but GET (Phase 1 is read only).
- **Logging:** every call is logged with the client, the route, how long it
  took and whether it worked. Arguments and answers are never logged. The
  log shows on the Claude Connector page.

## 9. What comes next (Phase 2)

Writes, approved by Brandon on 13 Dec 2026, will go through the same layer:
typed actions (not raw table writes) with idempotency keys, the record's
`version` for optimistic concurrency, a dry run, soft delete only, a full
audit log with the client as actor, and the same validation the app's own
screens use. Anything that sends, invoices or moves money, including support
replies, stays a draft until a person taps it in the app, exactly as it does
for Mouse today.
