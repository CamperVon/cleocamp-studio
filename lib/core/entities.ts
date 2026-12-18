import dictionary from '@/lib/core/dictionary.generated.json'
import type { DictField, DictModel, Dictionary } from '@/lib/core/schema-parse'

/**
 * What every table is, for outside clients (13 Dec 2026). One entry per model
 * in prisma/schema.prisma, and a test fails when a model has none, so a new
 * table is never exposed (or hidden) by accident.
 *
 * scope: what a client must hold to read the table at all.
 *   read           the business records: products, stock, POs, vendors, notes…
 *   contacts       people's addresses and numbers (our team, vendors, crew, stylists)
 *   pii            customers, support cases, orders' customers
 *   correspondence email and texts, in and out
 *   chats          conversations with Mouse
 *   system         the app's own telemetry
 *   write          not a table scope: lets a client ask for writes (lib/core/write.ts)
 *   apply          not a table scope: with write, the client's changes apply at once
 *                  instead of waiting for approval (14 Dec 2026; every operation since 15 Dec)
 *   send           not a table scope: with write and apply, outward changes (email, a
 *                  customer's order, refunds, permanent deletes) apply at once when the
 *                  write carries a team member's approval (15 Dec 2026, lib/core/mouse-ops.ts)
 *   never          not readable by any client, on any scope
 *
 * hidden: fields never returned, whatever the scope (secrets, raw file bytes).
 * contactFields: returned only with the `contacts` or `pii` scope; null otherwise.
 * system: where the rows come from, for provenance.
 */

export const SCOPES = ['read', 'contacts', 'pii', 'correspondence', 'chats', 'system', 'write', 'apply', 'send'] as const
export type Scope = (typeof SCOPES)[number]

export type EntityRule = {
  scope: Scope | 'never'
  hidden?: string[]
  contactFields?: string[]
  system?: 'studio-mouse' | 'shopify' | 'quickbooks' | 'google-calendar' | 'google-drive' | 'email' | 'telnyx'
}

const R = (system: EntityRule['system'] = 'studio-mouse', extra: Partial<EntityRule> = {}): EntityRule => ({ scope: 'read', system, ...extra })

export const ENTITY_RULES: Record<string, EntityRule> = {
  Person: R('studio-mouse', { hidden: ['sayToken'], contactFields: ['email', 'aliasEmails', 'phone'] }),
  Location: R(),
  Vendor: R('studio-mouse', { contactFields: ['email', 'ccEmails', 'contactName', 'contactInfo', 'address'] }),
  Product: R(),
  Colorway: R(),
  ProductVariant: R(),
  Component: R(),
  ComponentLocationStock: R(),
  BomLine: R(),
  PendingReceipt: R(),
  InventoryEvent: R(),
  ProductionRun: R(),
  ProductionRunLine: R(),
  ProductionRunCost: R(),
  PurchaseOrder: R(),
  PurchaseOrderLine: R(),
  ActionItem: R(),
  Alert: R(),
  Note: R(),
  ChatThread: { scope: 'chats', system: 'studio-mouse' },
  ChatMessage: { scope: 'chats', system: 'studio-mouse' },
  ChatAttachment: { scope: 'chats', system: 'studio-mouse', hidden: ['data'] },
  StorageCleanup: { scope: 'system', system: 'studio-mouse' },
  NotificationSettings: R('studio-mouse', { contactFields: ['forwardInboundTo'] }),
  DocumentDefaults: R(),
  ShopifySyncStatus: { scope: 'system', system: 'shopify' },
  SalesSnapshot: R('shopify'),
  ForecastResult: R(),
  CalendarEvent: R('google-calendar'),
  FileLink: R(),
  InboundEmail: { scope: 'correspondence', system: 'email', hidden: ['raw'] },
  DailyBrief: R(),
  QuickBooksConnection: { scope: 'never' },
  // Old QuickBooks figures, kept with their history but unread since QuickBooks
  // and the Finances page were removed (Brandon, 18 Dec 2026).
  FinancialSnapshot: { scope: 'never' },
  SentEmail: { scope: 'correspondence', system: 'email' },
  DigestSend: { scope: 'system', system: 'email' },
  WholesaleAccount: R('studio-mouse', { contactFields: ['contactName', 'email', 'address'] }),
  WholesaleShipment: R('shopify'),
  WholesaleShipmentLine: R('shopify'),
  SupportCase: { scope: 'pii', system: 'email' },
  SupportMessage: { scope: 'pii', system: 'email' },
  ModelUsage: { scope: 'system', system: 'studio-mouse' },
  Stylist: { scope: 'contacts', system: 'studio-mouse' },
  StylistPull: R(),
  StylistPullLine: R(),
  StylistRequest: R(),
  StylistStockEvent: R(),
  LineSheetRow: R('studio-mouse', { hidden: ['photoData'] }),
  LineSheetMeta: R(),
  Customer: { scope: 'pii', system: 'shopify' },
  Contact: { scope: 'contacts', system: 'studio-mouse' },
  CustomerNotice: { scope: 'pii', system: 'email' },
  MouseIssue: { scope: 'system', system: 'studio-mouse' },
  StoredFile: R('studio-mouse', { hidden: ['data'] }),
  StoredFileLink: R(),
  ResearchTask: R(),
  ResearchQuestion: R(),
  Style: R(),
  Pattern: R(),
  StyleCode: R(),
  KitPart: R(),
  TelnyxMessage: { scope: 'correspondence', system: 'telnyx' },
  ShadowRun: { scope: 'system', system: 'studio-mouse' },
  McpClient: { scope: 'system', system: 'studio-mouse', hidden: ['secretHash'] },
  McpGrant: { scope: 'never' },
  McpCall: { scope: 'system', system: 'studio-mouse' },
  RetiredStyleNumber: R(),
  DriveRecent: R('google-drive'),
  ApiClient: { scope: 'system', system: 'studio-mouse' },
  ApiKey: { scope: 'never' },
  ChangeLog: { scope: 'system', system: 'studio-mouse' },
  WriteRequest: { scope: 'system', system: 'studio-mouse' },
  OrderRecord: R(),
  RestockRequest: { scope: 'pii', system: 'shopify' },
}

export const DICTIONARY = dictionary as Dictionary

const byLower = new Map(DICTIONARY.models.map((m) => [m.name.toLowerCase(), m]))

/** A model by name, any case ("purchaseorder", "PurchaseOrder"). */
export function findModel(name: string): DictModel | null {
  return byLower.get(name.toLowerCase()) ?? null
}

export function ruleFor(model: string): EntityRule {
  return ENTITY_RULES[model] ?? { scope: 'never' }
}

/** Can a client holding these scopes read this model at all? */
export function canRead(model: string, scopes: readonly string[]): boolean {
  const r = ruleFor(model)
  return r.scope !== 'never' && scopes.includes(r.scope)
}

export const seesContacts = (scopes: readonly string[]) => scopes.includes('contacts') || scopes.includes('pii')

/** The scalar and enum fields a client gets back for a model (relations are left to their ids). */
export function readableFields(model: DictModel): DictField[] {
  const hidden = new Set(ruleFor(model.name).hidden ?? [])
  return model.fields.filter((f) => f.kind !== 'relation' && !hidden.has(f.name))
}

/** Prisma's delegate name for a model: PurchaseOrder → purchaseOrder. */
export const delegateName = (model: string) => model[0].toLowerCase() + model.slice(1)
