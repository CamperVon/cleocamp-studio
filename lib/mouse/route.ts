/**
 * Which model answers a chat turn (approved 7 Oct 2026, behind
 * MOUSE_READ_LANE, off by default; widened to every plain question by BC,
 * 1 Dec 2026, see plainQuestion). Opus at high effort is the default and
 * the answer to any doubt. Only a short, plain, single question with nothing
 * in it that could be a request to act, a fact to record, a correction or a
 * call for judgement goes to the read lane: Sonnet with
 * look-up tools only (lib/mouse/agent.ts READ_LANE_TOOLS). Code decides, no
 * model. Until 1 Dec 2026 deliberately harsh ("Is the Calamo PO paid?" went
 * to Opus because of "paid"); a plain question now goes to the read lane
 * whatever words it uses.
 */

export type Lane = 'opus' | 'read'
export type Route = { lane: Lane; reason: string }

export type RouteContext = {
  /** MOUSE_READ_LANE is on. */
  enabled: boolean
  /** Which door the turn came through; only "chat" qualifies. */
  source: string
  practice: boolean
  /** Files attached to this turn. */
  hasAttachments: boolean
  /** Files from earlier messages riding along with this turn. */
  filesInHistory: boolean
  /** Mouse's previous reply in this thread, if any. */
  lastReply: string | null
}

/** Every form of every word that could mean "do something" or "record this", irregular ones spelt out. */
const ACTION_WORDS = new Set(`
add adds added adding update updates updated updating send sends sent sending order orders ordered ordering
record records recorded recording correct corrects corrected correcting correction pay pays paid paying payment
receive receives received receiving receipt move moves moved moving delete deletes deleted deleting
change changes changed changing log logs logged logging set sets setting mark marks marked marking
make makes made making create creates created creating cancel cancels canceled cancelled canceling cancelling
refund refunds refunded refunding remove removes removed removing retire retires retired retiring
merge merges merged merging transfer transfers transferred transferring ship ships shipped shipping shipment
email emails emailed emailing invoice invoices invoiced invoicing draft drafts drafted drafting
schedule schedules scheduled scheduling remind reminds reminded reminding reminder todo to-do todos to-dos
note notes noted noting save saves saved saving keep keeps kept keeping file files filed filing
put puts putting book books booked booking buy buys bought buying approve approves approved approving
confirm confirms confirmed confirming fix fixes fixed fixing edit edits edited editing rename renames renamed renaming
count counts counted counting give gives gave given giving gift gifts gifted gifting return returns returned returning
use uses used using split splits splitting reorder reorders reordered reordering
`.trim().split(/\s+/))

/** Politeness that wraps a request, and words that correct. */
const REQUEST_OR_CORRECTION = [
  /\bplease\b/, /\bpls\b/, /\bplz\b/, /\b(can|could|would|will) you\b/, /\bi need you\b/, /\blet'?s\b/, /\bgo ahead\b/,
  /\bno\b/, /\bnope\b/, /\bnot\b/, /n't\b/, /\bwrong\b/, /\bactually\b/, /\binstead\b/, /\bmeant\b/, /\bmistake\b/,
  /\bshould be\b/, /\bsorry\b/, /\boops\b/,
]

/** Asking for judgement, which stays with Opus. */
const JUDGEMENT = /\b(why|should|recommend\w*|suggest\w*|plan\w*|best|compare\w*|forecast\w*|decide\w*|ought|worth)\b/

/**
 * What only an Opus tool can answer (READ_LANE_LEAVES_TO_OPUS, from
 * lib/mouse/tool-kinds.ts): a kept document or picture (read_file), a draft
 * order's link (draft_order_links), Muse's research (muse_tasks), the stylist
 * inventory (stylist_inventory), the line sheet's words (update_line_sheet) or
 * a style's patterns (patterns).
 * Decided here, by code, so the read lane is never left to notice it lacks
 * the tool (8 Oct 2026). "file" is already an action word. An email's
 * whole text (open_email) is ASKS_EMAIL_BODY below.
 */
export const NEEDS_OPUS_TOOL = /\b(pdfs?|photos?|pictures?|images?|attachments?|scans?|spec sheets?|colou?r cards?|tech packs?|draft orders?|drafts?|unsent|invoices?|payment links?|invoice links?|checkout links?|muse|stylist (?:inventory|stock)|line ?sheets?|patterns?|dye(?:s|d|ing)?|dye lots?|price tiers?|weights?|weigh|taxable|charges? tax|categor(?:y|ies)|sales channels?|published|point of sale|online store)\b/

/**
 * Asking what an email says: its wording, not whether it came (9 Oct 2026).
 * Only Opus can open a whole email (open_email); the read lane has the
 * compact search, which answers "any mail from Lorena this week?" but holds
 * only a preview. A mention of mail AND of what it says goes to Opus by code.
 */
const MAIL_WORDS = /\b(e-?mails?|mail|inbox|messages?|repl(?:y|ies)|thread)\b/
const BODY_WORDS = /\b(say|says|said|saying|wording|worded|word for word|exact(?:ly)?|quote|full text|read|wrote|write|written|mention(?:s|ed)?|tell|tells|told|ask(?:s|ed)?|details?)\b/
export const ASKS_EMAIL_BODY = (lower: string) => MAIL_WORDS.test(lower) && BODY_WORDS.test(lower)

/** "Think hard", "use Opus" and the like always get Opus. */
const OVERRIDE = /\b(think(ing)? (hard|harder|carefully|deeply|it through)|really think|opus|careful(ly)?|deep(ly)?|deep dive|high effort|take your time)\b/

/** A second clause joined on: "… and also …", "… ; …", "… — …". */
const JOINED = /\b(and|also|then|plus)\b|;|&| - | — | – /

const QUESTION_WORDS = new Set(['what', "what's", 'whats', 'which', 'who', "who's", 'whose', 'when', 'where', "where's", 'how', 'is', 'are', 'was', 'were', 'do', 'does', 'did', 'has', 'have', 'any'])

/** The person's own words: chat prefixes the author ("[Cleo, owner] ") and a page box ("(Typed in the box on the Products page.) "). Pure. */
export function ownWords(message: string): { text: string; fromPageBox: boolean } {
  let t = message.trim()
  t = t.replace(/^\[[^\]\n]{1,80}\]\s*/, '')
  const box = /^\(Typed in the box on the [^)]+ page\.\)\s*/.exec(t)
  if (box) t = t.slice(box[0].length)
  return { text: t.trim(), fromPageBox: !!box }
}

/**
 * One plain question, asked as a question (BC, 1 Dec 2026, after a replay of
 * 21 real November messages on both models: Sonnet matched Opus on questions
 * and fell short on requests to change things; "yes" to sending questions to
 * Sonnet and keeping changes on Opus). Until then a question was refused the
 * read lane for any action word used as a noun ("When do we next need to
 * order Cleo tees?"), any "and" ("black and white tees"), or for following a
 * reply that asked something, and 95% of November's chat went to Opus.
 *
 * A question mark is not needed (most November questions had none); without
 * one, the words must hold no action word and nothing joined on.
 *
 * Still Opus: more than one question, anything after the question mark,
 * "can you" / "please" and corrections (REQUEST_OR_CORRECTION, including any
 * "not"), "why" / "should" and other judgement, files, the Opus-only tools,
 * an email's wording, and an action word joined on with "and" ("what's the
 * count and log 2 more?"). The read lane itself is unchanged: look-up tools
 * only, and it hands the turn to Opus when the person is telling it a fact
 * or it cannot fully answer (lib/mouse/agent.ts whyOpus). Pure.
 */
export function plainQuestion(text: string, lower: string): boolean {
  if (!text || text.length > 200 || /[\r\n]/.test(text)) return false
  const marks = (text.match(/\?/g) ?? []).length
  if (marks > 1 || (marks === 1 && !text.endsWith('?'))) return false
  if (!/^[\x20-\x7e]+$/.test(text.replace(/[’‘]/g, "'"))) return false
  const words = lower.split(/[^a-z0-9'-]+/).filter(Boolean)
  if (words.length < 2 || !QUESTION_WORDS.has(words[0])) return false
  if (REQUEST_OR_CORRECTION.some((r) => r.test(lower))) return false
  if (JUDGEMENT.test(lower) || NEEDS_OPUS_TOOL.test(lower) || ASKS_EMAIL_BODY(lower)) return false
  const action = words.some((w) => ACTION_WORDS.has(w) || ACTION_WORDS.has(w.replace(/'s$/, '')))
  if (action && JOINED.test(lower)) return false
  // Asked without a question mark ("what is our EIN", "how many tees are on
  // the Wildes PO"), as most of November's questions were: no action word at
  // all and nothing joined on, so it cannot be an instruction.
  if (!marks && (action || JOINED.test(lower))) return false
  // "do the 20 skirts" is an instruction; "do we have any size 4" is not.
  if (!marks && words[0] === 'do' && !/^(we|you|they|i|she|he|it|any)$/.test(words[1])) return false
  return true
}

/** Which lane a chat turn takes, and the first rule that decided it. Pure. */
export function routeChat(message: string, ctx: RouteContext): Route {
  const opus = (reason: string): Route => ({ lane: 'opus', reason })
  if (!ctx.enabled) return opus('switch-off')
  if (ctx.source !== 'chat') return opus(`source:${ctx.source}`)
  if (ctx.practice) return opus('practice')
  if (ctx.hasAttachments) return opus('attachment')
  if (ctx.filesInHistory) return opus('files-in-history')

  const { text, fromPageBox } = ownWords(message)
  const lower = text.toLowerCase().replace(/[’‘]/g, "'")
  if (OVERRIDE.test(lower)) return opus('override')
  if (!fromPageBox && plainQuestion(text, lower)) return { lane: 'read', reason: 'plain-question' }
  // Mouse asked something last time: this is probably the answer, which is a fact to record.
  if (ctx.lastReply && ctx.lastReply.includes('?')) return opus('after-question')
  // A page's box is for notes to Mouse.
  if (fromPageBox) return opus('page-box')

  if (!text || text.length > 200) return opus('length')
  if (/[\r\n]/.test(text)) return opus('multi-line')
  if ((text.match(/\?/g) ?? []).length > 1) return opus('several-questions')
  if (JOINED.test(lower)) return opus('joined-clauses')
  if (!/^[\x20-\x7e]+$/.test(text.replace(/[’‘]/g, "'"))) return opus('not-plain-english')

  const words = lower.split(/[^a-z0-9'-]+/).filter(Boolean)
  if (words.length < 3) return opus('too-short')
  const action = words.find((w) => ACTION_WORDS.has(w) || ACTION_WORDS.has(w.replace(/'s$/, '')))
  if (action) return opus(`verb:${action}`)
  if (REQUEST_OR_CORRECTION.some((r) => r.test(lower))) return opus('request-or-correction')
  if (JUDGEMENT.test(lower)) return opus('judgement')
  if (NEEDS_OPUS_TOOL.test(lower)) return opus('needs-opus-tool')
  if (ASKS_EMAIL_BODY(lower)) return opus('email-body')
  if (!QUESTION_WORDS.has(words[0])) return opus('not-a-question')

  return { lane: 'read', reason: 'read-eligible' }
}
