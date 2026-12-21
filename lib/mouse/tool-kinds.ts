/**
 * What every one of Mouse's tools is, in one place (8 Oct 2026). The read
 * lane's tool set, the practice set and what counts as a write are all read
 * from here, and tests/tool-kinds.test.ts fails on a tool in TOOLS that is
 * not listed, so a new tool has to be put in a kind before it ships.
 *
 *   read-lane      Looks things up and changes nothing. The read lane (Sonnet) holds it.
 *   look-up, Opus  Looks things up and changes nothing, but only Opus holds it. A
 *                  question that needs it is sent to Opus by the router (NEEDS_OPUS_TOOL).
 *   answers, Opus  Changes things, but some questions need it too (a "list" action,
 *                  or it settles records as it reads). Only Opus holds it; the router
 *                  sends those questions to Opus as for look-up, Opus.
 *   changes        Changes, sends or records something. Never in the read lane.
 *
 * Brandon, 8 Oct 2026: "we can't make mouse dumber. so either these things
 * are added or it switches to higher model." Nothing a question needs may be
 * left to Sonnet to notice it lacks. Pure: no imports.
 */
export type ToolKind = 'read-lane' | 'look-up, Opus' | 'answers, Opus' | 'changes'

export const TOOL_KINDS: Record<string, ToolKind> = {
  // Look-ups the read lane holds (the set approved 7 Oct 2026, plus shipped_orders 8 Oct).
  open_record: 'read-lane',
  query_status: 'read-lane',
  check_sent_mail: 'read-lane',
  search_chat: 'read-lane',
  find_in_shopify: 'read-lane',
  find_customer: 'read-lane',
  find_contacts: 'read-lane',
  reorder_math: 'read-lane',
  dye_lot_plan: 'look-up, Opus', // 9 Dec 2026: LA Dye Masters price lines per colour; planning a run is Opus's
  shopify_analytics: 'read-lane',
  unpaid_live_sales: 'read-lane',
  shipped_orders: 'read-lane',
  unshipped_orders: 'read-lane', // 13 Oct 2026: what is still waiting to ship, the twin of shipped_orders
  list_records: 'read-lane', // 16 Oct 2026: transient-state layout only (toolsFor), capped pages of one kind of record

  // Look-ups kept with Opus.
  read_file: 'look-up, Opus', // reading a PDF or photo stays with Opus (7 Oct 2026)
  draft_order_links: 'look-up, Opus', // kept with Opus since the lane was approved
  open_drafts: 'look-up, Opus', // 24 Nov 2026: unsent drafts, so "send the Cosimo invoice" finds D82
  // One email in full, by id (9 Oct 2026). With Opus so the turn's one full read is
  // Opus's own: an email Sonnet opened would not travel with the hand-over, and the
  // turn's budget would then keep Opus from opening it. The lane keeps the compact search.
  open_email: 'look-up, Opus',

  // Change things, and also answer questions.
  muse_tasks: 'answers, Opus', // reading a task files the team's answers onto Muse's questions
  stylist_inventory: 'answers, Opus', // "list" shows it; add, remove and count change it
  patterns: 'answers, Opus', // "list" shows a style's patterns; add and update change them (16 Oct 2026)
  update_line_sheet: 'answers, Opus',
  edit_shopify_listing: 'answers, Opus', // 10 Dec 2026: "look" reads a listing; the rest changes Shopify // "list" shows the current words; the rest edits the sheet

  add_note: 'changes',
  cancel_live_sale: 'changes',
  withdraw_invoice: 'changes',
  mark_handed_over: 'changes',
  close_muse_task: 'changes',
  close_purchase_order: 'changes',
  close_stylist_pull: 'changes',
  correct_inventory_event: 'changes',
  create_calendar_event: 'changes',
  create_colorway: 'changes',
  create_component: 'changes',
  create_product: 'changes',
  create_product_variants: 'changes',
  create_production_run: 'changes',
  create_purchase_order: 'changes',
  create_todo: 'changes',
  create_vendor: 'changes',
  create_wholesale_account: 'changes',
  delete_calendar_event: 'changes',
  dismiss_alert: 'changes',
  email_invoice_copy: 'changes',
  flag_for_brandon: 'changes',
  gift_items: 'changes',
  hand_to_muse: 'changes',
  import_from_shopify: 'changes',
  invoice_live_sale: 'changes',
  invoice_wholesale: 'changes',
  set_order_shipping_address: 'changes', // 2 Nov 2026: a team member's address fix on a Shopify order
  mark_shipped: 'changes', // 25 Oct 2026: a box marked shipped in Shopify, item by item
  keep_file: 'changes',
  keep_link: 'changes',
  attach_file_to_po: 'changes', // 9 Dec 2026: a kept file goes out with a PO
  delete_file: 'changes', // 15 Oct 2026: chat only, see CHAT_ONLY_TOOLS
  log_inventory_event: 'changes',
  log_wholesale_shipment: 'changes',
  merge_colorway: 'changes',
  merge_component: 'changes',
  note_problem: 'changes', // writes the troubleshooting log
  raise_question: 'changes',
  record_pull_return: 'changes',
  record_stylist_pull: 'changes',
  record_stylist_request: 'changes',
  refresh_corner: 'changes',
  refund_friends_family: 'changes',
  refund_shipping: 'changes',
  email_order_receipt: 'changes',
  remove_contact: 'changes',
  rename_variant_sizes: 'changes',
  remove_unused_variants: 'changes',
  tick_off_po: 'changes', // 9 Dec 2026: a PO received without adding stock, when it was counted already
  resolve_item: 'changes',
  retire_note: 'changes',
  save_contact: 'changes',
  save_customer: 'changes',
  save_stylist: 'changes',
  send_back_to_muse: 'changes',
  send_context_snapshot: 'changes',
  send_email: 'changes',
  cancel_scheduled_email: 'changes', // 13 Dec 2026: stops an email send_email held for later
  send_line_sheet: 'changes',
  send_purchase_order: 'changes',
  send_wholesale_draft: 'changes',
  set_request_pieces: 'changes',
  set_colour_photo: 'changes',
  set_order_email: 'changes',
  set_wholesale_price: 'changes',
  style_numbers: 'changes',
  sync_shopify: 'changes',
  transfer_component_stock: 'changes',
  update_colorway: 'changes',
  update_component: 'changes',
  update_document_defaults: 'changes',
  update_notification_settings: 'changes',
  update_person_email: 'changes',
  update_product: 'changes',
  update_product_bom: 'changes',
  update_production_run: 'changes',
  update_purchase_order: 'changes',
  update_purchase_order_lines: 'changes',
  update_stylist_pull: 'changes',
  update_stylist_request: 'changes',
  update_todo: 'changes',
  update_vendor: 'changes',
  update_wholesale_account: 'changes',
  update_wholesale_shipment: 'changes',
}

const named = (...kinds: ToolKind[]) =>
  new Set(Object.entries(TOOL_KINDS).filter(([, k]) => kinds.includes(k)).map(([n]) => n))

/** The read lane's whole tool set. */
export const READ_LANE_KIND = named('read-lane')
/** Tools that look things up and change nothing, wherever they run. */
export const LOOK_UP_KIND = named('read-lane', 'look-up, Opus')
/** Tools a question may need that the read lane does not hold: the router sends such questions to Opus. */
export const OPUS_ONLY_ANSWERS = named('look-up, Opus', 'answers, Opus')
