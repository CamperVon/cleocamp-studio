/**
 * Every one of Studio Mouse's tools, and how an outside client reaches it
 * (Brandon, 15 Dec 2026: "expose everything to Poke. Enough partial access."
 * The database serves any authorized agent directly; Mouse is one surface on
 * it, and an agent must never have to ask Mouse, or leave Mouse a to-do,
 * because an operation exists in Mouse but not here).
 *
 *   lookup     Changes nothing. Run with MCP `mouse_lookup` or
 *              POST /api/v1/lookups, given every scope listed.
 *   operation  Changes something. Run with MCP `make_change` or
 *              POST /api/v1/writes, as an operation of the same name, held to
 *              every check Mouse's tool makes (lib/core/write.ts).
 *   outward    An operation that reaches outside the app or cannot be taken
 *              back: email to anyone, a vendor's copy of a PO, a customer's
 *              Shopify order, a refund, a permanent delete. Applies at once
 *              only for a key holding the `send` scope AND with `approval`
 *              naming who on the team said to and their words; that is the
 *              record of an approval already given in chat, not a second
 *              one. Without the `send` scope it waits on the Agent changes
 *              page for a person's tap.
 *
 * tests/agent-ops.test.ts fails if a tool in TOOL_KINDS is missing here, so a
 * new Mouse tool cannot ship unexposed without a written reason. Pure: no imports
 * beyond types.
 */
import type { Scope } from '@/lib/core/entities'

type In = Record<string, unknown>

export type Exposure =
  | { as: 'lookup'; scopes: Scope[] }
  | {
      as: 'operation'
      /** Reaches outside the app, or cannot be undone: needs `send` + approval to apply at once. Always, or only for some input. */
      outward?: true | ((i: In) => boolean)
      /** How it is reversed. Every operation says, so the capability matrix does. */
      undo: string
      /** Runs as an operation of its own in write.ts rather than Mouse's tool as is (and why). */
      own?: string
    }
  | { as: 'not_exposed'; reason: string }

const confirmed = (i: In) => i.confirmed === true

const op = (undo: string, extra: Partial<Extract<Exposure, { as: 'operation' }>> = {}): Exposure => ({ as: 'operation', undo, ...extra })
const out = (undo: string, when: true | ((i: In) => boolean) = true): Exposure => ({ as: 'operation', outward: when, undo })
const look = (...scopes: Scope[]): Exposure => ({ as: 'lookup', scopes })

const AUTO = 'Undo on the Agent changes page.'
const NONE = (how: string) => `No automatic undo: ${how}`
const SAME = (field: string) => NONE(`run it again with the old ${field} (the version check stops a stale overwrite).`)

export const MOUSE_EXPOSURE: Record<string, Exposure> = {
  // ── look-ups ──
  open_record: look('read', 'contacts'),
  query_status: look('read'),
  check_sent_mail: look('read', 'correspondence'),
  search_chat: look('read', 'chats'),
  find_in_shopify: look('read', 'pii'),
  find_customer: look('read', 'pii'),
  find_contacts: look('read', 'contacts'),
  reorder_math: look('read'),
  shopify_analytics: look('read'),
  unpaid_live_sales: look('read', 'pii'),
  shipped_orders: look('read', 'pii'),
  unshipped_orders: look('read', 'pii'),
  list_records: look('read'),
  dye_lot_plan: look('read'),
  read_file: look('read'),
  draft_order_links: look('read', 'pii'),
  open_drafts: look('read', 'pii'),
  open_email: look('read', 'correspondence'),

  // ── tools that read with one action and change with another ──
  muse_tasks: op(NONE('reading files the team\'s answers onto open research questions; nothing to reverse.')),
  stylist_inventory: op(NONE('add, remove or count again with the opposite change.')),
  patterns: op(NONE('update the pattern back, or retire it.')),
  update_line_sheet: op(NONE('edit the line sheet back (action "list" shows the current words).')),
  edit_shopify_listing: op(NONE('edit the listing back (action "look" shows the current listing).')),

  // ── records ──
  add_note: op(AUTO + ' The note is retired, kept, no longer read as current.'),
  retire_note: op(NONE('add the note again with add_note.')),
  raise_question: op(AUTO + ' Closes a question this client raised.'),
  create_todo: op(AUTO + ' Closes a to-do this client created.'),
  update_todo: op(SAME('fields')),
  resolve_item: op(NONE('raise it again, or ask a person to reopen it in the app.')),
  dismiss_alert: op(NONE('an alert comes back by itself after a week if the condition still holds.')),
  flag_for_brandon: op(NONE('resolve the flag it made with resolve_item.')),
  note_problem: op(NONE('close the entry in the troubleshooting log.')),
  refresh_corner: op(NONE('Corner is rewritten from the records each time; nothing to reverse.')),

  // ── purchase orders ──
  create_purchase_order: op(AUTO + ' Cancels the order while it is still a draft; a sent order cannot be unsent.'),
  update_purchase_order: { as: 'operation', outward: (i) => String(i.status ?? '') === 'SENT', undo: SAME('values') },
  update_purchase_order_lines: op(NONE('edit the lines back; on a sent order the old wording is kept as an internal note.')),
  close_purchase_order: op(NONE('reopen with update_purchase_order (status SENT or PARTIALLY_RECEIVED).')),
  tick_off_po: op(NONE('untick by revising the line with update_purchase_order_lines.')),
  attach_file_to_po: op(NONE('run it again with remove: true.')),
  send_purchase_order: out(NONE('an email cannot be unsent. The PO is marked SENT.')),

  // ── stock ──
  log_inventory_event: op(AUTO + ' Reversed with a correction event; the ledger is never edited.'),
  correct_inventory_event: op(NONE('log the opposite correction; the ledger is append-only.')),
  transfer_component_stock: op(NONE('transfer it back.')),
  sync_shopify: op(NONE('it only pulls Shopify\'s numbers in; nothing in Shopify changes.')),
  import_from_shopify: op(NONE('it only brings a product in, changing nothing in Shopify; remove unused variants if wrong.')),

  // ── catalogue ──
  create_product: op(NONE('update_product to retire it.')),
  update_product: op(SAME('values')),
  create_product_variants: op(NONE('remove_unused_variants, while nothing points at them.')),
  remove_unused_variants: op(NONE('create_product_variants again.')),
  rename_variant_sizes: op(NONE('rename them back.')),
  create_colorway: op(NONE('merge_colorway into the right one, or update_colorway.')),
  update_colorway: op(SAME('values')),
  merge_colorway: op(NONE('a merge cannot be split again automatically; recreate the colour.')),
  set_colour_photo: op(NONE('set another photo; the old one stays in Files.'), { own: 'takes the photo as bytes in the input, since an agent has no chat attachment' }),
  style_numbers: op(NONE('confirm the old code again.')),
  set_wholesale_price: op(NONE('set the old price again (it is said back in the result).')),
  create_component: op(NONE('update_component to retire it, or merge_component.')),
  update_component: op(SAME('values')),
  merge_component: op(NONE('a merge cannot be split again automatically; recreate the component and repoint its BOM lines.')),
  update_product_bom: op(NONE('set the BOM lines back.')),
  create_production_run: op(NONE('update_production_run to cancel it.')),
  update_production_run: op(SAME('values')),

  // ── vendors, people, contacts, customers ──
  create_vendor: op(NONE('update_vendor to retire it.')),
  update_vendor: op(SAME('values')),
  save_contact: op(NONE('remove_contact.')),
  remove_contact: op(NONE('run it again with restore: true.')),
  save_customer: op(NONE('save_customer again with the old notes, or pinned: false.')),
  save_stylist: op(NONE('save the stylist again with the old details.')),
  update_person_email: out(NONE('set the address back. Outward because it changes whose mail Mouse treats as a team member\'s.')),
  update_notification_settings: op(NONE('set them back.')),
  update_document_defaults: op(NONE('set the old wording back.')),

  // ── wholesale, invoices, Shopify orders ──
  create_wholesale_account: op(NONE('update_wholesale_account to close it.')),
  update_wholesale_account: op(SAME('values')),
  log_wholesale_shipment: op(NONE('update_wholesale_shipment to correct it.')),
  update_wholesale_shipment: op(SAME('values')),
  invoice_wholesale: out(NONE('withdraw_invoice while unpaid. A draft (confirmed left out) is not outward.'), confirmed),
  invoice_live_sale: out(NONE('withdraw_invoice or cancel_live_sale while unpaid. A draft is not outward.'), confirmed),
  send_wholesale_draft: out(NONE('an email cannot be unsent.'), confirmed),
  email_invoice_copy: out(NONE('an email cannot be unsent.')),
  withdraw_invoice: out(NONE('the draft is deleted in Shopify; invoice again.'), confirmed),
  cancel_live_sale: out(NONE('a cancelled Shopify order cannot be reopened; invoice again.'), confirmed),
  mark_handed_over: out(NONE('ask a person to fix the order in Shopify.'), confirmed),
  gift_items: out(NONE('cancel the $0 order in Shopify.'), confirmed),
  refund_friends_family: out(NONE('a refund cannot be taken back.'), confirmed),
  refund_shipping: out(NONE('a refund cannot be taken back.'), confirmed),
  mark_shipped: out(NONE('Shopify fulfilments are fixed in Shopify by a person.')),
  set_order_shipping_address: out(NONE('set the old address back, before a label is made.')),
  set_order_email: out(NONE('set the old email back.')),
  send_line_sheet: out(NONE('an email cannot be unsent.'), confirmed),

  // ── stylists ──
  record_stylist_request: op(NONE('update_stylist_request.')),
  update_stylist_request: op(SAME('values')),
  set_request_pieces: op(NONE('set the pieces back.')),
  record_stylist_pull: op(NONE('update_stylist_pull or close_stylist_pull.')),
  update_stylist_pull: op(SAME('values')),
  record_pull_return: op(NONE('log a correction with update_stylist_pull.')),
  close_stylist_pull: op(NONE('ask a person to reopen it.')),

  // ── files, calendar, money, mail ──
  keep_file: op(NONE('delete_file (outward, needs approval).'), { own: 'takes the file as bytes in the input, since an agent has no chat attachment' }),
  keep_link: op(NONE('delete_file removes the kept link.')),
  delete_file: out(NONE('a deleted file is gone for good.')),
  create_calendar_event: op(NONE('delete_calendar_event (outward, needs approval).')),
  delete_calendar_event: out(NONE('create the event again.')),
  record_financials: op(NONE('record the right figures again; the newest record is read.')),
  send_email: out(NONE('an email cannot be unsent; one held for later can be stopped with cancel_scheduled_email.')),
  cancel_scheduled_email: op(NONE('send it again with send_email.')),
  send_context_snapshot: out(NONE('an email cannot be unsent.')),

  // ── research ──
  hand_to_muse: out(NONE('close_muse_task. Outward because the brief leaves the company.')),
  send_back_to_muse: out(NONE('the researcher has the note; post again to correct it. Outward because it leaves the company.')),
  close_muse_task: op(NONE('hand the task out again.')),
}

/** Tools that are outward for this input. */
export function isOutward(tool: string, input: In): boolean {
  const e = MOUSE_EXPOSURE[tool]
  if (!e || e.as !== 'operation' || !e.outward) return false
  return e.outward === true || e.outward(input)
}

export const LOOKUPS = Object.entries(MOUSE_EXPOSURE).filter(([, e]) => e.as === 'lookup').map(([n]) => n)
