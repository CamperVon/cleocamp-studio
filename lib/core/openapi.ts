import { DICTIONARY, ruleFor } from '@/lib/core/entities'
import { SUMMARIES } from '@/lib/core/summaries'

/**
 * The OpenAPI 3.1 document for /api/v1, built from the same registry the
 * routes use, so it cannot drift from them. Served without a key at
 * /api/v1/openapi.json: it names the tables and how to ask, and holds no data.
 */
export function openApiSpec(origin: string) {
  const entities = DICTIONARY.models.filter((m) => ruleFor(m.name).scope !== 'never').map((m) => m.name)
  const err = { $ref: '#/components/responses/Error' }
  const errors = { 400: err, 401: err, 403: err, 404: err, 429: err }
  const q = (name: string, description: string, schema: object = { type: 'string' }) => ({ name, in: 'query', required: false, description, schema })
  const entityParam = { name: 'entity', in: 'path', required: true, description: 'A table name from /schema, any case.', schema: { type: 'string', enum: entities } }
  const listParams = [
    q('limit', 'Rows per page (1–500, default 100; export: up to 2000).', { type: 'integer' }),
    q('cursor', 'next_cursor from the previous page.'),
    q('updated_since', 'Only rows changed at or after this time (ISO 8601).', { type: 'string', format: 'date-time' }),
    q('q', 'Words that must each appear in some text field (any case).'),
    q('{field}', 'Any field: equals. Add __gte, __lte, __gt, __lt, __in (comma list), __contains (text) or __null (true/false), e.g. status__in=SENT,PARTIALLY_RECEIVED.'),
  ]
  return {
    openapi: '3.1.0',
    info: {
      title: 'Studio Mouse API',
      version: '1.0.0',
      description:
        'Read access to Cleo Camp\'s operating records for any client: agents, scripts, other apps. Same rules for every client. ' +
        'Auth: "Authorization: Bearer smk_…", a key issued per client on the Connector page. Scopes decide which tables a key can read. ' +
        'Every record carries _meta: id, updatedAt, version, updatedBy and source. Keep a copy in sync by exporting each table, then ' +
        'polling /changes from the last seq you saw. See AGENT_ACCESS.md in the repository.',
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ bearer: [] }],
    paths: {
      '/': { get: { summary: 'Who you are, your scopes, and links', responses: { 200: { description: 'Index' }, ...errors } } },
      '/chat-history/search': {
        get: {
          summary: 'Search conversations with Mouse (needs the chats scope). Best match first; each result has thread_id, message_id, timestamp, role, sender ("unknown" when the message was not tagged) and the text or a marked excerpt.',
          parameters: [
            q('query', 'Words to find; "quoted phrases" count as one.'), q('date_from', 'First Los Angeles day, YYYY-MM-DD.'), q('date_to', 'Last Los Angeles day, inclusive.'),
            q('person', 'A person\'s name or id.'), q('role', 'user or assistant.'), q('match', 'most (default, half the words) or all.'),
            q('include_practice', 'true to include practice chats.'), q('full_text', 'true for whole texts.'), q('limit', '1–50, default 10.', { type: 'integer' }), q('cursor', 'next_cursor from the same search.'),
          ],
          responses: { 200: { description: 'Matches' }, ...errors },
        },
      },
      '/chat-history/threads': {
        get: { summary: 'Conversations with messages in a date range, most recent first (chats scope)', parameters: [q('date_from', 'YYYY-MM-DD'), q('date_to', 'YYYY-MM-DD'), q('person', 'Name or id'), q('include_practice', 'true/false'), q('limit', '1–50', { type: 'integer' }), q('cursor', 'next_cursor')], responses: { 200: { description: 'Conversations' }, ...errors } },
      },
      '/chat-history/threads/{thread_id}': {
        get: {
          summary: 'One conversation in order, with attachments named (never served) and what Mouse did on each reply (chats scope)',
          parameters: [{ name: 'thread_id', in: 'path', required: true, schema: { type: 'string' } }, q('around_message_id', 'Start just before this message.'), q('limit', '1–100, default 20', { type: 'integer' }), q('cursor', 'next_cursor'), q('full_text', 'false for excerpts')],
          responses: { 200: { description: 'Messages' }, ...errors },
        },
      },
      '/schema': { get: { summary: 'Data dictionary: every table you can read, its fields, types, relations and descriptions', responses: { 200: { description: 'Dictionary' }, ...errors } } },
      '/entities': { get: { summary: 'The tables you can read', responses: { 200: { description: 'Tables' }, ...errors } } },
      '/entities/{entity}': {
        get: {
          summary: 'List, filter and search a table, oldest change first, with a cursor',
          parameters: [entityParam, ...listParams],
          responses: { 200: { description: 'A page', content: { 'application/json': { schema: { $ref: '#/components/schemas/Page' } } } }, ...errors },
        },
      },
      '/entities/{entity}/{id}': {
        get: {
          summary: 'One record, by id or another unique field, optionally with its child lists',
          parameters: [
            entityParam,
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            q('by', 'Look up by another unique field instead of id, e.g. by=poNumber.'),
            q('include', 'Child lists or parents to embed, comma-separated, e.g. include=lines.'),
          ],
          responses: { 200: { description: 'The record', content: { 'application/json': { schema: { $ref: '#/components/schemas/Record' } } } }, ...errors },
        },
      },
      '/export/{entity}': {
        get: {
          summary: 'Bulk export as NDJSON, one record per line. Follow the x-next-cursor header until x-has-more is false.',
          parameters: [entityParam, ...listParams],
          responses: { 200: { description: 'NDJSON', headers: { 'x-next-cursor': { schema: { type: 'string' } }, 'x-has-more': { schema: { type: 'string' } }, 'x-record-count': { schema: { type: 'string' } } }, content: { 'application/x-ndjson': { schema: { type: 'string' } } } }, ...errors },
        },
      },
      '/changes': {
        get: {
          summary: 'Change feed: every insert, update and delete after a seq, oldest first. op DELETE is a tombstone.',
          parameters: [q('after', 'The last seq you processed (0 to start).'), q('limit', '1–1000, default 500.', { type: 'integer' })],
          responses: { 200: { description: 'Changes', content: { 'application/json': { schema: { $ref: '#/components/schemas/Changes' } } } }, ...errors },
        },
      },
      '/summaries': { get: { summary: 'The calculated views', responses: { 200: { description: 'List' }, ...errors } } },
      '/research': { get: { summary: 'Research tasks Mouse has handed out. Poll this.', parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['open', 'reported', 'all'], default: 'open' } }], responses: { 200: { description: 'Tasks, each with its version' }, ...errors } } },
      '/research/{id}': { get: { summary: 'One research task: brief, files, what we pay now by componentId, questions and answers, the report as stored, and its version (send it as expected_version with post_research_report). The first read marks it picked up.', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Task' }, ...errors } } },
      '/research/{id}/files/{fileId}': { get: { summary: 'A file sent with the task or its report. Only files on that task.', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }, { name: 'fileId', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'The file' }, ...errors } } },
      '/operations': { get: { summary: 'Every write operation (each of Mouse\'s tools that changes something): what it does, its gate for your key (APPLY now, or PROPOSE for a person to approve), whether it is outward, how it is undone, its input schema; and the look-ups.', responses: { 200: { description: 'Operations and look-ups' }, ...errors } } },
      '/lookups': {
        post: {
          summary: 'Run one of Mouse\'s look-ups ({ lookup, input }): Shopify search, reorder math, kept files, email and more. Changes nothing. Each needs the scopes /operations lists for it.',
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['lookup'], properties: { lookup: { type: 'string' }, input: { type: 'object' } } } } } },
          responses: { 200: { description: '{ lookup, result }' }, ...errors },
        },
      },
      '/purchase-orders/{number}': { get: { summary: 'What a purchase order prints, in each language it prints in, with deposit and balance and any second-language wording missing.', parameters: [{ name: 'number', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Printed content' }, ...errors } } },
      '/purchase-orders/{number}/document': { get: { summary: 'The purchase order PDF as the vendor receives it.', parameters: [{ name: 'number', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'application/pdf' }, ...errors } } },
      '/files/{id}': { get: { summary: 'A kept file from Files: its bytes, or its link as JSON.', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'The file' }, ...errors } } },
      '/writes': {
        post: {
          summary: 'Make a change. Needs the write scope. The same idempotency_key returns the first result. A change to an existing record needs expected_version (the _meta.version you read). dry_run: true changes nothing.',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/WriteRequest' } } } },
          responses: {
            200: { description: 'Applied (or a replay, or a dry run)', content: { 'application/json': { schema: { $ref: '#/components/schemas/Write' } } } },
            202: { description: 'Waiting for a person to approve', content: { 'application/json': { schema: { $ref: '#/components/schemas/Write' } } } },
            409: { description: 'Stale version, or an idempotency_key reused with different content. error.current holds the record as it is now.' },
            422: { description: 'Mouse refused it; result.error says why' },
            ...errors,
          },
        },
      },
      '/writes/{id}/withdraw': { post: { summary: 'Withdraw one of your own proposals while it still waits. Body: { reason }. Nothing runs; it stays in the audit list as WITHDRAWN.', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['reason'], properties: { reason: { type: 'string' } } } } } }, responses: { 200: { description: 'Write', content: { 'application/json': { schema: { $ref: '#/components/schemas/Write' } } } }, ...errors } } },
      '/writes/{id}': { get: { summary: 'One of your writes, to see whether a proposal was approved.', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Write', content: { 'application/json': { schema: { $ref: '#/components/schemas/Write' } } } }, ...errors } } },
      ...Object.fromEntries(Object.entries(SUMMARIES).map(([name, s]) => [`/summaries/${name}`, {
        get: {
          summary: s.description,
          parameters: Object.entries(s.params).map(([p, d]) => q(p, d)),
          responses: { 200: { description: 'Result', content: { 'application/json': { schema: { type: 'object', properties: { summary: { type: 'string' }, as_of: { type: 'string', format: 'date-time' }, result: {} } } } } }, ...errors },
        },
      }])),
    },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'A client key, smk_…' } },
      responses: {
        Error: { description: 'An error', content: { 'application/json': { schema: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } } } } } } },
      },
      schemas: {
        Meta: {
          type: 'object',
          properties: {
            entity: { type: 'string' }, id: { type: 'string' }, updatedAt: { type: ['string', 'null'], format: 'date-time' },
            version: { type: ['integer', 'null'], description: 'Goes up by one on every change.' },
            updatedBy: { type: ['string', 'null'], description: 'Who made the last change, when the writer said.' },
            source: { type: 'string', description: 'Where the record comes from: studio-mouse, shopify, quickbooks, email… plus the record\'s own source field when it has one.' },
          },
        },
        Record: { type: 'object', additionalProperties: true, properties: { _meta: { $ref: '#/components/schemas/Meta' } } },
        Page: { type: 'object', properties: { entity: { type: 'string' }, data: { type: 'array', items: { $ref: '#/components/schemas/Record' } }, has_more: { type: 'boolean' }, next_cursor: { type: ['string', 'null'] } } },
        WriteRequest: {
          type: 'object', required: ['operation', 'input', 'idempotency_key', 'reason'],
          properties: {
            operation: { type: 'string' }, input: { type: 'object' }, idempotency_key: { type: 'string', minLength: 8, maxLength: 200 },
            reason: { type: 'string' }, source_ref: { type: 'string' }, expected_version: { type: 'integer' }, dry_run: { type: 'boolean' },
            approval: {
              type: 'object', required: ['by', 'words'], description: 'Who on the team said to, and their words. Required to apply an outward operation at once (with the send scope); the change then runs as them.',
              properties: { by: { type: 'string' }, words: { type: 'string' }, at: { type: 'string', format: 'date-time' } },
            },
          },
        },
        Write: {
          type: 'object',
          properties: {
            write_id: { type: 'string' }, operation: { type: 'string' }, gate: { type: 'string', enum: ['APPLY', 'PROPOSE'] },
            status: { type: 'string', enum: ['APPLIED', 'PROPOSED', 'REJECTED', 'STALE', 'FAILED', 'UNDONE', 'WITHDRAWN'] }, message: { type: 'string' },
            result: {}, replayed: { type: 'boolean' }, dry_run: { type: 'boolean' },
          },
        },
        Changes: {
          type: 'object',
          properties: {
            changes: { type: 'array', items: { type: 'object', properties: { seq: { type: 'integer' }, entity: { type: 'string' }, id: { type: 'string' }, op: { type: 'string', enum: ['INSERT', 'UPDATE', 'DELETE'] }, at: { type: 'string', format: 'date-time' }, actor: { type: ['string', 'null'] }, version: { type: ['integer', 'null'] } } } },
            next_after: { type: 'string' }, has_more: { type: 'boolean' }, oldest_seq: { type: ['string', 'null'] }, latest_seq: { type: 'string' },
          },
        },
      },
    },
  }
}
