# Mouse: code changes since 3 October 2026

On 3 October 2026 the code was copied (at commit `aa300cc`) to start the general Mouse product. This file lists the changes made here since then that would help any business, so they can be carried across to that copy by hand.

It holds code changes only: no customer, order or stock data, and nothing that only makes sense for this one brand. Each entry says what changed, what problem it solves, the commits and files, and whether it needs Shopify or email.

---

## How Mouse thinks and remembers

### Mouse can search the whole chat · `fa647db`
- **Problem:** Mouse only saw the last 20 messages of the current conversation. When it was asked about something said earlier, it couldn't find it and asked again.
- **Change:** a `search_chat` tool searches every chat message by its words, over any number of days, and returns the newest matches with who said them. Look-up tools no longer count as changes in the activity record.
- **Files:** `lib/mouse/tools.ts`, `lib/mouse/outcomes.ts`, `lib/mouse/agent.ts`, `lib/mouse/prompt.ts`

### Mouse can read the emails it sent · `68bfe2b`
- **Problem:** Mouse could see only the subject lines of its sent mail. Asked what it had told someone, it guessed or said it couldn't know.
- **Change:** `check_sent_mail` returns the full text of the newest five matches and can filter by subject.
- **Files:** `lib/mouse/tools.ts`

### Mouse remembers what it made · `240c4da`
- **Problem:** after each reply Mouse keeps a one-line record of what it did, but that record dropped the ids of anything it created. It could make a customer account and then fail to use it in the very next message.
- **Change:** that record now carries the name and id of whatever a tool made or found (`madeRefs` in `lib/mouse/agent.ts`).
- **Files:** `lib/mouse/agent.ts`, `tests/memory-refs.test.ts`

### Mouse finds records by name · `240c4da`
- **Problem:** some tools accepted only an internal id, and Mouse's context listed only accounts that already had activity, so a newly made account was invisible to it.
- **Change:**
  - Mouse's context lists every account with its id, and says when an email or address is missing.
  - The account tools take a name, matched the same way everywhere (`pickNamed` in `lib/stylists.ts`). A given id must match the name, and more than one match makes Mouse ask instead of picking.
- **Files:** `lib/mouse/tools.ts`, `lib/mouse/context.ts`, `lib/stylists.ts`

### A troubleshooting log · `e3733d2`
- **Problem:** when a tool failed or refused, or a turn stopped short, the only trace was whatever Mouse chose to say in its reply. Problems it glossed over were invisible to whoever maintains the code.
- **Change:**
  - After every run, code writes each failed or refused tool call and each unfinished turn to a `MouseIssue` table, with the tool, the error and the input. Repeats of the same failure count up on one row.
  - Mouse can add its own entry with `note_problem` (a tool that did something unexpected, data that contradicts itself). It emails nobody, and it doesn't count as having recorded something.
  - `scripts/troubleshooting.ts` prints the open log, the open "couldn't do" flags and support cases flagged as wrong, and marks entries fixed. The project instructions say to read it at the start of every session.
- **Files:** `lib/mouse/issues.ts`, `lib/mouse/agent.ts`, `lib/mouse/tools.ts`, `lib/mouse/outcomes.ts`, `lib/mouse/prompt.ts`, `scripts/troubleshooting.ts`, `prisma/schema.prisma` (`MouseIssue`), `tests/mouse-issues.test.ts`

### Says plainly when the AI account is out of credit · `5628346`
- **Problem:** when the Anthropic account ran out of credit, every chat answered only "The model connection failed", which reads as a glitch to retry, not a bill to pay. Support drafts said only that Mouse couldn't write one.
- **Change:** a credit refusal is recognised. The chat says Mouse is out of credit and where to top it up. Support drafts leave a note that says the same. The troubleshooting log gets one plain line, and the owner gets one email per outage (none if the log saw it in the last 12 hours).
- **Needs:** email, for the warning.
- **Files:** `lib/mouse/credit-text.ts`, `lib/mouse/credit.ts`, `lib/mouse/runner.ts`, `lib/mouse/agent.ts`, `lib/mouse/issues.ts`, `lib/support/draft.ts`, `lib/support/pass.ts`, `tests/runner.test.ts`, `tests/mouse-issues.test.ts`

### Catalogue split into stable and live cache blocks · `11c6832`
- **Problem:** the whole catalogue sat behind one five-minute cache mark, so it was written to the cache again on nearly every chat turn. Cache writes were most of the chat bill.
- **Change:**
  - The catalogue is built exactly as before, then cut at its "## " headings. Sections that rarely change (places, vendors, wholesale stores, people, printed-document defaults) go in a block with a one-hour cache mark. Everything else, including notes, the date, stock, orders and to-dos, goes in the five-minute block. No section is reworded, shortened or dropped.
  - If a stable heading appears twice (a note line that looks like a heading), everything goes in the live block.
  - Each run records, alongside its token usage, the size and a short hash of each block and each section: sizes only, no text.
- **Tests (`a9f9c90`):** every `## ` heading the catalogue builder can emit is read from its source, so a section added later is covered without editing the test. Each must land in a block with its text, notes must stay live, every stable heading must be one the builder really emits, and `### ` sub-headings never split a section.
- **Files:** `lib/mouse/context.ts` (`splitCatalog`, `buildCatalogParts`, `catalogStats`), `lib/mouse/cache-blocks.ts`, `lib/mouse/agent.ts`, `lib/mouse/runner.ts`, `tests/catalog-split.test.ts`

### Support: one tap sends an invoice the team asked for, and Send refuses a false invoice claim · `872430a`
- **Problem:** telling the support drafter "create an invoice for her and send it" only rewrote the email to say an invoice was coming; the drafter has no tools, so nothing made one, and the reply could go out claiming it.
- **Change:** when a team instruction asks to invoice or charge, the drafter names the item and size; code finds the product and variant in Shopify, takes Shopify's price, checks stock and the customer's name, and the card shows "Send invoice & reply". That tap has Shopify create and email the invoice (she adds shipping and pays; the order appears when she does), notes it on the case, then sends the reply; a second tap never makes a second invoice. Any reply that says an invoice was sent or is coming is refused at Send unless this case sent one or Shopify shows one for that email in the last fortnight.
- **Files:** `lib/support/reply.ts` (`claimsInvoice`, `pickInvoiceProduct`, `INVOICE_NOTE`, the drafter's `newInvoice`), `lib/support/draft.ts` (`resolveInvoice`, `DraftInvoice`), `app/(main)/support/actions.ts` (`invoiceAndReply`, the Send check), `app/ui/support-case.tsx`, `app/(main)/support/page.tsx`, `prisma/schema.prisma`, migration `20261007120000_support_draft_invoice`, `tests/support-invoice.test.ts`
- **Needs:** Shopify (draft orders and invoices); a database migration (one nullable column).

### Morning brief gets cover worked out in code · `f73f802`
- **Problem:** the morning brief (one model call, no tools) was given each item's stock and the open PO lines but only shop-wide sales totals, and is told never to invent a number, so it could only say it "can't see" whether a delivery covers a shortfall.
- **Change:** for everything oversold plus the lowest few, code works out stock now, sales a day (the forecast's own weighted rate), what is due on open POs for exactly that variant and when, and what is left once it lands (or how short it stays), and hands those lines to the brief to use as given.
- **Files:** `lib/mouse/brief-cover.ts` (`coverLine`), `lib/mouse/brief.ts`, `lib/forecast.ts` (`ratePerDay` exported), `tests/brief-cover.test.ts`
- **Needs:** nothing external.

### A read-only Sonnet lane for plain look-up questions, off by default · `e7b074c`
- **Problem:** every chat turn ran on the most expensive model at high effort, including one-line look-up questions.
- **Change:** behind `MOUSE_READ_LANE=1` (off unless set), code routes a chat turn (`routeChat`, no model) to Sonnet at medium effort only when it is a short, single, plain question with no action or record word in any form (irregular ones spelt out), no request or correction, no call for judgement, no attachment or file in play, not an answer to the assistant's own question and not from a page's note box; "think hard", "use Opus" and the like always go to Opus. The read lane gets ten look-up tools only, enforced three ways (tools offered, the runner's allow-list, a guard before any tool runs), and skips the follow-up rounds that exist to make writes happen. If Sonnet replies with the hand-off marker, is declined, fails a tool, stops early or says nothing, the turn is re-run as the unchanged Opus turn and only that answer is shown and saved; the attempt is kept only as cost. Every reply's usage records `route` (lane, reason, model, effort, any hand-off and the attempt's requests).
- **Files:** `lib/mouse/route.ts`, `lib/mouse/agent.ts` (`READ_LANE_TOOLS`, `readLaneGuard`, `whyOpus`, `readLaneTurn`, `toolsFor`, `chatTurn`), `lib/mouse/runner.ts` (`TurnRoute`), `tests/route.test.ts`, `tests/read-lane.test.ts`
- **Needs:** an environment variable to turn it on. Nothing external.

### keep_file scoped to the chat it was called from · `78749e8`
- **Problem:** `keep_file` picked the newest chat attachment in the whole app, so with two conversations going it could keep someone else's file, and any run with the default tool set could call it.
- **Change:** it only chooses an attachment sent in the calling chat thread (still the last half hour, still by filename when several), and with no eligible one saves nothing and asks for the file again. Tools listed in `CHAT_ONLY_TOOLS` are given only to a run that has a chat thread (`toolsFor`), so background, email, in-flight and to-do runs never see it; called without a thread it refuses. The Files upload form gained a Notes field that is saved with the file.
- **Files:** `lib/files.ts` (`chooseChatAttachment`, `keepChatFile`, `uploadFromForm`, `storedFileData`), `lib/mouse/tools.ts` (tool context), `lib/mouse/agent.ts` (`CHAT_ONLY_TOOLS`, `toolsFor`, `chatThreadId`), `app/api/files/route.ts`, `app/(main)/files/file-controls.tsx`, `tests/keep-file.test.ts`
- **Needs:** nothing external.

### Files area: documents kept for good, linked to records · `ce25ec5`
- **Problem:** a supplier's colour card or spec sheet had nowhere to live. Chat attachments are cleared after about two months, and nothing tied a document to the components or vendors it was about.
- **Change:** a Files page (under More) to upload PDFs and photos up to 4 MB, give each a title and notes, and link it to products, components and vendors; each linked row shows "Files: …" with a link that opens it. The assistant can keep a file just sent in chat (`keep_file`, not from email), sees a record's files in `open_record`, and can read one (`read_file`). A tool result carrying `fileForModel` goes to the model as the document or image itself, not JSON, and the bytes are redacted from the saved chat turn. Files are searchable. Bytes are stored in Postgres (no outside storage) and never cleared by the storage cleanup.
- **Files:** `lib/files.ts`, `app/(main)/files/` (page, `file-controls.tsx`, `actions.ts`), `app/api/files/route.ts` (multipart upload), `app/files/[id]/route.ts` (open), `app/ui/file-links.tsx`, the products, components and vendors pages and `app/ui/component-row.tsx`, `lib/mouse/runner.ts` (`toolResultContent`), `lib/mouse/tools.ts` (`keep_file`, `read_file`), `lib/mouse/records.ts`, `lib/mouse/outcomes.ts`, `lib/mouse/agent.ts`, `lib/mouse/team-mail.ts`, `lib/mouse/stale-notes.ts`, `lib/search.ts`, `app/ui/nav-bar.tsx`, `app/ui/jump.tsx` (opening a folded row on a fresh page load), `prisma/schema.prisma`, migration `20261007000000_stored_files`, `tests/files.test.ts`
- **Needs:** a database migration (two new tables). Nothing external.

### Recipe lines for one colour of a product · `a7c2e79`
- **Problem:** a bill-of-materials line could be limited to one size but not one colour, so a lining used only in the black version either charged every colour for it or had its quantity left blank.
- **Change:** `BomLine.colorway` (nullable; with `size` it means that colour in that size). The forecast counts the line against only the matching variants' sales, the component kickoff after a PO goes out counts only the matching variants ordered, and the recipe tool refuses a colour the product does not have and stores the product's own spelling. Shown as "(Black only)" on the Products page and in the assistant's context.
- **Files:** `lib/bom.ts` (`lineFits`, `lineScopeLabel`, `matchColorway`), `lib/forecast.ts`, `lib/mouse/component-kickoff.ts`, `lib/mouse/tools.ts` (`update_product_bom`, PO kickoff caller), `lib/mouse/context.ts`, `app/(main)/products/page.tsx`, `prisma/schema.prisma`, migration `20261006230000_bom_line_colorway`, `tests/bom-scope.test.ts`
- **Needs:** a database migration (additive column).

### Search box that opens the page at the closest hit · `8891d13`
- **Problem:** finding one vendor, component, PO or person meant knowing which page it lived on and unfolding lists by hand.
- **Change:** a search button in the top bar (beside More on desktop, top right on a phone). As you type it lists the closest records across products, components, vendors, POs, wholesale accounts, stylists, contacts, customers, open support cases and open to-dos, ranked exact name, then starts-with, then a word, then anywhere, then a near miss of a letter or two (never for numbers, so 1233 is not offered for PO 1234). Enter goes to the first. No model involved. The page opens at that row: rows carry `data-rec`, and a small client helper unfolds the `<details>` and button-toggled sections around it, scrolls to it and highlights it. Folded cards now keep their rows in the page, hidden, so they can be found.
- **Files:** `lib/search.ts`, `app/(main)/search-actions.ts`, `app/ui/search.tsx`, `app/ui/jump.tsx`, `app/ui/nav-bar.tsx`, `app/(main)/layout.tsx`, `app/ui/collapsible-card.tsx`, `app/ui/product-section.tsx`, the list pages and row components (`data-rec`), `app/globals.css`, `tests/search.test.ts`
- **Needs:** nothing external.

### Support drafts know the stock of what the customer ordered · `53840ca`
- **Problem:** an exchange for another size of something already delivered got no stock facts. Stock facts only covered unshipped items, and catalogue facts only covered products the customer named, so "can I get the new size?" left the drafter asking the team to confirm stock.
- **Change:** catalogue facts are now looked up from the subject, the customer's latest words and the products on their order (shipped or not), unless the order is not theirs. The drafting policy says to answer stock for an exchange from those facts (never a count) and leaves only the ship-before-return decision to a person.
- **Files:** `lib/support/draft.ts` (`catalogText`), `lib/support/reply.ts`, `tests/support-reply.test.ts`
- **Needs:** Shopify (live variant stock) and the support inbox.

### Notes as an index in chat, full notes on demand · `41322f6`
- **Problem:** every chat turn carried every current note in full (about 14,500 tokens), mostly about records the turn had nothing to do with.
- **Change:**
  - Chat's catalogue lists notes by subject: how many are current, when the newest was written, and how many were written before the latest count. Notes with no subject stay in full. Background runs keep the full notes, unchanged.
  - A read-only `open_record` tool returns one record (product, component, vendor, PO, production run, wholesale account, or a note subject) with every current note in full, the stale-count warning included. It finds a record only by exact id, PO number or exact full name; a name more than one record shares comes back as the candidates.
  - When a chat message names a record exactly (a PO number, an id, or a full name of four characters or more, longest name winning), code looks up its notes first and sends them as a separate block after the person's words, whole records only, within a size limit. Shared names are reported, not chosen between. Everyday words that are also free-text note subjects preload nothing.
  - The notes returned after a write were cut to 200 characters each; they now come whole within a size limit, with any more listed by id.
- **Files:** `lib/mouse/notes.ts`, `lib/mouse/records.ts`, `lib/mouse/context.ts`, `lib/mouse/agent.ts` (`turnContent`, `chatTurn`), `lib/mouse/tools.ts` (`open_record`), `lib/mouse/outcomes.ts`, `lib/mouse/stale-notes.ts`, `lib/mouse/prompt.ts`, `tests/notes-index.test.ts`

### Products and components as an index in chat, behind a switch · (this commit)
- **Problem:** after notes, the chat catalogue's Products and Components were the next largest part of every live context write (about 11,000 estimated tokens), and most turns need only a few records' recipes, costs or notes fields.
- **Change:** with `MOUSE_CATALOG_INDEX=1` (off by default, chat only; background runs unchanged):
  - Chat's Products keep each product's heading (name, id, style, status, retail), every colourway with its dye-house name and id, every variant count line and the kit line. The notes field, recipe lines and a known lead time are replaced by markers ("notes field on file", "recipe: 11 lines, 2 UNKNOWN qty"; an unknown lead time still says UNKNOWN). Components keep name, id, supplier name, stock by place, incoming, "bought per run", lead time UNKNOWN and ON NO PRODUCT. Category, supplier style number, cost and a known lead time move out. Each section says what is not shown and to use `open_record`.
  - In a chat turn reading the index, `open_record` on a product or component adds its full catalogue entry, the same lines the full catalogue prints, plus for a component which products use it and how much. This is asked for through the tool's run context (`ToolContext.catalogIndex`, set only by the chat turn), never by reading the switch, so background runs and the outside agent's no-tools answerer read records exactly as before even with the switch on.
  - Prefetch keeps its bound (at most 3 records, 8,000 characters, whole records only; the first is always shown whole). A named product or component now arrives with its full entry and notes. Anything past the bound is listed by id with an `open_record` pointer and what it may hold. Nothing is cut or dropped silently.
  - Product and component rendering moved into shared functions, so the catalogue, `open_record` and prefetch print identical lines. With the switch off, the catalogue, prefetch and `open_record` output are byte for byte what they were.
- **Files:** `lib/mouse/context.ts` (`productFullLines`, `productIndexLines`, `componentFullLine`, `componentIndexLine`, `catalogueEntries`, `catalogIndexOn`), `lib/mouse/records.ts`, `lib/mouse/notes.ts` (`prefetchBlock`), `lib/mouse/agent.ts` (`chatTurn`, `toolContextFor`), `lib/mouse/tools.ts` (`ToolContext`, `open_record`), `tests/catalog-index.test.ts`, `tests/catalog-index-context.test.ts`
- **Needs:** nothing new. Set `MOUSE_CATALOG_INDEX=1` to switch on; unset to roll back.

### Mouse asks instead of guessing quantities · `fa647db`
- **Problem:** asked to add one item to an order, Mouse misread the request and changed quantities nobody had mentioned.
- **Change:** the prompt rule on asking versus acting was tightened. A quantity nobody stated is a question, never a guess. A purchase order prints its "For" line only when the order is for a single product.
- **Files:** `lib/mouse/prompt.ts`, `lib/po-pdf.tsx`, `tests/po-for-line.test.ts`

### Plain text in chat, and tables drawn properly · `148f891`
- **Problem:** the chat window shows only bold text and links, so a markdown table Mouse wrote arrived as rows of pipes and dashes.
- **Change:**
  - The prompt says no tables, headings or asterisk bullets in chat. Counts by colour and size go one colour per line, total first: "Red, 30: XS 13, S 7, M 8, L 2."
  - Any table that still appears, including in old replies, is drawn as a real table that scrolls sideways on a phone.
- **Files:** `lib/mouse/prompt.ts`, `app/ui/chat.tsx`, `app/ui/page-chat.tsx`, `tests/render-mouse.test.ts`

---

## Talking to Mouse

### A "Tell Mouse" box on any page · `38ab457`
- **Problem:** people wanted to leave a thought or note while looking at a page, without going to the main chat.
- **Change:**
  - A one-line box (`PageChat`) can go at the top of any page. It talks to the same Mouse, which is told which page the note came from and says in one line what it did with it.
  - Each page keeps its own short conversation in that browser.
  - Notes on records with a single notes field are now added as a dated line (`addToNotes`) instead of replacing what's there. Mouse is never shown the existing notes, so replacing them would wipe them.
- **Files:** `app/ui/page-chat.tsx`, `app/api/chat/route.ts`, `lib/append-note.ts`, `lib/mouse/tools.ts`, `lib/mouse/prompt.ts`, `tests/append-note.test.ts`

### Mouse reads invoices and receipts sent by email · `5958cdb`
- **Problem:** Mouse could read a PDF or photo attached in the chat, but not one attached to an email.
- **Change:**
  - On email from a team member, Mouse fetches attached PDFs and photos (JPG, PNG, WEBP) and reads them like chat files. Limits: three files, each under 4MB, and anything skipped is named.
  - Attachments from anyone outside the team are never fetched.
  - Rule: an attached invoice or receipt is information. Mouse records what the sender's own words ask for (paid, received, a record-only order, the prices) and checks the file against the order it belongs to.
- **Needs:** email (Resend inbound).
- **Files:** `lib/inbound-body.ts`, `lib/mouse/nightly-pass.ts`, `tests/inbound-files.test.ts`

### Dismiss button on items filed for the developer · `54fb760`
- **Change:** items Mouse files for whoever maintains the code can be dismissed from the ToDo page.
- **Files:** `app/(main)/items/`

### Changing a to-do in place · `988e834`
- **Problem:** asked to mark an existing to-do urgent, the assistant had no tool for it, so it made an urgent copy and closed the original, losing its history.
- **Change:** an `update_todo` tool marks an open to-do or question urgent (or not), moves or clears its due date, or rewords it. Only what is passed changes. It refuses a closed item and hands back the open list when an id is mistyped.
- **Files:** `lib/mouse/tools.ts` (`update_todo`, `todoChanges`), `lib/mouse/agent.ts`, `app/ui/chat.tsx`, `tests/update-todo.test.ts`

### The last count is the last word · `988e834`
- **Problem:** a transfer took a place to 0 and a count minutes later set it to 2,000. The assistant saw both figures, logged them as a contradiction and did nothing.
- **Change:** the standing instructions say to read the item's ledger in order. The latest count at each place stands, and only what moved after it changes it. Only when the ledger cannot settle it does the assistant email the person who counts stock and ask for a count.
- **Files:** `lib/mouse/prompt.ts`

### Gifts from verified team email · `4bb2a00`
- **Problem:** a teammate emailing "send her a replacement at no charge" got "I couldn't do this": gifting was on the list of tools blocked from email, with the money and sending tools.
- **Change:** the gift tool runs from a verified team email (sent to the assistant, passing DMARC), and the email counts as the go-ahead. It is safe to allow because a gift only makes a $0 order that waits in the store for a person to make the shipping label. An address the teammate gives in their own email, or in mail they forward, may be used; a stranger's still may not. Invoices, refunds, purchase orders and outgoing mail stay blocked from email.
- **Files:** `lib/mouse/team-mail.ts` (`NOT_FROM_EMAIL`), `lib/mouse/nightly-pass.ts` (`APPLY_RULES`), `lib/mouse/tools.ts` (`gift_items`), `tests/team-mail.test.ts`

### Team email: write back only when it matters · `a141e49`
- **Problem:** every verified team email the assistant applied got a reply listing what it changed, even when the sender had simply passed on a fact. Routine updates made routine mail.
- **Change:** it records what the email says and writes back only for a concern, a question it needs answered, an answer they asked for, or something it could not do. Otherwise it stays silent and the change in the app is the record.
- **Needs:** email.
- **Files:** `lib/mouse/nightly-pass.ts` (`APPLY_RULES`)

### Research reports compare costs directly · `c83cffd`
- **Problem:** an outside research report said things were cheaper, but to know by how much the team had to look up what it pays now.
- **Change:** each task the agent reads carries `ourCosts`, what we pay now for every item it is about (its components, and those on its orders and products), from our own records. Reports carry `comparisons`, one per useful find, tied to an item by id, priced in the same unit, with a landed price where possible. The page shows each item with our price (from the records, not the agent's restatement), the price found and the difference, worked out in code only when both are in dollars per the same unit; otherwise both are shown side by side. A reported task can be sent back with a follow-up note (`send_back_to_muse`), which reopens it.
- **Files:** `lib/muse.ts` (`ourCosts`, `checkComparisons`, `compareRow`, `sameUnit`), `app/api/muse/tasks/[id]/route.ts`, `app/(main)/muse/page.tsx`, `lib/mouse/tools.ts`, `lib/mouse/team-mail.ts`, `prisma/schema.prisma` (`MuseTask.comparisons`), `docs/MUSE-API.md`, `tests/muse.test.ts`

### Handing research to an outside agent · `49ec1a8`
- **Problem:** some work needs the open web (finding a cheaper supplier worldwide, checking stock or lead times), which the assistant cannot do, and an outside research agent had no way to receive a task or ask about one.
- **Change:** the assistant can hand a task to an outside agent with a written brief, linked records and attached files (`hand_to_muse`), read what came back (`muse_tasks`) and close it. The agent polls a small key-protected API: list open tasks, read one, fetch its files, ask a question, post a report. Questions are answered by a model with no tools, from the brief and the task's own records only, or put to the team as an open question whose answer flows back. Reports are stored and shown as information and announced to whoever asked. The agent can change nothing else. Off until an API key of 32+ characters is set; limits on question count and size. A page lists the tasks, questions and reports.
- **Needs:** email (the report notice). Set `MUSE_API_KEY`.
- **Files:** `lib/muse.ts`, `app/api/muse/`, `app/(main)/muse/page.tsx`, `lib/mouse/tools.ts` (`hand_to_muse`, `muse_tasks`, `close_muse_task`), `lib/mouse/context.ts`, `lib/mouse/team-mail.ts`, `proxy.ts`, `prisma/schema.prisma` (`MuseTask`, `MuseQuestion`), `docs/MUSE-API.md`, `tests/muse.test.ts`

### Outside agent's key: forgiving about format, clear about what's wrong · `93d327e`
- **Problem:** the agent's first live call got a 401 with the key sent. A space or line break pasted into the hosting settings, "bearer" in lower case, or a key under 32 characters all gave the same 401, with no way to tell them apart.
- **Change:** both keys are trimmed before comparing. `Authorization: Bearer` in any case, or `X-API-Key`, is accepted. A key configured under 32 characters answers 503 saying so; a wrong key is still a 401.
- **Files:** `app/api/muse/_auth.ts`, `lib/muse.ts`, `docs/MUSE-API.md`, `tests/muse.test.ts`

---

## Selling and customers

### Message everyone waiting on a product · `0cbc580`, `b8bc779`, `5cd4ebb`, `7e10c59`, `2439eb0`, `67b9439`
- **Problem:** a brand needed to email every customer whose order was still waiting on one product (a pre-order running late). Shopify Email only reaches customers who signed up for marketing.
- **Change:**
  - A page (here a "Special" tab for one-off sends) finds every open order still waiting on chosen products and colours. Shopify is only read: no tags, no order edits.
  - A test send goes to yourself first, then the real send goes out in small batches. Each send is recorded per order, so a second tap or a resumed send never emails anyone twice. Failed sends are retried.
  - Each customer is greeted by a name that is really theirs. Code checks the first names on the account, card and parcel against the email address: the name in the email address wins, then a name they all agree on, then card and parcel agreeing. Initials are dropped, and names typed in all capitals or all lower case are fixed. If nothing settles it, the email says "Hi there".
- **Needs:** Shopify (orders, read-only), email (Resend).
- **Files:** `lib/waiting-notice.ts`, `app/(main)/special/`, `app/ui/waiting-notice.tsx`, `prisma/schema.prisma` (`CustomerNotice`), `tests/waiting-notice.test.ts`

### Pictures in a one-off email · `7e22b93`
- **Change:** a one-off email can carry pictures below the words, such as a signature or a collage, attached inline so mail apps show them. They come from a fixed list of files, and a missing file stops the send before anyone is emailed.
- **Needs:** email.
- **Files:** `lib/notice-pictures.ts`, `lib/waiting-notice.ts`, `lib/email.ts` (`contentId` on attachments), `next.config.ts`

### The main domain is only used when a person chooses it · `993ff07`
- **Problem:** a one-off customer email had to come from the brand's main address, but automated mail should stay on a separate sending subdomain, which keeps its reputation apart from the team's own email.
- **Change:** `sendEmail` refuses any From address on the main domain unless a person ticked it for that send.
- **Needs:** email.
- **Files:** `lib/email.ts`, `lib/waiting-notice.ts`

### A discount code is never offered twice to the same customer · `a606ebd`
- **Problem:** the support reply drafter saw only the current conversation, so it offered a once-per-customer code again to customers who already had it.
- **Change:** before drafting, code looks up whether the customer was offered the code in any earlier reply, or used it in Shopify, and tells the drafter. A draft that offers it anyway is flagged on the reply card.
- **Needs:** Shopify (order search), the support inbox.
- **Files:** `lib/support/draft.ts`, `lib/support/reply.ts`, `tests/support-reply.test.ts`

### The fast look-up lane can never answer worse than the full assistant · `5e4bf85`
- **Problem:** plain look-up questions go to a cheaper model that holds only look-up tools. If a look-up tool was added to the assistant but not to that lane, the lane could answer "there is no tool for that" when the full assistant could have answered. The lane's rules handed over for changes, files and doubt, but not for a missing tool. The lists of which tools look things up (the lane's, practice mode's, and the one that says a call was not a write) were kept by hand in three places and had already drifted.
- **Change:**
  - `lib/mouse/tool-kinds.ts` gives every tool one kind: in the lane; a look-up only the full model holds; a tool that changes things but also answers questions (a "list" action, or it settles records as it reads); or changes only. The lane's tool set, practice mode's set and the write check are all read from it.
  - A test fails on any tool with no kind, on a look-up kind outside the pinned lists, and on any tool the lane lacks that has no example questions the router sends to the full model.
  - The router sends a question needing one of those tools to the full model by code (`NEEDS_OPUS_TOOL`), not by the lane noticing. That covers a kept file, photo, PDF, colour card, tech pack, draft order, payment link, research report, the stylist stock or the line sheet's words.
  - The lane is told to hand over whenever it cannot fully answer, and never to say it can't. As a backstop, code hands over any lane answer that says "I can't", "I don't have a way" or "there is no tool" (`whyOpus`, reason `could-not-answer`). Over-matching only costs a full-model turn.
- **Files:** `lib/mouse/tool-kinds.ts`, `lib/mouse/agent.ts` (`READ_LANE_TOOLS`, `READ_LANE_LEAVES_TO_OPUS`, `READ_LANE_RULES`, `whyOpus`, `PRACTICE_TOOLS`), `lib/mouse/outcomes.ts`, `lib/mouse/route.ts` (`NEEDS_OPUS_TOOL`), `tests/tool-kinds.test.ts`, `tests/read-lane.test.ts`
- **Needs:** nothing.

### What went out on labels made on a day · `5e4bf85`, `5c55947`, `0451448`
- **Problem:** asked how many of one item, by size, were in the orders labelled on a given day, the assistant could not answer. Sales analytics has order dates, not label dates, and no tool listed orders by when their label was made.
- **Change:** a read-only `shipped_orders` tool. It takes a day or a range (Los Angeles), and optionally an exact product title and a colour or size. It returns quantities per variant with the order numbers. It reuses the shipped-packages reader the packing count already had, which now also carries the variant name. Voided labels and wholesale orders are left out. Each look-up reads every order updated since its first day, so two limits are checked before anything reaches the shop. A look-up covers at most 31 days, and a longer range is refused with the parts to ask in. It also starts no more than 90 days back. That second limit is temporary: older label history needs fulfilments kept in the app by a sync or webhook. It is deliberately not done with an upper `updated_at` bound, which would drop an order edited after its label was made. It is available in chat and in the read-only fast lane.
- **Files:** `lib/shipped-report.ts` (`tallyShipped`), `lib/integrations/shopify.ts` (variant on `ShippedOrder`), `lib/mouse/tools.ts`, `tests/shipped-orders.test.ts`
- **Needs:** Shopify (read_orders).
### A read-only cost-and-quality audit of the assistant's model use · `87e9460`, `02e72e8`
- **Problem:** there was no single way to see what the assistant costs, where the money goes, and whether a change helped. A cost figure was also easy to get wrong: Sonnet 5.5 and Opus 5.5 charge 0.05x input for cache reads, not the usual 0.1x. Stored tool results are cut for the record, so their length understates what the model actually read.
- **Change:** `scripts/cost-quality-audit.ts` reads the usage records and chat replies, writes nothing and calls no model. It reports:
  - cost and tokens by source and model, for a window against a baseline, and per Los Angeles day to set beside the provider's console;
  - the fast lane's attempts and hand-overs, stop reasons, requests, latency and cost per reply;
  - catalogue look-ups and prefetch hits;
  - every request of every reply that used the email look-up. Each row gives the raw token counts and the prompt's growth since the previous request, and marks where a second pass started. The email result is rebuilt in full from the same query, bounded at the reply's time.
- **Files:** `scripts/cost-quality-audit.ts`
- **Needs:** nothing.
### New products and colours on the shop come into the app by themselves · `c7085de`
- **Problem:** two new colours of an existing item went on sale in the shop as their own listings. The app never heard of them, so when a team member asked the assistant to move one to a separate stock list, it had nothing to move and asked a question instead. The nightly sync had seen the listings, but it only counted them.
- **Change:** each night, after the sync, every listing that is for sale in the shop and not in the app is brought in (`catchUpShopify`):
  - A new size or colour on a listing already in the app joins its product.
  - A listing whose sister colour is in the app comes in as its own product on the sister's style. Sisters are read from the shop's `custom.sister_colours` product metafield.
  - Anything else comes in as a new product, unless the app has something with a similar name. In that case a question is raised, once, naming the lookalikes. The assistant never guesses.
  - Drafts wait until they go on sale, and archived listings are left alone.
  - It only reads the shop.
- What arrived in the last 7 days is in the assistant's context (`arrivedFromShopify`), and the daily email lists what arrived since the last one.
- **Files:** `lib/shopify-catchup.ts`, `lib/integrations/shopify-sync.ts` (`unknownListings`), `app/api/cron/nightly/route.ts`, `lib/mouse/context.ts`, `tests/shopify-catchup.test.ts`
- **Needs:** Shopify (read_products); the `custom.sister_colours` metafield is optional.

### The daily email announces every app update once · `c7085de`
- **Problem:** changes the team would see went unannounced, or ran as a one-off line keyed to a date. If the email did not go out that day, or the change went live later than planned, the line was lost or came too early.
- **Change:** `lib/whats-new.ts` holds the team-facing updates, a sentence or two each, with the page they are on. Each edition of the daily email carries every line that no earlier edition's stored text contains, so an update is announced once, on the first morning after it is live. Below that it lists what came in from the shop since the last edition. A working rule in CLAUDE.md asks whoever ships a visible change to add its line in the same commit.
- **Files:** `lib/whats-new.ts` (`unannounced`), `lib/mouse/daily-cheese.ts` (`newLines`), `tests/daily-cheese-links.test.ts`, `CLAUDE.md`
- **Needs:** email.

### Email search returns a compact list; one email is opened by id · (this commit)
- **Problem:** the assistant's email search returned the 20 newest emails in full: 110,000 to 159,000 characters, or 81,000 to 124,000 tokens, each time. Every later step of the same reply sent all of it again. This was the largest avoidable cost in the audit. One reply searched twice, got the same 20 emails both times, and cost about five times a normal reply.
- **Change:**
  - The search (`query_status` "email") now returns a compact list. Each entry has the email's id, when it came, sender, recipient, subject, attachment names and count, a preview of its own new text (240 characters, quoted thread and forwarded history left out), and the length of the body. The whole result is capped at 12,000 characters, however long the emails are. If it would run over, the oldest entries are dropped and the result says so.
  - The search can be narrowed by sender and subject as well as by date.
  - A new read-only tool, `open_email`, opens exactly one email by its exact id and returns its complete text. An email with only HTML is read as text, which also fixes replies that used to come through empty. It refuses an empty, partial, multiple or unknown id before touching the database. Only one email may be opened per complete assistant turn, and the code enforces it, not just the tool's description. One allowance object is made for each message a person sends. Every pass that answers that message shares it: the cheap fast-lane attempt, the full-model turn it hands over to, and the follow-up passes. Only the full model holds `open_email`; the fast lane keeps the compact search. An email the fast lane opened would not travel with the hand-over, and the shared allowance would then stop the full model reading it. So the fast lane hands over whenever it needs an email's whole text. The router also sends a question that mentions mail and asks what it says ("what did her mail say about…") straight to the full model. A second `open_email`, in the same response, a later round or another pass, is refused with a read-only error before anything is read. A later message, and every scheduled or background run, gets a fresh allowance. Searches stay available. A malformed id never reaches the database, so it does not use up the one open.
  - Both leave customer mail out, as before.
  - Both tool descriptions tell the assistant to search first, answer from the list, open one email only for exact wording, and never open several in turn.
- **Measurement:** every tool call now records the size of the result the model was given (`resultChars`). For the two email tools, the stored copy keeps only email ids and sizes, never the text. The audit script rebuilds each past search to compare the old full result, the compact list and the cost of opening one. On real searches the list was 76–94% smaller.
- **Files:** `lib/email-lookup.ts`, `lib/mouse/tools.ts` (`query_status`, `open_email`), `lib/mouse/tool-kinds.ts`, `lib/mouse/route.ts` (`ASKS_EMAIL_BODY`), `lib/mouse/agent.ts`, `lib/mouse/nightly-pass.ts`, `lib/mouse/stale-notes.ts`, `lib/mouse/outcomes.ts` (`storedResult`, `resultChars`), `lib/mouse/runner.ts` and `lib/mouse/agent.ts` (the one-email-per-turn allowance), `scripts/cost-quality-audit.ts`, `tests/email-lookup.test.ts`
- **Needs:** email (inbound mail stored by the webhook).

### A size or colour swap is made in Shopify before the reply says so · `b719ad5`
- **Problem:** a customer asked to swap an unshipped item to another size, the team said yes, and the drafted reply promised it. The only button under it changed the address and sent the reply. The order still had the old size.
- **Change:**
  - The reply drafter names the swap (item, from, to). Code finds exactly one unshipped line and the wanted variant of the same product, and stores it with any problems.
  - One tap does the swap with a Shopify order edit (new variant added, old one restocked), changes the address too if the draft has one, then sends. If the swap would change the order's subtotal (a different price, or a discount on the old item), nothing is committed and the person is told to do it in Shopify.
  - Every send path refuses a reply that says an item changes to a size or colour the order doesn't show, while something is still waiting to ship.
- **Needs:** Shopify (`write_order_edits`), the support inbox.
- **Files:** `lib/support/reply.ts`, `lib/support/orders.ts`, `lib/support/draft.ts`, `app/(main)/support/`, `app/ui/support-case.tsx`, `prisma/schema.prisma` (`SupportCase.draftSwap`), `tests/support-swap.test.ts`

### Tell Mouse on a support case makes the change, not just the reply · `988e834`
- **Problem:** on a support case, "Tell Mouse" only reached the toolless reply drafter. Asked to record something about the customer or add a to-do, it rewrote the email and changed nothing.
- **Change:** when the instruction asks for a change in the app (a to-do, a note, stock, the calendar, a record about the customer), the full assistant makes it first, as the person who typed it. It is given only their words and facts checked by code: the customer's name only if it is plainly a name, their email only if it is plainly an address, the order number, the category, and our own records under that email. It never sees the customer's email. Tools that send, invoice or move money are withheld; those stay with the card's taps. What it did goes on the case as a note, and the reply is redrafted knowing it. A note filed from email can never pass for one of these.
- **Change:** the reply drafter is shown the sender's own records, matched by email: open to-dos naming them, plus any brand-specific record kept on that email (here, items on loan; leave that part out or swap in your own).
- **Needs:** the support inbox (email).
- **Files:** `lib/support/tell.ts`, `app/(main)/support/actions.ts` (`tellMouse`, `actOnCase`), `app/(main)/support/page.tsx` (`maxDuration`), `lib/support/draft.ts`, `tests/support-tell.test.ts`

---

## Stock and orders

### Orders placed in packs or rolls are counted in single units · `3db36c4`
- **Problem:** a PO ordered stickers by the roll ("6 roll (500/roll)") while stock counts single stickers. Every figure that read the order took 6 rolls as 6 stickers: the forecast said 6 on order and short, and when 3,000 stickers arrived the receipt was refused as more than the order owed.
- **Change:** a PO line's quantity is converted to the component's counting unit, using the pack size the line states ("500/roll") or the component's own purchase unit and units per purchase unit. What a PO still owes, receipts, reversals and the incoming figure the forecast uses all go through it. A line with no conversion is read as it is, as before.
- **Files:** `lib/po-units.ts`, `lib/po-receipts.ts`, `lib/forecast.ts`, `tests/po-units.test.ts`

### Recipe lines for one size only · `3db36c4`
- **Problem:** a component used only by one size of a product (a size 2 label on size 2 garments) could only be recorded for the whole product, so stock and the forecast could not tell sizes apart.
- **Change:** a recipe line can carry a size. The forecast works out that line's usage from that size's sales only. Mouse can set it, and sees "(size 2 only)" in its context.
- **Files:** `prisma/schema.prisma` (`BomLine.size`), `lib/forecast.ts`, `lib/mouse/tools.ts` (`update_product_bom`), `lib/mouse/context.ts`

### A first delivery of something not on Shopify sets its stock · `988e834`
- **Problem:** a product made in the app and never listed on Shopify starts with stock unknown. Its first delivery was added to unknown, which stays unknown, so it read UNKNOWN on hand through gifts and wholesale shipments until someone counted it.
- **Change:** the first stock entry for a variant that has none, is not on Shopify, and is a delivery sets the count to what arrived. Anything else on an unknown count still stays unknown, and the tool now tells the assistant to ask for a count when it does.
- **Files:** `lib/stock-push.ts` (`localNextCount`), `lib/mouse/tools.ts` (`log_inventory_event`), `tests/stock-push.test.ts`

### PO PDF test reads letter-spaced headings · `988e834`
- **Problem:** the bilingual PO test failed because `pdftotext` reads the letter-spaced 7pt column headings as "A RT I C O L O". The document itself was right.
- **Change:** the check ignores spacing.
- **Files:** `tests/po-pdf.test.ts`

### No component left on no product · `1360ed7`
- **Problem:** the assistant created components named for their products ("Black leather (Tote)") but never added them to any product's recipe, so they never showed on the product and the forecast could not count them. Sixteen built up unnoticed in five days; the page's own "not on a product yet" list was not enough.
- **Change:** `create_component` takes the product (and colour or size) it goes into and adds the recipe line in the same step, quantity unknown unless given; without one, it tells the assistant to ask. The assistant's context marks every non-packaging component on no product and lists them each turn, telling it to ask rather than guess. The daily email carries a line while any has sat on no product for over a day.
- **Files:** `lib/mouse/tools.ts` (`create_component`), `lib/bom.ts` (`onNoProduct`), `lib/mouse/context.ts`, `lib/mouse/daily-cheese.ts`, `tests/on-no-product.test.ts`

### A PO prints the supplier's own wording · `3e99c33`
- **Problem:** a supplier wanted their own catalogue description and colour number on the order. The component tools had no field for it, so the assistant pushed the whole description into the supplier's style number, and the PO still printed our internal name beside it.
- **Change:** `create_component` and `update_component` take `vendorDescription`, the supplier's words only, which the PO page and PDF print in place of our name. `vendorSku` holds the number alone. A blank description counts as none, so no empty line prints.
- **Files:** `lib/mouse/tools.ts`, `app/po/[poNumber]/page.tsx`, `lib/po-pdf.tsx`

### Ping a teammate about an entry · `39b073d`
- **Change:** stylist requests and pulls have Ping buttons for two teammates. Tapping one opens a one-line optional note; sending emails them what the entry is (who, what, dates, what is still out), the note, and a link that opens the page at that entry. Built on the same send-to-teammate function as the assistant's corner items, from the person who tapped to the teammate's address on file.
- **Needs:** email.
- **Files:** `app/(main)/corner-actions.ts` (`emailTeammate`), `app/(main)/stylists/actions.ts` (`pingAbout`), `app/(main)/stylists/stylist-controls.tsx` (`PingButtons`), `app/(main)/stylists/page.tsx`

### Charge lines never hold an order open · `6445ca3`
- **Problem:** an order counted as fully received only when every line was, and a shipping, tax or fee line never "arrives", so an order with one stayed part-received for good after its goods came in.
- **Change:** a line with no component or product whose wording is a charge (shipping, handling, freight, tax, duty, fee, surcharge, discount, deposit, setup) is left out of the received check and of the close-out shortfall. Free-text lines for goods are unaffected.
- **Files:** `lib/po-receipts.ts` (`isChargeLine`), `lib/po-close.ts`, `tests/po-charge-lines.test.ts`

### Shipping supplies come off as orders ship · `9ce0b26`
- **Problem:** mailers, envelopes, boxes, tape and the rest stayed at their last hand count for weeks, as if nothing had shipped, so nothing could warn that they were running low.
- **Change:** a nightly step reads the packages shipped from Shopify (one per successful fulfilment, so an order sent in two parts is two packages; wholesale left out; cancelled fulfilments ignored) and takes each finished day's use off the studio's stock with packing rules: per item for things packed in their own container, and per package for the rest by how many loose items it holds (mailer, then large envelope, then box), plus per-package extras (an insert card, a fraction of a roll of tape). Entries are `USED`, marked as estimates, dated by the day they are for, and only ever cover days after the latest hand count, so a count resets them. The forecast takes these supplies' daily use from the last 28 days of deductions rather than from recipes, which would count the same boxes twice. Note: a Shopify order search of "A B OR A C" did not mean what it looked like and lost most orders; it now asks for orders changed since a day and filters fulfilments in code.
- **Needs:** Shopify.
- **Files:** `lib/packing.ts`, `lib/integrations/shopify.ts` (`fetchShippedOrders`, `packagesFrom`), `app/api/cron/nightly/route.ts`, `lib/forecast.ts`, `lib/mouse/tools.ts` (`writeEvent` exported, SYSTEM source), `lib/mouse/prompt.ts`, `tests/packing.test.ts`

### A recipe line per size or colour · `f63e6e0`, `edccf09`
- **Problem:** a product's recipe held one line per component, so a material used in different amounts by size (3.44 sq ft of leather in the small bag, 4.48 in the larger) could not be recorded: the second figure overwrote the first. The forecast also read only the first line it found.
- **Change:** one line per component per size and colour (unique index `NULLS NOT DISTINCT`, so two all-variants lines still clash). The recipe tool finds a line by component and scope, turns an all-variants placeholder with no amount into the scoped line, and refuses to put an all-variants line with an amount beside a scoped one, since that would count those variants twice. The forecast adds every line for a component, each over the variants it fits. The assistant is told that leather "feet" means square feet and to use invoice square feet per skin as the estimate when converting. It never converts skins to finished bags without the square footage from the invoice, since skins vary in size; it asks instead (`edccf09`).
- **Files:** `prisma/schema.prisma`, `prisma/migrations/20261007200000_bom_line_per_scope`, `lib/bom.ts` (`pickBomLine`), `lib/mouse/tools.ts` (`update_product_bom`), `lib/forecast.ts`, `lib/mouse/prompt.ts`, `tests/bom-lines.test.ts`

---

## Wholesale

### Wholesale invoice with sales tax, only when asked · `bf39bac`, `240c4da`
- **Change:**
  - Wholesale invoices are tax-free by default. Saying "with sales tax" makes Shopify work out tax for the store's address, and a draft with tax and no address on file is refused up front.
  - A charge named on a handed-over order goes on as "Delivery".
  - Every draft now states its tax setting explicitly, because Shopify keeps a revised draft's old setting when the field is left out.
- **Needs:** Shopify (draft orders).
- **Files:** `lib/mouse/tools.ts`, `lib/mouse/prompt.ts`, `lib/live-sale.ts`

### Line sheet words: add, don't overwrite · `e3733d2`
- **Problem:** told to add shipping terms to the line sheet, Mouse set the footnote to them, and the footnote that was there disappeared. It had never been shown the existing words.
- **Change:** listing the line sheet shows the words around the table; changing one reports what it was and what it is now; `add: true` puts a new line under what is there. In Excel each footnote line is its own row.
- **Files:** `lib/mouse/tools.ts` (`update_line_sheet`), `lib/line-sheet-xlsx.ts`

### Line sheet as Excel, beside the PDF · `2e219fb`
- **Change:** the wholesale line sheet downloads as an Excel file with the same rows as the PDF. Prices are numbers, not text, with an "up to" column for price ranges, and stock counts never appear. Emailing the sheet to a store attaches both files.
- **Files:** `lib/line-sheet-xlsx.ts`, `app/wholesale/line-sheet/xlsx/route.ts`, `lib/line-sheet.tsx`, `tests/line-sheet-xlsx.test.ts`. New dependency: `exceljs`.

### Line sheet: no commission column; terms and fees before press · `aac7f59`, `6ebfc0e`
- **Problem:** the line sheet printed a commission column, which never belongs on a sheet stores see. The footnote (minimum-order asterisk, shipping fees) printed last, under the contact and press lines.
- **Change:** commission is gone from the PDF (its width goes to the description), the Excel copy, the row editor and the assistant's line sheet tool. The database column stays, unread, so nothing needs migrating. The footnote now sits straight under the table, before press, in both the PDF and Excel.
- **Files:** `lib/line-sheet.tsx`, `lib/line-sheet-xlsx.ts`, `app/(main)/wholesale/` (actions, line-sheet-row, page), `lib/mouse/tools.ts`, `tests/line-sheet-xlsx.test.ts`

### New products join the line sheet, with a suggested wholesale price · `0e6f928`, `cf8532e`
- **Change:** a product that goes on sale joins the wholesale line sheet straight away. If it has no wholesale price, Mouse asks for one and suggests a figure from what similar products sell at wholesale against retail.
- **Needs:** Shopify (product sync).
- **Files:** `lib/line-sheet.tsx`, `lib/mouse/agent.ts`, `tests/line-sheet.test.ts`

---

## Layout

### Only pressing customer support on the home page · `788e0a6`
- **Change:** the home page shows customer support only when a case is pressing, as one line in the alerts; everything else waits on the Support page. The tab badge counts pressing cases too.
- **Files:** `app/(main)/page.tsx`, `app/ui/nav.tsx`

### One main button per card · `43c5d29`
- **Problem:** two equally loud buttons on a support card, and the one tapped did less than the reply promised.
- **Change:** when a reply is drafted, Close and any second order action drop to an outline. Only the action that does what the reply says stays filled.
- **Files:** `app/ui/support-case.tsx`

### Urgent to-dos first, in pink · `e3733d2`
- **Change:** questions and to-dos that are marked urgent, due today, overdue or inside their reminder window sort to the top of every list and show in pink. The ToDo tab badge counts the same set.
- **Files:** `lib/pressing.ts`, `app/ui/item-row.tsx`, `app/(main)/items/page.tsx`, `app/(main)/page.tsx`, `app/ui/nav.tsx`, `tests/pressing.test.ts`

### Counts on the tabs · `43c5d29`
- **Change:** the tab bar shows a small count: to-dos and questions due today or overdue, and pressing support cases (on More on a phone). Nothing at zero. Counting everything open made a badge of 50 that nobody reads.
- **Files:** `app/ui/nav.tsx`, `app/ui/nav-bar.tsx`

### Product photos from Shopify · `43c5d29`
- **Change:** a small photo beside each product on Products and each piece on a stylist request, from the image already synced on each variant. Shopify's image CDN is asked for a small copy.
- **Needs:** Shopify (product sync).
- **Files:** `app/ui/primitives.tsx` (`Thumb`), `app/(main)/products/page.tsx`, `app/(main)/stylists/page.tsx`, `lib/stylist-stock.ts`

### Links in the daily email · `c15af59`
- **Problem:** the daily email listed what needed doing, but to act on a line you had to open the app and find it.
- **Change:** each line links to where it is dealt with: a to-do to its row on the items page, a purchase order to its own page, a run at a maker to its product's row, support and the tidy-up to their pages. The plain-text version prints the link under each line. A one-off note can be shown at the top of a chosen day's edition, fixed text keyed by date (`NEWS`), used here to say the lines are now links.
- **Files:** `lib/mouse/daily-cheese.ts` (`APP`, `sentenceHtml`, `newsFor`), `tests/daily-cheese-links.test.ts`

---

## Shopify and pages

### Shopify sync ignores archived listings · `46f5772`
- **Problem:** an old archived listing kept showing up as a product to sort out.
- **Change:** archived listings are skipped, as drafts already were.
- **Needs:** Shopify.
- **Files:** `lib/integrations/shopify-sync.ts`, `lib/mouse/tools.ts`

### Products page A to Z · `30cc04d`
- **Change:** products are sorted alphabetically within each group.
- **Files:** `app/(main)/products/page.tsx`

### Add a file from a product's own row · `d4ac71b`
- **Problem:** tech packs and spec sheets could only be uploaded from the Files page, then linked by hand, so people looked for them on the product and never found a way to add one there.
- **Change:** every product's fold shows its files (or "No files yet") and "+ Add a file", which uploads to Files already linked to that product. The closed line shows "· N files". `AddFileTo` works for components and vendors too. The upload code is shared with the Files page (`postFile`).
- **Files:** `app/(main)/files/file-controls.tsx`, `app/(main)/products/page.tsx`
- **Needs:** nothing beyond Files itself (no Shopify, no email).

### Style numbers and SKUs, with sent purchase orders frozen · `3bfd723`…`da83dd0` (seven commits)
- **Problem:** a brand moving to style numbers (a pattern code like TP101, SKUs nested as STYLE-COLOUR-SIZE) needs them stored, shown, checked and reported, without rewriting purchase orders already sent: the PO page and PDF read a variant's SKU live, so any SKU change would silently reprint every sent order.
- **Change:**
  - Sent POs: a variant line is frozen (SKU, name, colour, size, photo) when its order leaves draft; a draft reads live; a failed or dry-run send undoes the freeze; a resend never overwrites; a deliberate revision re-freezes that line. Backfill script, and a before/after render check (PDF text and page HTML) for every sent PO.
  - Data: Style (number never reused or deleted; statuses incl. PROPOSED and RETIRED), StyleCode (category, colour, size; CONFIRMED or PROPOSED), product style link, variant new SKU (unique) with its codes, old SKU untouched.
  - Rules in code: SKU regex and equality to style-colour-size, uniqueness, next number in a category (highest ever used plus one), size names to codes; a new code or number is PROPOSED with a question; only named people can confirm (checked against who is asking).
  - Seeding from CSVs, matched on product, colour and size (never forced; unmatched and ambiguous become questions).
  - Display: one setting (new with old in brackets, or new only); style numbers and SKU lists on Products; SKUs on the PO list; search on style number, old and new SKU; the assistant's catalogue and open_record carry them.
  - Kits: a product made up of other products (body plus same-colour part); availability is the lower of the parts, unknown if any count is, with the shared part's pool said plainly. Not a recipe; moves no stock.
  - Report: products without a style, missing codes or SKUs, SKUs that fail the format (app and the e-commerce platform), open PO lines without a style, proposals waiting; one line when nothing is outstanding. In the daily email, the context snapshot and the assistant's context.
  - Partner reference: printable page and PDF of confirmed styles and codes only, and how to read a SKU; behind sign-in.
- **Files:** `lib/po-snapshot.ts`, `lib/style-system.ts`, `lib/style-admin.ts`, `lib/style-report.ts`, `lib/style-reference.ts`, `lib/style-reference-pdf.tsx`, `lib/kits.ts`, `app/styles/`, `app/(main)/products/` (page, actions, sku-mode), `app/(main)/purchase-orders/page.tsx`, `app/po/[poNumber]/` (page, pdf-button), `lib/po-pdf.tsx`, `lib/search.ts`, `lib/mouse/tools.ts` (create_product pattern, style_numbers, create_colorway colour code, send/update PO freezing), `lib/mouse/context.ts`, `lib/mouse/records.ts`, `lib/mouse/prompt.ts`, `lib/mouse/daily-cheese.ts`, `lib/shopify-import.ts`, `lib/integrations/shopify-sync.ts`, `scripts/seed-style-system.ts`, `scripts/freeze-sent-pos.ts`, `scripts/po-render-capture.ts`, `prisma/migrations/20261008150000_style_system`, tests `style-system`, `po-snapshot`, `kits`.
- **Needs:** Shopify only to read each variant's SKU in the nightly sync (read only). No email.
- **Follow-ups:**
  - `b8365b1`: the line sheet carries style numbers (under the item in the PDF, its own Style column in Excel, beside the item on the wholesale page; a PROPOSED style prints nothing). The partner reference PDF and page gain a product photo per style (the first image, preferring a live product), the category and size code lists, and "in development" marks; the Products page links both from the top. Files: `lib/line-sheet.tsx`, `lib/line-sheet-xlsx.ts`, `app/(main)/wholesale/page.tsx`, `lib/style-reference.ts`, `lib/style-reference-pdf.tsx`, `app/styles/page.tsx`, `app/(main)/products/page.tsx`, `tests/line-sheet-xlsx.test.ts`.
  - `198eed5`: a rollback for switching the store's SKUs. Before the switch, every variant (product, handle, variant id, title, SKU, inventory item id) is backed up to CSV. `scripts/restore-shopify-skus.ts` puts the SKUs back from that file, the SKU field only, skips any already as backed up, and is a dry run unless told otherwise. The switch itself went through Shopify's `productVariantsBulkUpdate` per product with only `inventoryItem.sku` and `allowPartialUpdates: false`, then a re-read checked titles, prices, stock and SKU uniqueness against the backup. Needs Shopify (write products).
  - Changing a colour's code after SKUs exist (`a9292d4`): when a colourway's colour code is changed and the new code confirmed, the SKU tool now rebuilds that colourway's variant SKUs from it (before, it only filled missing SKUs and reported nothing, so the old code stayed). Until the new code is confirmed it says which SKUs are waiting and what they still read. It also lists any rebuilt SKU that differs from what the e-commerce platform shows, since the app does not write SKUs there. Confirming a style that is already confirmed now says its status (draft, development) is its stage, not its approval. Files: `lib/style-system.ts` (`planSkus`), `lib/style-admin.ts`, `lib/mouse/tools.ts` (assign_skus description), `tests/style-system.test.ts`. No Shopify writes, no email.

### Ask Anthropic why a request missed the prompt cache · diagnostics only, behind a flag · `99ca93a`, `21ea1d1`
- **Problem:** about half of a week's chat spend was the assistant's whole context being written to the prompt cache again. Most of those rewrites came within five minutes of the previous request, so expiry alone did not explain them, and nothing said which part of the prefix had changed.
- **Change:** with `MOUSE_CACHE_DIAGNOSTICS=1` (off by default), interactive chat requests carry Anthropic's `diagnostics` object (GA, no beta header) naming the previous response in the same chain: same chat thread, source, model, lane and the effort the request actually ran at. Two threads are never compared as if they were consecutive turns, and an effort drop mid-turn starts its own chain. Each request's usage record keeps its chain, response id, the id compared with, the effort, and Anthropic's verdict (`model_changed`, `system_changed`, `tools_changed`, `messages_changed`, `previous_message_not_found`, `unavailable`, pending or no divergence) with its missed-token estimate. Each run, read-lane attempts included, keeps 12-character hashes of every prefix block (tools, rules, extra rules, practice rules, stable and live catalogue). `scripts/cache-diagnostics.ts [hours]` sums it up and pins each first request's change on the blocks that differ from the exact response it was compared with. No prompt text, tool input or reply is stored. If the API ever refuses the field, the request goes again without it and is recorded as `request-refused`. Background runs are left out (nowhere durable to keep their records). Effort is now recorded on every request, flag or not. Nothing about the prompt, tools, model or settings changes.
- **Files:** `lib/mouse/cache-diagnostics.ts`, `lib/mouse/runner.ts`, `lib/mouse/agent.ts`, `scripts/cache-diagnostics.ts`, `tests/cache-diagnostics.test.ts`.
- **Needs:** nothing beyond the Anthropic API (first-party only; not on Bedrock or Vertex). No Shopify, no email.

### Put an email on an order made without one · set_order_email · `bbde245`
- **Problem:** an order made by hand (a gift, a phone order) can be created with no customer email, so the person gets no shipping notification, and the assistant had no way to add one afterwards.
- **Change:** a `set_order_email` tool sets the email on an e-commerce order by its number, and on the order's customer record only when that has none. It never replaces an email a customer record already has (that moves their account and future mail), and says so instead. Allowed from chat and from a verified team email (it is not in `NOT_FROM_EMAIL`); never from untrusted mail, which only proposes. The address is checked for shape first; "already taken" by another customer is reported, not forced.
- **Files:** `lib/shopify-email.ts`, `lib/mouse/tools.ts`, `lib/mouse/tool-kinds.ts`, `lib/mouse/team-mail.ts` (comment), `tests/shopify-email.test.ts`.
- **Needs:** Shopify with write access to orders and customers. No email sent.

### Support finds an order by the customer's name or another address they give · `1dfe5ef`
- **Problem:** a customer writing from an address the order was not placed under (or about an order placed with no email at all, phone only) was told there was no order, even after giving their name and the other address.
- **Change:** when the sender's address and any quoted order number find nothing, the support lookup (read-only) tries any other email address written in the message, then the customer's name: a full name as signed must match the order's first and last name; a first name alone also needs the order's last name inside the sender's address. One match becomes the case's order, marked as found by name or other address, with a note; several are listed for the team and none is picked. Changes to the order still check the sender at the tap. The toolless sorter now also returns the full name as signed. Note: the platform's order search finds nothing for a quoted name, so the name is searched as plain words.
- **Files:** `lib/support/core.ts` (`orderUnderName`, `mentionedEmails`, `nameWords`, `fullName` in the verdict), `lib/support/orders.ts` (`findOrderByName`), `lib/support/pass.ts`, `tests/support-core.test.ts`.
- **Needs:** Shopify (read orders). No email sent.

### Wholesale-only variants on a product that is also sold online · `4840139`
- **Problem:** a product listed on the e-commerce platform could only get new variants there, so a colour sold only wholesale (never online) could not be set up at all, and could not carry a SKU or a wholesale price.
- **Change:** `create_product_variants` takes `wholesaleOnly: true` with the colourways named. It is allowed only when none of those colourways already has a platform variant on the product (a colour sold online is still made on the platform). The variant lives in the app alone, so nothing can drift. SKUs are assigned as for any variant.
- **Files:** `lib/mouse/tools.ts` (`wholesaleOnlyProblem`, create_product_variants), `tests/wholesale-only-variants.test.ts`.
- **Needs:** nothing beyond the app.

### Receive texts on a Telnyx number (first step toward WhatsApp) · `cd86f87`
- **Problem:** connecting a new number to WhatsApp needs a one-time code sent to that number, and a number bought from Telnyx has nowhere to show an incoming text unless something receives Telnyx's webhook.
- **Change:** `/api/telnyx` receives Telnyx `message.received` webhooks and stores the message (sender, recipient, text, channel) in `TelnyxMessage`. Nothing else happens: it never runs the assistant or changes data. With `TELNYX_PUBLIC_KEY` set, only requests with a valid, fresh ed25519 signature are kept; before that, messages are kept and marked unsigned. Other events are acknowledged and dropped.
- **Files:** `lib/telnyx.ts`, `app/api/telnyx/route.ts`, `proxy.ts` (public path), `prisma/schema.prisma` + migration `20261012190000_telnyx_message`, `tests/telnyx.test.ts`.
- **Needs:** a Telnyx number on a messaging profile whose inbound webhook points at `/api/telnyx`. No email.

### The assistant sees line sheet descriptions when it lists the sheet · `66d14c9`
- **Problem:** `update_line_sheet` "list" returned prices and availability but not each row's description, sizing or minimum, so asked to "use the same description as the small size", the assistant had nothing to copy and the new rows were never added.
- **Change:** the list includes `description`, `sizing` and `minOrder`. File: `lib/mouse/tools.ts`. Needs nothing.

### Your conversation follows you between phone and desktop · `aabf5e0`
- **Problem:** each device remembered its own last chat with the assistant, so a conversation started on the phone was not there at the desk.
- **Change:** a main-chat conversation is tagged with the person who writes in it (personal sign-in only; page boxes are not tagged). The chat opens on that person's most recent conversation from any device, and picks up anything newer when the app comes back into view. "New conversation" on a device hides older ones there until something newer is said. Shared-password sign-ins keep the old per-device behaviour.
- **Files:** `prisma/schema.prisma` (ChatThread.personId) + migration `20261012210000_chat_thread_person`, `app/api/chat/route.ts` (`?latest=1`, tagging), `app/ui/chat.tsx`.
- **Needs:** personal sign-in links. Nothing else.

### Photos for colours that are not on the online store · `257a9ae`
- **Problem:** a purchase order line showed a photo only when the variant had one from the e-commerce platform, so wholesale-only and in-development colours went to the supplier as text beside photo lines.
- **Change:** a variant without a photo shows the best one the app has: another size of the same colour, then the line sheet's photo of that colour; never another colour's. The assistant's `set_colour_photo` keeps a photo sent in chat in Files and sets it on that colour's app-only variants (refused for a colour sold online, and not from email). App photos are served at `/api/photo/<id>` behind sign-in and inlined into the PO PDF, which is drawn on the server. Sent orders freeze the photo with the line as before.
- **Files:** `lib/variant-photos.ts`, `app/api/photo/[id]/route.ts`, `lib/po-pdf.tsx`, `lib/po-snapshot.ts`, `app/po/[poNumber]/page.tsx`, `lib/files.ts`, `lib/mouse/tools.ts`, `lib/mouse/tool-kinds.ts`, `lib/mouse/team-mail.ts`, `tests/variant-photos.test.ts`.
- **Needs:** nothing beyond the app.

### New line sheet rows go beside their style · `257a9ae`
- **Problem:** a product added as its own listing in a new colour (a belt in Black) was placed at the end of the line sheet, far from the rest of its style.
- **Change:** a new row goes after its own product's rows, else after another product of the same style, else at the end; when there is no gap, the rows below move down to make one. File: `lib/line-sheet.tsx`. Needs nothing.

### Price in the buying unit, with the counting unit beside it; changing a counting unit safely · `8a517a7`
- **Problem:** a material bought in one unit and counted in another (fabric sold by the metre, cut in yards per garment) showed only the price per counting unit, and the assistant could not change a component's counting unit at all.
- **Change:** the Components page shows the price per purchase unit with the per-counting-unit price beside it (`$12.24/metre · $11.19/yard`), from `purchaseUnitPrice` in `lib/po-units.ts`. `update_component` takes `unitOfMeasure`, refused once any count, event or order line is recorded in the old unit (they would silently change meaning); on success it names the recipe amounts that now read in the new unit so they get converted.
- **Files:** `lib/po-units.ts`, `app/ui/component-row.tsx`, `app/(main)/components/page.tsx`, `lib/mouse/tools.ts` (`unitChangeProblem`), `tests/component-units.test.ts`. Needs nothing.

### The assistant on WhatsApp, for the team only · `0942a3c`
- **Problem:** the team wanted to reach the assistant from WhatsApp, cheaply, without opening the app.
- **Change:** `/api/telnyx` answers a WhatsApp message (via Telnyx) when Telnyx signed it (`TELNYX_PUBLIC_KEY`) and it comes from a team member's phone on file. The message goes into that person's latest app conversation (never a practice one), the assistant's turn runs as in the app chat under that person, the reply is saved there and sent back on WhatsApp (markdown adapted, long replies split under WhatsApp's limit). It runs after the webhook is acknowledged (`after()`), once per message even if Telnyx retries. Anyone else's message is stored and nothing more; photos are not handled yet. Sending respects `EMAIL_DRY_RUN`.
- **Files:** `lib/whatsapp.ts`, `lib/telnyx.ts`, `app/api/telnyx/route.ts`, `tests/whatsapp.test.ts`, `tests/telnyx.test.ts`.
- **Needs:** a Telnyx number connected to WhatsApp, its messaging profile webhook at `/api/telnyx`, and `TELNYX_API_KEY`, `TELNYX_PUBLIC_KEY` (and optionally `WHATSAPP_FROM`) set by hand. Phone numbers on the team's person records.

### Split the fastest-changing context sections behind their own cache mark · behind a flag, validated · `78084f8`, `c5b8acd`, `94c3ba0`
- **Problem:** cache diagnostics (entry above) showed the assistant's live context block, about 42,000 tokens under one five-minute cache mark, written to the cache again on most chat turns. Nearly always the turn itself had just changed a to-do, a note or an order, and one changed line anywhere in the block meant paying to write all of it again. Matching each turn to the exact response it was compared with, about half of those rewrites changed only the small, fast-moving sections.
- **Change:** with `MOUSE_CACHE_LIVE_TAIL=1` (off by default), seven small sections that change most (forecasts, alerts, calendar, money, scheduled emails, open questions and to-dos, customer support; about 5,700 tokens) move to the end of the live block behind a fourth five-minute cache mark (`TAIL_SECTIONS` in `lib/mouse/context.ts`). Whole sections move, byte for byte, each block keeping the catalogue's own order; if a tail heading appears twice (text that looks like a section), nothing moves. A change in the tail leaves the head readable from cache; a change in the head rewrites head and tail, as before. Usage records and cache-diagnostics prefix hashes gain the tail block.
- **Scope of the first rollout:** interactive chat only (the app chat, the quick-say box, WhatsApp). `runAgent` takes an explicit `liveTail` option, off unless set, and only `chatTurn` sets it from the flag, so background, nightly and email runs keep the three-block layout. A test holds that nothing else reads the flag or sets the option.
- **Limit to know:** this uses all four cache marks the API allows (rules, stable, live head, live tail). Automatic conversation caching needs a mark of its own, so it cannot run alongside: the two are alternatives to measure against each other, not to stack. Written in `lib/mouse/cache-blocks.ts`.
- **Also, flag or not:** the catalogue lists open purchase orders by number then id, and production runs by ready date then id. Open orders had no sort at all, so the database could return them in a different order after any update and rewrite the cache for nothing.
- **Validation:** `scripts/live-tail-replay.ts` is a validator, not a printout. It runs five practice turns (a stock count, a PO receipt, a to-do, a support lookup, a stock lookup) in both layouts, then sends the real context to the API with in-memory edits, and exits nonzero if any claim fails. The claims and their tolerances are pure functions in `scripts/live-tail-checks.ts`, tested with passing numbers and with each claim broken: an identical request writes nothing and reads at least 98% back; a tail-only edit writes at most half, and costs less than, the same edit with the tail off; a head edit writes more than a tail-only one and at least 90% of head plus tail; with the tail off a one-line edit rewrites at least 90% of the live block. Block sizes come from the token-count endpoint, and each run marks its live blocks so an earlier run's cache cannot flatter a write. It spends a few dollars, leaves operational data and chat history untouched, and records its usage rows under the source `live-tail-replay`. On the first real run, a tail-only change wrote 10,580 tokens instead of 50,950, and that request cost $0.0732 instead of $0.2669; the practice stock count and PO receipt behaved correctly with the tail on and changed nothing.
- **Rolling it out:** merge with the flag off, set `MOUSE_CACHE_LIVE_TAIL=1` in production, redeploy, then after a day of use run `scripts/cache-diagnostics.ts 24` (with `MOUSE_CACHE_DIAGNOSTICS=1`): tail-only turns should show the tail as the only block that moved, with a write around a fifth of before.
- **Files:** `lib/mouse/context.ts`, `lib/mouse/cache-blocks.ts`, `lib/mouse/cache-diagnostics.ts`, `lib/mouse/agent.ts`, `scripts/live-tail-replay.ts`, `scripts/live-tail-checks.ts`, `tests/live-tail.test.ts`, `tests/live-tail-replay.test.ts`, `tests/catalog-split.test.ts`.
- **Needs:** nothing beyond the Anthropic API (the validator needs an API key). No Shopify, no email.

### Shipping labels per package in the nightly packing deduction
- **Problem:** the nightly shipping-supplies deduction (entry above, "Shipping supplies come off as orders ship") took mailers, envelopes, boxes, wrapping, insert cards and tape off stock, but not the printed shipping label, so the label count never moved between hand counts and could not warn before running out.
- **Change:** a set number of shipping labels per package (per successful fulfilment), alongside the insert card, held in one setting (`RULES.labelsPerPackage`) since some teams print more than one label a package. It is a new key in the packing rules (`PackKey`, `PACK_COMPONENTS`, `packingFor`), so the deduction, its "last count is the last word" rule and the forecast's supply rates all pick it up with no other change. The assistant's description of the packing rules says so too.
- **Files:** `lib/packing.ts`, `lib/mouse/prompt.ts`, `tests/packing.test.ts`.
- **Needs:** Shopify (shipped orders), as the deduction already did. No email.

### Purchase-order lines "in packs of 2,000" convert to what the stock counts
- **Problem:** a purchase-order line written as "2 packs of 2,000" for an item counted singly read as 2 on order instead of 4,000. The forecast saw it short, and the delivery would have been refused as more than the order owed. The conversion only understood a size written as "2,000/pack", and compared the line's unit with the item's whole purchase unit ("pack of 2,000"), so "packs" never matched.
- **Change:** `unitsPerLineUnit` also reads a size written after "of" ("pack of 2,000", "roll of 50 yards"), taking it only when any unit after the number is the one the item is counted in ("case of 12 boxes" for something counted in pieces is left alone). It compares the line's unit with the first word of the purchase unit. Incoming figures, receipts, undoing a receipt and "still owed" all use this one function, so all of them follow.
- **Files:** `lib/po-units.ts`, `tests/po-units.test.ts`.
- **Needs:** nothing beyond the app.

### Shipping-supply rates over the days actually covered
- **Problem:** the forecast's daily rate for each shipping supply was the last 28 days of nightly deductions divided by 28, even when the supply had been counted, and so deducted, for only a few of those days. A supply counted a week ago read about a quarter of its real rate, so its "runs out" date and any reorder warning came weeks late. A newly tracked supply read a 28th of its rate on its first day.
- **Change:** `packingRates` divides by the days its deductions cover: from the day after the supply was first counted (deductions only ever start after a count), or the window's first day if later, through yesterday. A later recount does not break the run. The rule is the pure `coveredDays`. A short history is noisier, but it errs toward warning early. On real data, an insert card that goes in every package read 3 a day before and 14 after, matching the packages shipped.
- **Files:** `lib/packing.ts` (`coveredDays`, `dayBefore`, `packingRates`), `tests/packing.test.ts`.
- **Needs:** nothing new (the deduction already reads shipped orders from Shopify).

### Out of rounds mid-work: a short reply saying what was done, not a stock sentence
- **Problem:** each assistant turn has a cap on model rounds. When a turn used its last round on tool calls, the loop stopped and the person got only a stock line ("I reached this turn's reasoning limit... please continue from here"), even when everything they asked for had been saved in those rounds. Finished work read as a failure, and nothing said what was done or what was still needed.
- **Change:** when the rounds run out with tool results pending, the loop makes one more short request with `tool_choice: none` and a note asking for two to four sentences on what the tool results show was done and what is left. Keeping the same tool list (rather than dropping tools) leaves the cached tools and system prompt readable, so the request is cheap. The turn still ends as `budget`, so it is still logged as unfinished and background callers that require a complete run still refuse it. If that request fails, says nothing, or tries a tool anyway (never run), the stock sentence is used as before. A finished turn or a failed connection makes no extra request.
- **Files:** `lib/mouse/runner.ts` (`WRAP_UP`), `tests/runner.test.ts`.
- **Needs:** nothing beyond the model API.

### A repeat supplier is never called a "first order"
- **Problem:** after drafting a purchase order, the tool said "nothing — this is a first order for this vendor" whenever it had carried nothing over from earlier orders. A repeat supplier whose address and notes were given directly, and whose last order had no payment terms to copy, was called new, and the person was told its terms were "not on file yet" as if it had never been ordered from.
- **Change:** the claim now rests on whether an earlier order to that vendor exists (`carriedOver`, `nothingCarriedOver`, pure). A repeat vendor with something still blank is told so plainly, "not on file for X, here or on earlier orders".
- **Files:** `lib/mouse/tools.ts`, `tests/po-carry-over.test.ts`.
- **Needs:** nothing beyond the app.

### A named invoice draft is a draft, not a failure
- **Problem:** the tools that draft and send wholesale invoices return the draft's name (`draft: "#D57"`) while waiting for a person to say send. The result classifier only recognised `draft: true`, so every invoice draft was logged as a failed tool call and fed back to the assistant as an error, filling the troubleshooting log with false failures.
- **Change:** `classifyResult` treats a non-empty draft name with no refusal reason as waiting, the same as `draft: true`. A result with a `reason` or an `error` is still a failure.
- **Files:** `lib/mouse/outcomes.ts`, `tests/outcomes-draft.test.ts`.
- **Needs:** nothing beyond the app.

### The assistant can see, and so remove, the calendar entries it made
- **Problem:** the assistant could delete a calendar entry it had created, but its context listed calendar entries without ids, so it never had one to pass. Wrong or stale entries it had made were left standing, noted as problems instead.
- **Change:** an entry the assistant made carries its id in the context; a subscribed-calendar entry does not, since deleting it would not survive the next sync. The line format is the pure `calendarLine`.
- **Files:** `lib/mouse/context.ts`, `tests/calendar-line.test.ts`.
- **Needs:** nothing beyond the app.

### A price under a cent is refused, not silently rounded
- **Problem:** prices are stored in whole cents, and nothing checked a fractional value before saving. A sticker at 0.409 cents was saved as $0 and a label at 1.883 cents as 1 cent, so purchase-order totals were wrong with no warning.
- **Change:** one pure check, `centsProblem` in `lib/po-units.ts`, runs before anything is saved when a purchase order is created, its lines are edited, or a component's cost is set or changed. A fractional or negative price is refused with what to do instead: price the line per pack ("pack of 1,000"), which converts to single items for stock, or leave the component's cost out and note the pack price.
- **Files:** `lib/po-units.ts`, `lib/mouse/tools.ts`, `tests/po-units.test.ts`.
- **Needs:** nothing beyond the app.

### New wording on a catalogue PO line prints, instead of saving to nowhere
- **Problem:** editing a purchase-order line's wording saved it to the line's description, but a line tied to a catalogue product always printed its built name (product / colour / size) and ignored the description, on the document, the order page and in the assistant's view. The edit was reported as done and changed nothing anyone could see. A component line has the same trap: it prints the component's supplier wording.
- **Change:** a catalogue product line's own wording, when set, replaces the built name everywhere it is shown (the photo stays), the same rule a component's supplier wording already followed. Rewording a component line is refused with a pointer to the component's supplier wording. Switching a line to another product clears old wording unless new wording comes in the same edit.
- **Files:** `lib/po.ts` (`poLineLabel`), `lib/po-pdf.tsx`, `app/po/[poNumber]/page.tsx`, `lib/mouse/tools.ts` (`update_purchase_order_lines`), `tests/po-line-wording.test.ts`.
- **Needs:** nothing beyond the app.

### App-only colours go on a wholesale invoice as custom lines
- **Problem:** a colour that exists only in the app (sold wholesale, never listed online) has no e-commerce variant, so an invoice asked to take stock off the platform refused the whole invoice when one line was app-only, even though every other line was an ordinary listed item.
- **Change:** each line decides for itself (`wholesaleLineStock`, pure). An app-only variant always goes on the draft as a custom line (its name and price), so platform stock is never touched for it; listed items follow the invoice's reduce-stock choice as before. The draft's summary says which lines are custom and that their app count was not changed, to be logged separately if they left the studio.
- **Files:** `lib/mouse/tools.ts` (`invoice_wholesale`, `wholesaleLineStock`), `tests/wholesale-custom-lines.test.ts`.
- **Needs:** Shopify (draft orders).

### What is still waiting to ship · unshipped_orders
- **Problem:** the assistant could say what had shipped (by label day) but not what was still waiting, so "which orders for this product haven't shipped yet?" had no answer; sales analytics carries no fulfilment status.
- **Change:** a read-only `unshipped_orders` tool, the twin of `shipped_orders`. It reads open orders that are unshipped or part-shipped (two plain searches, not one with OR, which has lost orders before) and counts only units not yet on a label, by product and colour/size, with order numbers and the oldest order's date. Cancelled and wholesale orders and lines that do not ship are left out; gifts are counted. Filters: an exact product title, and a colour or size. The tally is the pure `tallyUnshipped`. Available in the read-only fast lane.
- **Files:** `lib/shipped-report.ts`, `lib/integrations/shopify.ts` (`fetchUnshippedOrders`), `lib/mouse/tools.ts`, `lib/mouse/tool-kinds.ts`, `tests/unshipped.test.ts`, `tests/read-lane.test.ts`, `tests/tool-kinds.test.ts`.
- **Needs:** Shopify (read orders).

### A follow-up that withdraws the question no longer raises an alert
- **Problem:** any second unanswered email from a customer counts as an urgent follow-up and emails the whole team. A customer writing again only to say the problem had fixed itself ("the tracking updated right after I emailed, sorry to bother") set off the same urgent alert as a real chase.
- **Change:** a pure, conservative check, `isSettled` in `lib/support/core.ts`. It needs a phrase that withdraws the question (never mind, disregard my last email, it arrived today, the tracking updated, all good now), and it fails on any question mark, any ask or problem word, or a long message. "Sorry to bother" alone does not count, because real chases open with it too. A settled follow-up is filed closed with a note, the same way a plain thank-you after a reply already was: no alert and no draft reply.
- **Files:** `lib/support/core.ts`, `lib/support/pass.ts`, `tests/support-core.test.ts`.
- **Needs:** email (the inbound support pass).

### A second email is urgent only when it still asks for something
- **Problem:** the "second unanswered email" rule alerted the whole team on any second message, including ones that only confirmed or reported ("I sent all three back for the bigger size; another colour is fine if that one is out"). Replayed over three weeks of real alerts, roughly half were confirmations, thank-yous or updates.
- **Change:** the follow-up rule in `finalUrgency` now also needs `isOpenEnded`: the customer's own words, with the quoted thread cut off so our earlier questions don't count, contain a question mark or chasing words ("haven't heard back", "any update", "re-sending", "please let me know", "can I", "did you get"). Changes to an unshipped order and chargeback or legal threats alert as before. Everything else stays on the support list without an email.
- **Files:** `lib/support/core.ts` (`isOpenEnded`, `finalUrgency`), `lib/support/pass.ts`, `tests/support-core.test.ts`.
- **Needs:** email (the inbound support pass).

### Copied email is told apart from email sent to the assistant
- **Problem:** the inbound webhook's `to` field from Resend is the address the mail was delivered to, not the message's To line. For anything reaching the assistant's mailbox it is always that mailbox, copied or not. So "was this sent TO the assistant?" was always yes: a team member's reply to a vendor, which only copied the assistant, was acted on as an instruction and could get an emailed reply.
- **Change:** the To line is read from the raw message's own headers (`toLineFromHeaders`), fetched together with the DMARC result (`inboundFacts`, one call; anything unknown counts as not addressed and not verified). Copied-only team mail gets no reply at all unless the sender's own words, above any quoted text, name the assistant (`speaksToMouse`); then it answers only the question put to it, with look-up tools only. Copied mail is still read for proposals like any other.
- **Files:** `lib/mouse/team-mail.ts`, `lib/mouse/nightly-pass.ts`, `tests/team-mail.test.ts`.
- **Needs:** email (Resend inbound; the raw message download).

### The assistant can email the team when a team member emails it
- **Problem:** a verified team email was applied like a chat message, but every sending tool was blocked for those runs, so "tell my colleague X" by email ended with the assistant saying it could not, and leaving a to-do for someone to ask again in the app.
- **Change:** `send_email` is allowed from a verified team email sent to the assistant, to the team only: the company domain plus the addresses on file for people who are not external (`outsideTeam`, pure). Anyone else is refused with nothing sent. The run is marked with an `AsyncLocalStorage` flag (`asEmailRun` / `inEmailRun`) so the tool knows where it was called from. Sending to outsiders, invoices, purchase orders and money stay blocked from email, because text quoted in a thread (a supplier's reply) could otherwise steer a run that can send. The sender's email is the go-ahead, so it sends without a separate confirmation unless they asked for a draft, which goes in the reply to them.
- **Files:** `lib/mouse/team-mail.ts`, `lib/mouse/tools.ts` (`send_email`), `lib/mouse/nightly-pass.ts`, `tests/team-mail.test.ts`.
- **Needs:** email (Resend send and inbound).

### The assistant can delete a kept file
- **Problem:** the assistant could keep a file (keep_file) but not remove one, so "here is the revised form, delete the other" ended with a to-do asking a person to delete it by hand, and two versions sitting in Files until someone did.
- **Change:** a `delete_file` tool. It takes a title or id and deletes only when exactly one kept file matches (`pickFile`, pure: exact title first, then the one file whose title or filename holds every word given). No match or several means nothing is deleted and the list comes back to ask from. Chat only (`CHAT_ONLY_TOOLS`), never from email or a background run, because a delete cannot be undone. Links to records go with the file (cascade).
- **Files:** `lib/files.ts`, `lib/mouse/tools.ts`, `lib/mouse/agent.ts`, `lib/mouse/tool-kinds.ts`, `tests/keep-file.test.ts`.
- **Needs:** nothing beyond the app.

### Kept files can be attached to an email
- **Problem:** the general email tool could not attach anything. Purchase orders went out with their PDF only because that tool builds its own document, so "email our tax form to the client who asked" ended with the assistant saying it could not.
- **Change:** `send_email` takes `attach`, a list of kept files by title or id. Each must match exactly one file (`pickAttachments`, built on `pickFile`, pure), checked before the draft, so the draft names the attachments and the send carries exactly what was shown. An ambiguous or unknown name drafts and sends nothing and returns the list to ask from. The existing rules still hold: a draft first, and only addresses already on file.
- **Files:** `lib/files.ts`, `lib/mouse/tools.ts` (`send_email`), `tests/keep-file.test.ts`.
- **Needs:** email (Resend).

### A read-only connector so Claude can read the app's records
- **Problem:** an outside Claude (claude.ai) could only see what was emailed to the assistant's inbox, so every question about prices, stock or orders needed someone to relay the answer.
- **Change:** a remote MCP server at `/api/mcp` (Streamable HTTP, stateless, plain JSON, fits a serverless function) with ten read-only tools: products, one product with its BOM and notes, the wholesale price list, purchase orders (list and one), open questions, note search, the latest daily brief, vendors (no contact or bank details) and the style system.
  - **Sign-in:** OAuth 2.1 as claude.ai custom connectors expect: protected resource and authorization server metadata, dynamic client registration, PKCE S256 only, resource indicators, rotating refresh tokens with reuse detection. The consent page is gated by the app's own login. Only Claude's own callback URLs can be registered, and tokens are stored as SHA-256 hashes only. No new secret or environment variable.
  - **Read-only:** every tool runs in a Postgres transaction set `READ ONLY`, so the database refuses a write whatever the code does. No tool calls an outside service.
  - **Live stock:** stock is read live from Shopify with one read-only GraphQL query for just the variants in the answer (8-second limit). If Shopify does not answer, the app's copy is used and the answer says so.
  - **A second app:** an outside agent that already has an API key for the app can connect with that key, only while a switch on the connector page is on, and only to a narrower tool list (no notes, open questions or brief).
  - **Passing something on:** two tools write, on purpose. `tell_mouse` runs the in-app assistant's chat turn as the person who connected, so a thought from an outside chat lands without copy and paste; it needs an approval made with a personal sign-in, and every exchange is kept in one conversation shown on the connector page. `tell_claude_code` leaves a request in the troubleshooting log the developer's sessions read first. The second app never gets either. Whether `tell_mouse` should wait for a tap in the app is a per-install choice (here: it goes straight through).
  - **Scrubbing:** every answer goes through a scrubber that removes emails, phones, Luhn-valid card numbers, numbers after bank words, IBANs and key-shaped strings. Bare long numbers such as invoice and tracking numbers are kept.
  - **Logging:** every call is logged as tool, time, duration and ok or an error category, never the arguments or answer, and shown on a page with connected apps and a Disconnect button.
  - **Tests:** run the real Prisma queries against an in-memory Postgres (PGlite through `@electric-sql/pglite-socket`). They cover the data, auth refusal, no writes and no sensitive strings.
- **Files:** `lib/mcp/oauth.ts`, `lib/mcp/tools.ts`, `lib/mcp/server.ts`, `lib/mcp/scrub.ts`, `lib/mcp/live-stock.ts`, `lib/mcp/tell.ts`, `app/api/mcp/route.ts`, `app/api/oauth/register/route.ts`, `app/api/oauth/token/route.ts`, `app/.well-known/oauth-protected-resource/`, `app/.well-known/oauth-authorization-server/route.ts`, `app/oauth/authorize/`, `app/(main)/connector/`, `proxy.ts`, `prisma/schema.prisma` (`McpClient`, `McpGrant`, `McpCall`), `tests/mcp-connector.test.ts`.
- **Needs:** Shopify for live stock (optional: without it, stock is the app's own copy). Otherwise nothing beyond the app.

### Invoices can be drafted from a verified team email, never sent
- **Problem:** money tools were blocked outright for runs started by a team member's email, so "invoice this store" by email ended with the assistant saying it could not, and the work waited for someone to open the app.
- **Change:** the two invoice tools are no longer on the blocked list; each refuses to *send* from an email run (`inEmailRun`), so an email can create the Shopify draft (and get its link back) while the send stays a tap in the app. Every other money and sending tool stays blocked from email.
- **Files:** `lib/mouse/team-mail.ts` (`NOT_FROM_EMAIL`), `lib/mouse/tools.ts` (`invoice_wholesale`, `invoice_live_sale`), `tests/team-mail.test.ts`.
- **Needs:** Shopify and email (inbound, with DMARC).

### Retiring a numbering scheme without losing the old codes
- **Problem:** changing style numbers and SKUs to a new format would break every reference people already use: old SKUs on tags, notes and emails naming the old numbers, and purchase orders already sent.
- **Change:** a re-key planned as a pure function from a mapping table (`planRekey`: renumber in place, split one style in two, drop a number, merge duplicate products, re-key every SKU) and applied in one transaction by a script that refuses if anything does not fit the table. Old numbers go to a `RetiredStyleNumber` table that new numbers are checked against, and each variant keeps its previous SKU, so the app search and the assistant's record lookup find a product by any generation of code. Sent purchase orders keep the codes they were sent with (their saved snapshot); drafts pick up the new ones. The style format moved to category letter + two product letters + line digit + version (`TCO101`), with the validator, new-product flow and reference page following.
- **Files:** `lib/style-system.ts`, `lib/style-rekey.ts`, `scripts/rekey-styles.ts`, `lib/style-admin.ts`, `lib/search.ts`, `lib/mouse/records.ts`, `lib/mouse/notes.ts`, `lib/style-reference.ts`, `lib/mcp/tools.ts`, `app/(main)/style-numbers/crosswalk/page.tsx`, `prisma/schema.prisma` (`ProductVariant.previousSku`, `RetiredStyleNumber`), `tests/style-rekey.test.ts`, `tests/style-system.test.ts`.
- **Store SKUs:** `scripts/rekey-shopify-skus.ts` with the pure planner `lib/shopify-sku-rekey.ts` re-keys the store's variant SKUs from the same table: a full backup CSV first (outside the repo), a dry run listing every change and every skipped row with its reason, checks for duplicates, format and counts, an apply that refuses if the store changed since the backup and sends the SKU field only (`productVariantsBulkUpdate`), and a verify that nothing else changed. A split style is resolved by the app's own plan, never guessed. Rollback is `scripts/restore-shopify-skus.ts` from the same backup.
- **Needs:** nothing beyond the app for the app's codes; Shopify for the store's SKUs.

### Pattern labels on purchase-order lines
- **Problem:** one product style can be cut from more than one physical pattern (one for pre-washed fabric, one for unwashed), and nothing told the factory which. Putting it in the SKU or as a variant would split stock and the store listing over a production detail.
- **Change:** a `Pattern` per style (code `STYLE-P#`, description, fabric, who holds it, status ACTIVE / RETIRING / ARCHIVED, date), and a pattern on each purchase-order line. On an order with a maker (vendor role MANUFACTURER), a style with one pattern in use defaults to it; with two or more, the send stops (`patternGate`) until one is picked. The code prints under the line on the order page and the vendor PDF, and is saved with the sent-order snapshot like the SKU; orders sent before keep printing exactly as they did. The assistant has a `patterns` tool (list, add, update; never delete) and picks a line's pattern with `update_purchase_order_lines`; its prompt says a pattern is never a product, colourway, variant, SKU or anything sent to the store. A seed script gives every style that has been made a P1 and asks one open question for who holds them, naming the latest maker as the likely answer.
- **Files:** `lib/patterns.ts`, `lib/po-patterns.ts`, `lib/pattern-seed.ts`, `scripts/seed-patterns.ts`, `lib/po-snapshot.ts`, `lib/po-pdf.tsx`, `lib/po-strings.ts`, `app/po/[poNumber]/page.tsx`, `lib/mouse/tools.ts`, `lib/mouse/prompt.ts`, `lib/mouse/records.ts`, `lib/mouse/route.ts`, `lib/mouse/tool-kinds.ts`, `prisma/schema.prisma` (`Pattern`, `PurchaseOrderLine.patternId`, `.snapPattern`), `tests/patterns.test.ts`.
- **Needs:** nothing beyond the app.

### One task, one line: no duplicate todos
- **Problem:** the same task piled up. The assistant's instructions told it to check for an open item before adding one, but nothing enforced it, and the morning summary listed one event several times when it reached it from different places (a todo, a calendar entry and a purchase order's due date).
- **Change:** a pure word-overlap matcher (`lib/mouse/dupes.ts`) that ignores filler and dates in the wording, treats different PO, order or form numbers as different, and is strict for "is this a copy" (most of all the words shared) and looser for "same event on the same day". `create_todo` and `raise_question` return the open item instead of making a copy (with a `separate: true` override for genuinely different tasks). The morning summary drops a calendar entry or a PO's own due line when a todo on the same day already covers it. Each night, without a model, copies already open are offered on Home for one-tap closing, keeping the older item.
- **Files:** `lib/mouse/dupes.ts`, `lib/mouse/tools.ts` (`alreadyOpen`), `lib/mouse/daily-cheese.ts`, `lib/mouse/tidy.ts` (`suggestDuplicateCloses`), `app/api/cron/nightly/route.ts`, `tests/dupes.test.ts`.
- **Needs:** nothing beyond the app.

### Deposit invoices, and discounts that survive a revision
- **Problem:** a wholesale invoice for part now and the rest later could only be made by halving every line price (the full order then appears nowhere and the store sees half-price goods) or by editing the draft in Shopify by hand, which the assistant's next revision wiped, because a revision rewrote the draft without its order discount.
- **Change:** `invoice_wholesale` takes `deposit` (the percent due now) and `balanceDue` (when, never an amount). The draft keeps the full lines and gets one order discount for the rest; once Shopify has worked out that amount, the discount is retitled with it ("50% deposit. Balance of $3,530 due on delivery."), so every figure is the store platform's own. A revision reads the draft's discount back and keeps it: a deposit it recognises, or any percentage or fixed discount someone added by hand. `removeDeposit` takes it off. The invoice email says what the invoice is for, plus an optional `messageToStore`.
- **Files:** `lib/deposit.ts`, `lib/live-sale.ts` (`readDraftDiscount`, `retitleDraftDiscount`, `fixedDiscount`, `clearDiscount`, draft `discount` total), `lib/mouse/tools.ts` (`invoice_wholesale`), `tests/deposit.test.ts`.
- **Needs:** Shopify (draft orders).

### Switching a component's counting unit after stock is recorded
- **Problem:** the assistant refused to change a counting unit once anything was counted in the old one (rightly: 4 skins would silently read as 4 square feet). That left leather bought by the square foot stuck in skins: a recipe given in square feet could not be recorded, and an invoice's square footage got logged as that many skins and had to be corrected.
- **Change:** `update_component` takes `perOldUnit` (how many new units one old unit was) and `conversionBasis` (where that figure comes from). In one transaction it writes a COUNTED entry at each place restating the stock (so the ledger still sums to the stock), multiplies every recipe amount, divides the price, scales the reorder level, and moves a purchase unit that only repeated the old counting unit. It refuses while a purchase order still owes the item in the old unit. The planning step is pure and tested.
- **Files:** `lib/unit-convert.ts`, `lib/mouse/tools.ts` (`update_component`, `unitChangeProblem`), `lib/po-units.ts` (`sameUnit` exported), `tests/component-units.test.ts`.
- **Needs:** nothing beyond the app.

### Vendor emails on file are recognised when sending
- **Problem:** the send guard that refuses addresses held nowhere only read a vendor's free-text contact line, not its email or cc fields, so the assistant refused to write to a vendor at the address on their own record.
- **Change:** the guard reads the contact line, email and cc fields, and matches whole addresses only (so `x@gmail.com` is not passed by `max@gmail.com`).
- **Files:** `lib/mouse/tools.ts` (`send_email`).
- **Needs:** email.

### Components on no product on purpose
- **Problem:** a component that is counted but goes into nothing sold (a stash of pins, rivets) was raised every morning as "on no product", with no way to say that is intended.
- **Change:** `Component.offProducts`, set through `update_component` only on a person's word; the morning summary and the assistant's context skip those.
- **Files:** `prisma/schema.prisma`, `prisma/migrations/20261016250000_component_off_products`, `lib/bom.ts` (`onNoProduct`), `lib/mouse/daily-cheese.ts`, `lib/mouse/tools.ts`, `tests/component-units.test.ts`.
- **Needs:** nothing beyond the app.

### Stock added only on a person's own, specific word
- **REMOVED 17 Oct 2026, do not carry across.** In real use it blocked the team: the shared sign-in cannot confirm codes, numbers read off a packing slip were never "stated", and it confused the assistant about what was already logged. Taken out at the owner's request; the assistant asks in plain words instead. The `PendingReceipt` table is left in place, unused.
- **Problem:** told "PO 2360 arrived in full today", the assistant in one prompt layout logged part of the order as received, at the quantities the PO still owed, and closed a related to-do, before anyone said what came. Another layout asked first. Whether it asked depended on the context it saw.
- **Change:** code decides, in two parts. (1) A RECEIVED entry, a COUNTED number or an upward MANUAL_ADJUST goes in at once only when ONE sentence or line of the person's own message states all of it: the item (product, colour and size, or the component), the number tied to that item by where it sits ("510 size 1", "size 1: 510", nearest colour and product, a tie fails), and for a receipt on a purchase order, that PO written with a marker ("PO 2360", "PO #2360" or "#2360"; a bare 2360 never counts) and no other PO. Nothing is borrowed from another sentence: "PO 2360 was sent Monday. 510 White Cleo Tee size 1 arrived today." holds. Earlier messages, the assistant's replies, quoted mail, sizes, dates, times and order numbers never count. (2) Anything else is held (`PendingReceipt`) under an 8-character code (22-symbol alphabet, shown K7Q2-M4XA) that is unique in the database for good; an insert under a taken code fails on the unique index and a fresh one is tried, so concurrent holds never share one, and confirmation reads the one row by its unique code, and code adds every held line and its code to the reply. Before the model runs on the next message, code reads "LOG <code>" from the person's own words and logs exactly that line, once, with the usual duplicate and over-the-PO checks. The model has no way to log a held line. An unknown person (shared sign-in, no actor) gets nothing held and can confirm nothing; a line lapses after two days; a code is spent once. Messages carrying a code skip the look-up lane.
- **Tests:** `tests/receipt-gate.test.ts` runs the tool's real path with storage swapped for an in-memory store (`ToolContext.stock`): unrelated "yes", a number for another item or PO, an unknown person, an exact confirmation (logs once), and a direct statement (logs).
- **Files:** `lib/receipt-gate.ts` (pure), `lib/receipt-store.ts` (database side), `lib/mouse/agent.ts` (`runAgent`, `personWords`), `lib/mouse/tools.ts` (`log_inventory_event`, `stockCall`, `logConfirmedHeld`, `heldLabel`), `lib/mouse/route.ts`, `lib/mouse/team-mail.ts` (`ownEmailWords`), `lib/mouse/nightly-pass.ts`, `app/(main)/items/actions.ts`, `app/(main)/in-flight-actions.ts`, `app/(main)/support/actions.ts`, `prisma/schema.prisma` (`PendingReceipt`), `prisma/migrations/20261016260000_pending_receipt`.
- **Needs:** nothing beyond the app.

### Links kept in Files, attached to products
- **Problem:** a style's tech pack and pattern files live in a Google Drive folder, and Files only held uploaded files (4 MB at most), so there was nowhere to attach the folder to its product, and the assistant could not give anyone the link.
- **Change:** a kept file can be a link instead (`StoredFile.url`, no bytes stored). It is linked to products, components or vendors like any kept file, shows on their rows and on the Files page with ↗, and opening it goes to the link (https only, checked when kept and again when opened). The Files page takes a pasted link as well as a file. The assistant gets `keep_link` (only when a person asks), sees a record's links when it opens the record and gives the link itself, and `read_file` says a link cannot be read. Links are never attached to an email and never handed to the outside researcher.
- **Files:** `prisma/schema.prisma` (`StoredFile.url`), `prisma/migrations/20261016253000_stored_file_url`, `lib/files.ts` (`linkProblem`, `keepLink`, `filesFor`), `app/files/[id]/route.ts`, `app/ui/file-links.tsx`, `app/(main)/files/*`, `lib/mouse/tools.ts` (`keep_link`, `read_file`, `send_email`, `hand_to_muse`), `lib/mouse/records.ts`, `lib/mouse/tool-kinds.ts`, `tests/file-links.test.ts`.
- **Needs:** nothing beyond the app.

### Customer and wholesale-store addresses recognised when sending
- **Problem:** the send guard that refuses addresses held nowhere read vendors, the team and stylists, but not the customer or wholesale-store records, so the assistant could not email a customer about their own order (a courier needing a phone number), even after saving the confirmed address on the customer's record.
- **Change:** the guard also accepts an exact match on a customer's or a wholesale store's email. Sending still needs a person in the chat to see the draft and confirm; from an emailed request the assistant still writes only to the team.
- **Files:** `lib/mouse/tools.ts` (`send_email`).
- **Needs:** email.


### WhatsApp messages read from where Telnyx puts them
- **Problem:** the Telnyx webhook read a message's words from `payload.text`, which is where SMS carries them. WhatsApp carries them in `payload.body`, shaped like Meta's own (`body.type`, then `body.text.body`, or `body.image.caption` and so on). Every WhatsApp message from the team therefore arrived empty, and the answer path quietly returned, with no reply and nothing logged.
- **Change:** the parser reads SMS text, WhatsApp text, a photo or file caption, a button tap and an interactive reply, and counts WhatsApp photos, files, voice notes, videos and stickers as media. If a team member's message still has no readable words and no media, the assistant tells them so on WhatsApp and writes a troubleshooting-log entry instead of dropping it.
- **Files:** `lib/telnyx.ts` (`inboundFrom`, `textOf`), `lib/whatsapp.ts` (`answerWhatsApp`), `tests/telnyx.test.ts`.
- **Needs:** Telnyx (WhatsApp).


### WhatsApp profile photo set once by the app
- **Problem:** the provider key for WhatsApp lives only in the hosting environment, so setting the number's profile photo meant either copying the key somewhere or finding a portal setting that may not exist.
- **Change:** the image sits in the app's public folder. After the next WhatsApp message, the app uploads it to Telnyx's profile-photo endpoint once, guarded by a `ShadowRun` row so it can never run twice. A failure is written to the troubleshooting log. To change the photo, replace the image and bump the key.
- **Files:** `lib/whatsapp-profile.ts`, `app/api/telnyx/route.ts`, `public/mouse/whatsapp-profile.jpg`.
- **Needs:** Telnyx (WhatsApp).

### Team email handled by the cheaper model, with a fallback
- **Problem:** team email the assistant acts on ran on the most expensive model, about a sixth of the monthly model bill.
- **Change:** it runs on the mid-priced model at medium effort. If that model declines before writing anything, the same email is run again on the top model, as the other background jobs already do.
- **Files:** `lib/mouse/nightly-pass.ts` (`answerTeamMail`), `lib/mouse/agent.ts` (comment).
- **Needs:** email.


### Team email is never dropped, and its files are read on every path
- **Problem:** an email from the team with an attached invoice reached the overnight mail read without its file, and that read said it could not open the attachment. The team-email step had failed first, and that step's errors were swallowed for the whole batch, so nothing recorded why.
- **Change:** each team email is handled on its own. A failure is written to the troubleshooting log and the rest carry on. The overnight read now also receives the files team members attached (up to six a night, never anyone else's), so a team email is read in full whichever path reaches it.
- **Files:** `lib/mouse/nightly-pass.ts` (`answerTeamQuestions`, `answerOneTeamEmail`, `nightlyPass`).
- **Needs:** email.


### Wait lists come back when the stock does
- **Problem:** customers waiting for a size to come back in (a replacement owed, a wait list) could be kept as a to-do, but nothing brought that to-do up when the stock arrived, so remembering them was down to a person.
- **Change:** logging a receipt or a count for a product variant returns the open to-dos on that variant and its product, and the assistant is told to name anyone this delivery lets the team serve. The to-do tool says how to keep a wait list: one item on the product, colour and size in the title, one line per person with their order number.
- **Files:** `lib/mouse/tools.ts` (`logEventChecked`, `waitingOnRestock`, `create_todo`).
- **Needs:** nothing beyond the app.


### Wholesale invoice stock described as Shopify really handles it
- **Problem:** the invoice tool told the assistant that taking stock "takes the items off Shopify stock" when the invoice is sent. Asked for stock to come off only at shipping, the assistant rebuilt an invoice with unlinked text lines and a rule to subtract the stock by hand later, which is what Shopify already does on its own.
- **Change:** the tool and its results now say what happens: an invoice with real product lines that ships is held by Shopify when sent and comes off on-hand stock when the order is marked fulfilled; a cancelled unpaid order puts it back; a handed-over order comes off when sent. The assistant is told never to leave stock off to wait for shipping, and never to log the shipment by hand.
- **Files:** `lib/mouse/tools.ts` (`invoice_wholesale`, `send_wholesale_draft`).
- **Needs:** Shopify.


### Boxes marked as shipped item by item, and a reminder for ones nobody marked
- **Problem:** a paid wholesale order went out in part and sat for two weeks with nothing marked shipped, so on-hand stock looked higher than it was. The assistant had no way to mark part of an order shipped, and nothing noticed an order left unmarked.
- **Change:** a `mark_shipped` tool marks exactly what went in a box on a Shopify order (by our variant, by words for a typed-in line, or everything left), in one fulfilment, without emailing the customer. All or nothing: anything that does not match what is still unshipped is refused, with the reason. Typed-in (app-only) lines are marked but flagged, since no stock moves for them. The daily summary lists paid wholesale orders that ship and still have items unmarked after a week. The invoice tool tells the assistant to put not-yet-made items on the same invoice and mark each box as it goes.
- **Files:** `lib/shipments.ts` (`planShipment`, `stillOpen`, `orderToShip`, `markShipped`, `slowWholesaleShipments`), `lib/mouse/tools.ts` (`mark_shipped`, `invoice_wholesale`), `lib/mouse/tool-kinds.ts`, `lib/mouse/daily-cheese.ts`, `app/(main)/manual/page.tsx`, `tests/shipments.test.ts`.
- **Needs:** Shopify.


### Lead times learned from deliveries are set, not asked
- **Problem:** every delivery whose real lead time differed from the one on file raised a question for a person to confirm, and the owner was answering yes to all of them.
- **Change:** the observed lead time (order or deposit to delivery, or a production run's start to delivery) is written to the component, vendor or product when it differs enough, with a note on the record saying what it was, what it is and which delivery set it. The same delivery is never applied twice. The assistant mentions the change in one line.
- **Files:** `lib/lead-time-learning.ts` (`learnLeadTimes`), `lib/production-lead-learning.ts`, `lib/mouse/tools.ts` (`update_purchase_order`, `update_production_run` descriptions).
- **Needs:** nothing beyond the app.


### Simple supplies handed to the outside buyer by themselves when they run low
- **Problem:** "when it runs low, have the researcher buy more" lived only as a note. Nothing read it, so a supply could sit at zero (or below, after an unlogged delivery) and no purchase task was ever made.
- **Change:** a list of supplies the outside researcher may buy, each with a person's spec. Every night, after packing use comes off stock, a listed supply with under two weeks of cover (from its recorded daily use) becomes a purchase task with the spec, the rate of use and the ship-to address. One task at a time per supply. A count below zero, or none ever taken, raises a to-do to count it instead of buying on a wrong number. On a purchase task, any question about buying, price, quantity or delivery goes to a person; the auto-answerer can never approve a spend.
- **Files:** `lib/muse-restock.ts` (`MUSE_BUYS`, `restockCall`, `restockBrief`, `restockWithMuse`), `lib/muse.ts` (`buyNeedsTeam`, answer rules), `app/api/cron/nightly/route.ts` (`museRestock` step), `lib/mouse/tools.ts` (`hand_to_muse` wording), `tests/muse-restock.test.ts`.
- **Needs:** the Muse API, and Shopify for the packing use it reads.


### New sizes and colours made in Shopify by the assistant
- **Problem:** for a product already on Shopify, the assistant could only read its variants. A purchase order for a new size stopped at "add it in Shopify by hand, then tell me", and a person had to do it before the PO lines could point at real variants.
- **Change:** `create_product_variants` on a product listed on Shopify now makes the new size or colour in Shopify itself (`productVariantsBulkCreate`), at 0 stock in the studio location, copying price, stock policy, tax, weight, HS code and country of origin from the largest existing size of the same colour. It then pulls the variant in through the normal Shopify import (linked, so counts write back), assigns its SKU where the style's codes are confirmed, and writes that SKU onto the Shopify variant. A product with more than one non-size option, or with no variant to copy from, is refused rather than guessed. The price is copied, never calculated.
- **Files:** `lib/shopify-variants.ts` (`planNewVariants`, `variantInput`, `addVariantsInShopify`), `lib/mouse/tools.ts` (`create_product_variants`), `lib/mouse/prompt.ts`, `tests/shopify-variants.test.ts`.
- **Needs:** Shopify, with the `write_products` scope on the app (Dev Dashboard → the app → access scopes → release, then approve in the store's Apps page). A permission granted later is picked up at once: an access-denied error drops the cached token and retries once (`isAccessDenied` in `lib/integrations/shopify.ts`).


### Drop files anywhere on the chat
- **Problem:** files could be dropped onto the message box only. Dropped anywhere else on the chat, the browser opened the file instead of attaching it.
- **Change:** the whole chat panel is a drop target, with a "Drop to attach" overlay while files are held over it (a depth count keeps the overlay steady as the pointer crosses child elements). Pasting still works on the message box.
- **Files:** `app/ui/chat.tsx`.
- **Needs:** nothing beyond the app.


### Trims a maker packs come off its count when the finished goods arrive
- **Problem:** labels, hangtags, bags, buttons and stickers sent to a factory that sews and packs the finished product only ever went up there. Thousands of finished units came back and the factory's trim count read as if none had been used.
- **Change:** when finished goods are received against a maker's purchase order, each trim in that product's recipe (scoped by size and colour) comes off the maker's stock, as USED events, for components the maker actually holds a count of. Fabric is never taken off at delivery: it is used at cutting and its leftover counted then. Each delivery is done once (the receipt's event id is in the note). A maker whose stock is kept at a named location is mapped in `MAKER_LOCATIONS`; otherwise the vendor's own stock is used.
- **Files:** `lib/maker-use.ts` (`trimsUsed`, `takeMakerTrims`), `lib/mouse/tools.ts` (receipt path of `log_inventory_event`), `tests/maker-use.test.ts`.
- **Needs:** nothing beyond the app.


### The assistant can correct a Shopify order's shipping address for the team
- **Problem:** a team member asking to fix a street number on an unshipped order got "no tool, do it in Shopify by hand". Only the customer-service tap could change an address.
- **Change:** `set_order_shipping_address` changes only the parts of the address a team member names, against a fresh read of the order, and reports the old and new address. It refuses a cancelled or fully shipped order and any result missing a street, city or zip, and notes when part of the order already shipped. The customer is not emailed. Customer-requested changes still go through the customer-service checks.
- **Files:** `lib/mouse/tools.ts` (`set_order_shipping_address`), `lib/mouse/tool-kinds.ts`, `lib/support/orders.ts` (`mergeShipTo`, `shipToLine`), `tests/order-address.test.ts`.
- **Needs:** Shopify (write_orders).


### Morning emails stay at 8am through daylight-saving changes
- **Problem:** the hosting's scheduled jobs run on a fixed UTC hour, so a morning email set for 8am in summer arrived at 7am once the clocks went back, and moving the schedule by hand twice a year was easy to forget.
- **Change:** each morning email runs at two UTC hours an hour apart, and only the run that is 8am or later in the business's time zone sends; the other skips. The existing once-a-day guard stops a second send. `?now=1` skips the wait for a manual run.
- **Files:** `lib/dates.ts` (`laHour`, `MORNING_HOUR`), `app/api/cron/daily-cheese/route.ts`, `app/api/cron/am-report/route.ts`, `vercel.json`, `tests/la-hour.test.ts`.
- **Needs:** nothing beyond the app.


### Invoices can waive sales tax or take a named amount off, with a percentage discount too
- **Problem:** the in-person invoice tool could only charge retail or a named price, with one optional percentage discount. A team member asking to waive the tax on one invoice, or to take a flat $14 off a discounted invoice, was told it couldn't be done, and the invoice went out at the original total.
- **Change:** `invoice_live_sale` takes `noSalesTax` (only when a person says so) and `amountOff` (a dollar amount the person named). Shopify still does the arithmetic: since a Shopify draft holds one order-level discount, a percentage plus an amount puts the percentage on each line and the amount on the order. The draft shows each discount separately, refuses an amount bigger than the invoice, and notes that waived tax is untaxed in Shopify but may still be owed by the seller.
- **Files:** `lib/live-sale.ts` (`draftInput`, `quoteLiveSale` `amountOff`), `lib/mouse/tools.ts` (`invoice_live_sale`), `lib/mouse/prompt.ts`, `tests/live-sale-discounts.test.ts`.
- **Needs:** Shopify (write_draft_orders).


### Cost to make on the products page
- **Problem:** there was no single place to see what one unit of a product costs to make. The recipe listed quantities but no prices, and the maker's price sat on purchase orders.
- **Change:** each product shows its cost to make on its closed line and a breakdown inside: the maker's per-unit price from the latest sent purchase order for that variant (or the product), plus every recipe line for that variant (quantity × the component's price; a sub-assembly with no price is priced from its parts). Variants that differ show a range. Anything without a price or quantity is named and the total reads "at least"; a maker billing in another currency is shown beside the dollar figure, never added to it.
- **Files:** `lib/product-cost.ts` (`variantCost`, `costSummary`, `componentPrice`, `productCosts`), `app/(main)/products/page.tsx`, `tests/product-cost.test.ts`.
- **Needs:** nothing beyond the app.

### "On order" on the products page counts only what is still owed
- **Problem:** a purchase order kept open for one item showed as "on order" under every product on it, including ones fully delivered.
- **Change:** only lines with less received than ordered count.
- **Files:** `app/(main)/products/page.tsx`.
- **Needs:** nothing beyond the app.


### Invoices and gifts to addresses outside the US
- **Problem:** every invoice and gift path read addresses with a US-only parser (street, city, state ZIP), so a wholesale store in London could not be invoiced at all.
- **Change:** `parseAddress` reads a US address exactly as before, and one ending in a known country name (UK, France, Japan…) as street, city and postcode, the postcode either its own part or beside the city. A missing postcode or street is refused, never guessed. The label line names the country. On a wholesale invoice abroad the flat domestic shipping charge is not applied; the assistant must ask for the charge. Saved drafts read their country back from the store.
- **Market pricing:** Shopify prices a draft by the market of its address, so a UK address added 4% to fixed wholesale prices. An untaxed draft (wholesale, gift) abroad therefore carries no address; it is put on the order right after the order is made, before the label. Sending a saved overseas draft takes the address from the store's account.
- **Files:** `lib/live-sale.ts` (`parseAddress`, `ShipAddress`, `addressLines`, `findDraft`) (`abroad`, `draftInput`, `completeAndInvoice`), `send_wholesale_draft`, `lib/mouse/tools.ts` (`invoice_wholesale`, `invoice_live_sale`, `gift_items`, `update_wholesale_account`), `tests/address-abroad.test.ts`.
- **Needs:** Shopify.


### The phone "More" menu scrolls
- **Problem:** the bottom sheet listing the less-used pages was pinned to the bottom of the screen with no scrolling. Once it held 18 pages it was taller than a phone, and the first entries sat above the top of the screen where they could not be reached.
- **Change:** the sheet and the desktop dropdown cap their height and scroll.
- **Files:** `app/ui/nav-bar.tsx`.
- **Needs:** nothing beyond the app.


### Purchase orders: full printed notes on read, delivery address editable
- **Problem:** the assistant's context shows a PO's vendor-facing notes cut at 300 characters, and changing them replaces them, so an edit from the cut copy could lose the end. And a delivery address could only change by redrafting the PO under a new number.
- **Change:** reading a PO returns its printed notes (both languages) and delivery address in full, and the context says when the notes it shows are cut. `update_purchase_order` takes `deliverTo`.
- **Files:** `lib/mouse/records.ts`, `lib/mouse/context.ts`, `lib/mouse/tools.ts` (`update_purchase_order`).
- **Needs:** nothing beyond the app.


### A maker's stock lands in one place
- **Problem:** a maker whose stock is kept at a named location (a sewing room) could also be named as a vendor, so the same place built up two separate counts depending on how a transfer or log named it.
- **Change:** `stockPlace` turns a vendor listed in `MAKER_LOCATIONS` into its location everywhere stock is written: logging and transfers.
- **Files:** `lib/maker-use.ts` (`stockPlace`), `lib/mouse/tools.ts` (`writeEvent`, `transfer_component_stock`), `tests/maker-use.test.ts`.
- **Needs:** nothing beyond the app.


### A returned exchange can become a refund
- **Problem:** a return booked in as an exchange had no refund button, so when the customer later chose a refund (the size they wanted never came back) staff refunded it by hand in the store admin, where it was easy to restock the item and refund nothing.
- **Change:** a support case with an exchange return shows "They want a refund instead", which turns it into a refund waiting for approval; the refund itself is still its own tap, less the restocking fee.
- **Files:** `app/(main)/support/actions.ts` (`switchReturnToRefund`), `app/ui/support-case.tsx`.
- **Needs:** Shopify and email.


### Recipe: lines by size can replace an every-variant line in one change
- **Problem:** turning one every-variant recipe line into lines by size ("12 yards, but 17 on the larger size") was refused as double counting until the old line was removed in a separate step.
- **Change:** when the lines set by size in one change cover every size the product comes in, the every-variant line for that component is replaced in the same transaction and the change says so. Anything short of every size is still refused.
- **Files:** `lib/bom.ts` (`coversEverySize`), `lib/mouse/tools.ts` (`update_product_bom`), `tests/bom-every-size.test.ts`.
- **Needs:** nothing beyond the app.


### A mistyped item id names the item it was almost certainly meant to be
- **Problem:** the assistant copies long random ids to change or close a todo, and a one-character slip was refused with a list of 30 open ids to re-copy from. It made the same slip again from that list, so the change never landed.
- **Change:** when the given id is within two characters of exactly one real item, or has the right start (the first 13 characters of a cuid: its time and counter) with a made-up tail, the refusal names that item and its exact id (or says it is already closed). No guess is made when nothing, or more than one item, is that close, and nothing is changed until the assistant calls again with the real id.
- **Files:** `lib/near-id.ts` (`nearestId`), `lib/mouse/tools.ts` (`nearItem`, used by `resolve_item` and `update_todo`), `tests/near-id.test.ts`.
- **Needs:** nothing beyond the app.


### Discount codes on an invoice, checked and applied by Shopify
- **Problem:** the assistant could take a percentage or a named amount off an invoice, but not a store discount code, so a code someone named was turned into a hand-worked amount instead (and the amount was slightly wrong).
- **Change:** `invoice_live_sale` takes `discountCode`. The code is looked up in Shopify first; one that does not exist is refused with the codes whose names are close. It goes on the draft as a real discount code, and because Shopify silently skips a code an order is not eligible for, the draft is priced by Shopify and refused unless the code actually appears among the applied discounts. A code goes on alone, not with a percentage or amount off.
- **Files:** `lib/live-sale.ts` (`InvoiceOptions.discountCode`, `draftInput`, `quoteLiveSale` `codeOff`, `codeApplied`, `checkDiscountCode`), `lib/mouse/tools.ts` (`invoice_live_sale`), `tests/live-sale-discounts.test.ts`.
- **Needs:** Shopify.


### Withdraw an unpaid invoice
- **Problem:** an invoice sent to ship that turned out to be wrong (the sale was in person after all) could not be taken back by the assistant; the draft had to be deleted by hand in the store admin before a correct one went out.
- **Change:** `withdraw_invoice` deletes an unpaid draft invoice by its number after a person confirms, so the customer's payment link stops working. A paid one is refused, since it is an order by then. Never from an email run.
- **Files:** `lib/live-sale.ts` (`withdrawDraft`), `lib/mouse/tools.ts` (`withdraw_invoice`), `lib/mouse/team-mail.ts`, `lib/mouse/tool-kinds.ts`, `lib/mouse/prompt.ts`.
- **Needs:** Shopify.

### Same to-do words about a different product are not a copy
- **Problem:** the duplicate guard on new to-dos matched on wording alone, so "size chart" for one product was refused as a copy of "size chart" for another.
- **Change:** an open item tied to a different product, vendor or order is left out of the duplicate check; untagged items still count.
- **Files:** `lib/mouse/tools.ts` (`otherThing`, `alreadyOpen`), `tests/todo-other-thing.test.ts`.
- **Needs:** nothing beyond the app.

### Spreadsheets in chat and in Files
- **Problem:** the chat and Files took only PDFs and images, so an Excel or CSV someone sent the assistant never arrived and nothing could be done with it.
- **Change:** chat and Files accept .xlsx and .csv (known by file name when a phone gives a vague type). Claude cannot read a workbook, so each sheet goes to the model as its name and then its rows as CSV, capped at 60,000 characters with a note saying so when cut. The original file is kept as sent. A spreadsheet kept in Files is read the same way by `read_file`.
- **Files:** `lib/sheet-type.ts`, `lib/sheet-text.ts`, `lib/mouse/agent.ts` (`attachmentBlock`), `app/api/chat/route.ts`, `app/ui/chat.tsx`, `lib/files.ts`, `app/(main)/files/file-controls.tsx`, `lib/mouse/tools.ts` (`read_file`), `tests/sheet-text.test.ts`.
- **Needs:** nothing beyond the app (ExcelJS, already a dependency).

### A line sheet without prices, for stylists and press
- **Problem:** the only line sheet was the wholesale one, with wholesale, retail and minimum-order columns and trade terms, which must not go to a stylist; a second sheet kept by hand would drift from the first.
- **Change:** `/wholesale/line-sheet/pdf?for=stylists` draws the same rows in the same order with no money columns or terms footnote, photos about twice the size (fetched at 480px), "Wholesale" dropped from the title, and its own file name. A row needs only a description to print there, since no price is shown.
- **Files:** `lib/line-sheet.tsx` (`SheetFor`, `sheetForOf`, `onTheStylistPdf`, `stylistTitle`, `STYLIST_COLS`, `LineSheetDoc` `for`, `renderLineSheetPdf`, `lineSheetFileName`), `app/wholesale/line-sheet/pdf/route.ts`, `app/(main)/wholesale/page.tsx`, `lib/mouse/prompt.ts`, `tests/line-sheet-stylist.test.ts`.
- **Needs:** Shopify for the photos and descriptions, as the wholesale sheet does.

### Urgent to-do for stylist mail on arrival
- **Problem:** stylist pull requests and collaboration emails ("Brand x Magazine") went unanswered for days, because nothing marked them as needing an answer when they landed.
- **Change:** a fixed rule in code (subject "Brand x …", "pull" in the subject, or a pull request in the first 1,500 characters) raises an urgent to-do the moment such mail is stored, with fixed wording and the subject quoted. Machines and the team's own replies are skipped; a team forward counts. One open to-do per conversation (subject with Re:/Fwd: stripped); once ticked off, the next message in the thread raises a new one. No model is involved and nothing else is written.
- **Files:** `lib/stylist-mail.ts`, `app/api/inbound/email/route.ts`, `tests/stylist-mail.test.ts`. The brand name in the subject pattern is this business's and needs changing for another.
- **Needs:** email (inbound).

### Contacts count as known addresses for sending
- **Problem:** the send guard that refuses addresses held nowhere read vendors, people, stylists, customers and stores, but not the Contacts lists, so the assistant saved a friend of the brand with her address and was still refused when it emailed her.
- **Change:** the check is a pure function over every record's address fields, and a contact's email (not removed) counts. The refusal now names `save_contact` among the ways to record an address first.
- **Files:** `lib/held-address.ts` (`isHeldAddress`), `lib/mouse/tools.ts` (`send_email`), `tests/held-address.test.ts`.
- **Needs:** email.

### Team email from a domain without DMARC can be verified by its signature
- **Problem:** a team member's email is applied only when the receiving server reports DMARC pass. A domain that publishes no DMARC record can only ever get `dmarc=none`, so everything sent from it was answered look-up only, and the reply just said "I can't change anything from email".
- **Change:** when the top Authentication-Results says `dmarc=none`, a passing DKIM signature for the From domain itself (or a subdomain), or Google's per-Workspace default key for it (`<domain-with-dashes>.<n>.gappssmtp.com`), counts as verified. An explicit `dmarc=fail` is never overridden, and only the receiving server's own (topmost) header is read. A team email sent to the assistant that still cannot be verified now gets a reply saying that is the reason, and what to send instead.
- **Files:** `lib/mouse/team-mail.ts` (`signedForFromDomain`, `fromDomainFromHeaders`, `inboundFacts`), `lib/mouse/nightly-pass.ts` (`UNVERIFIED_RULES`), `tests/team-mail.test.ts`.
- **Needs:** email (inbound).

### Size-by-size stock check in the forecast
- **Problem:** the reorder forecast judged each product as one pool of stock, so a size or colour about to sell out hid behind plenty of the others; a product could show months of cover and an order date far off while one popular size had a few days left.
- **Change:** for every product with a lead time, each variant selling at least about three a month in the shop is checked on its own stock plus what is on order for it. Any that will run out before a new run could land (the product's full lead time, or 30 days without one) is named in the forecast note and raises one alert per product (urgent when the first runs out within two weeks), cleared automatically once it no longer holds. Shop sales only: a one-off wholesale shipment is not a steady rate.
- **Files:** `lib/forecast.ts` (`thinVariants`, `thinText`, `recomputeForecasts`, `refreshForecastsAndAlerts`), `tests/forecast-thin.test.ts`.
- **Needs:** sales data per variant (Shopify sync here).

### Keep one-off listings out of the app with a Shopify tag
- **Problem:** the nightly sync brings every new for-sale Shopify listing into the app (or asks whether it is a lookalike of something already there). One-off pieces sold on their own, such as blemished samples at a sale, would arrive as products, count as stock against the real item, or raise a question per piece.
- **Change:** a listing tagged `sample-sale` in Shopify is never brought in: the sync lists it as kept out and moves on. Its sales are not counted against any app variant, so the forecast ignores them too.
- **Files:** `lib/integrations/shopify.ts` (`KEPT_OUT_TAG`, `keptOutOfApp`, `fetchAllVariants` reads product tags), `lib/integrations/shopify-sync.ts`, `tests/kept-out.test.ts`.
- **Needs:** Shopify.

### A Drive page: Google Drive links by section, and a Drive search
- **Problem:** the team's working documents live in Google Drive, and getting to the right one meant digging through Drive or old messages.
- **Change:** a Drive page lists kept Google Drive, Docs and Sheets links by section (folded closed, count on the closed line), each one tap to open and labelled Folder, Doc, Sheet and so on. Links already kept on products show under "Style folders". A search box opens Google Drive's own search in the person's signed-in browser, so no Google key or OAuth is needed and nothing in Drive is read. Links are kept files with a url, pinned to a section through the existing file-link table (kind "drive"), so no schema change. Add from the page, or the assistant's `keep_link` with `driveSection`.
- **Recently edited (added the same day):** the five files edited most recently show at the top of the page. The app still holds no Google key: a scheduled Claude run calls the Google Drive connector's search with `recentQuery()` (one company folder at any depth, plus files owned by company addresses, so nothing else in a personal Drive shows) and runs `scripts/drive-recent.ts`, which keeps the newest five (`pickRecent`) and replaces the stored list in one transaction (`replaceRecent`, table `DriveRecent`, migration `20261119230000_drive_recent`). The folder id and owner addresses in `lib/drive.ts` are this business's and need changing for another.
- **Files:** `lib/drive.ts`, `app/(main)/drive/` (page, controls, actions), `app/ui/nav-bar.tsx`, `lib/files.ts` (`recordHref`), `app/(main)/files/page.tsx`, `lib/mouse/tools.ts` (`keep_link`), `tests/drive.test.ts`, `prisma/schema.prisma` (`DriveRecent`), `scripts/drive-recent.ts`.
- **Needs:** nothing beyond the app for the links; the recent list needs the Google Drive connector in a scheduled run.

### Sliding sign-in: stay signed in while you use the app
- **Problem:** the session cookie lasted a fixed 30 days from sign-in, so people who used the app every day were still sent back to the login page each month to find their personal link or the password.
- **Change:** the session lasts 180 days and the proxy renews it on any visit more than a day after it was issued, keeping the same person on it. Only six months without opening the app signs someone out. Sign-in itself and the personal links are unchanged.
- **Files:** `lib/session-core.ts` (new, edge-safe: `signSession`, `shouldRenew`, `cookieOptions`), `lib/session.ts`, `proxy.ts`, `tests/session-sliding.test.ts`.
- **Needs:** nothing beyond the app.

### Free shipping and per-item notes on customer invoices
- **Problem:** a shipped customer invoice could not waive shipping (the customer always picked a paid rate at checkout) or carry a note about an item, so a request like "no shipping charge, note: extra holes punched in" stopped the assistant entirely.
- **Change:** `invoice_live_sale` takes `freeShipping` (shipped only: a $0 shipping line on the draft, which checkout honours) and a per-item `note`, stored as a Shopify line item property so it prints under the item on the invoice, the order and the packing slip. Checked with Shopify's draft calculation before release.
- **Files:** `lib/live-sale.ts` (`SaleLine.note`, `lineNoteAttributes`, `draftInput`), `lib/mouse/tools.ts` (`invoice_live_sale`), `tests/invoice-free-ship-note.test.ts`.
- **Needs:** Shopify.

### Switch a shipped invoice to "handed over"
- **Problem:** an invoice sent to ship turned out to be for goods the customer already had. The only plan was a reminder to mark it handed over once paid, but nothing acts on a payment, and Shopify had the paid order ready for a label six minutes later, so a second piece was shipped. The assistant had also sent the invoice when the person only said the draft looked right.
- **Change:** a `mark_handed_over` tool. On an unpaid draft it removes any shipping charge, completes it as an unpaid order (stock comes off), marks it fulfilled and emails a fresh payment link, the same path an in-person sale takes. On an order not yet fulfilled it marks it fulfilled with no label and no email. An order already shipped is refused with its tracking number and a prompt to check stock. Both steps show first and need a yes; the draft step never runs from email. The invoice tool and prompt now say that approving a draft is not a send, and that the switch happens when someone says so, never as a reminder.
- **Files:** `lib/live-sale.ts` (`handOverBlocked`, `readOrderForHandOver`, `markOrderHandedOver`, `handOverDraft`), `lib/mouse/tools.ts` (`mark_handed_over`, `invoice_live_sale` description), `lib/mouse/prompt.ts`, `lib/mouse/tool-kinds.ts`, `tests/hand-over.test.ts`.
- **Needs:** Shopify; Shopify's own invoice email for the new payment link.

### Shopify product search also matches the web address and SKU
- **Problem:** the assistant's Shopify search matched product titles only. A product named differently in the app than in Shopify (the handle still carrying the app's word) came back as "not found", so the assistant doubted a link that was in fact live.
- **Change:** `find_in_shopify` searches the title, the handle and the SKU together; a product link still searches by its handle.
- **Files:** `lib/shopify-import.ts` (`shopifySearchQuery`), `lib/mouse/tools.ts` (`find_in_shopify` description), `tests/shopify-import.test.ts`.
- **Needs:** Shopify.

### Find an unpaid draft by customer, without its number
- **Problem:** asked to "send the Cosimo invoice", the assistant searched chat history and email, found nothing (the draft had been made from an email in a separate run), told the owner there was no such invoice, then found it only by trying draft numbers one at a time.
- **Change:** an `open_drafts` look-up lists Shopify drafts not yet paid (unsent, or sent and waiting), newest first, filtered by a store, person or email. The prompt and tool text say to look there first whenever an invoice is named without its D number.
- **Files:** `lib/live-sale.ts` (`openDrafts`, `draftMatches`), `lib/mouse/tools.ts` (`open_drafts`), `lib/mouse/tool-kinds.ts`, `lib/mouse/prompt.ts`, `tests/open-drafts.test.ts`, `tests/tool-kinds.test.ts`.
- **Needs:** Shopify.

### Troubleshooting log rows show the latest occurrence
- **Problem:** a repeated failure only raised its count, so the row kept the question, door and input from the first time it happened. A turn that ran out of budget weeks later was listed under a message from a month before, and whoever read the log went looking at the wrong conversation.
- **Change:** a repeat also updates the row's question, source and tool input to the latest occurrence (the question only when the run had one).
- **Files:** `lib/mouse/issues.ts` (`repeatUpdate`), `tests/mouse-issues.test.ts`.
- **Needs:** nothing.

### New sizes on a product split across several Shopify listings
- **Problem:** one app product can be several Shopify products, for example one listing per colour. The product then has no single Shopify id, so adding a size was refused with "no Shopify listing on record", even though every variant was linked. Separately, a new size copied its sibling's inventory policy, so on a product that takes pre-orders it could never show as sold out.
- **Change:** each colour goes to the Shopify listing its own linked variants are on (`listingsForColours`, which reads the variant-to-listing link from Shopify). It refuses a colour with no linked variant, or one linked across two listings, rather than guessing. Every listing is planned before anything is created, so a problem on one colour makes nothing on the others. A new `soldOut` option sets the policy to DENY for the new variants only.
- **Files:** `lib/shopify-variants.ts` (`listingsForColours`, `addVariantsInShopify`, `variantInput`), `lib/mouse/tools.ts` (`create_product_variants`), `tests/shopify-variants.test.ts`.
- **Needs:** Shopify.

### Forward a received email with its attachments
- **Problem:** the assistant could read a PDF that arrived by email but had no way to pass it on. Its send tool could only attach files already saved in the Files area, so "forward that invoice to the bookkeeper" ended in "I can't forward an email or its PDF yet".
- **Change:** the send tool takes `forward: <received email id>`. The original's text goes below the person's note under a standard "Forwarded message" header, subject defaults to "Fwd: …", and every attachment is fetched from Resend's receiving API and attached again, whatever its type. All or nothing: a file that cannot be fetched, or more than 28MB / 20 files, sends nothing. Mail to the public support address and mail whose content was cleared by the storage clean-up are refused. The tool's existing draft-first rule, known-address check and team-only rule for runs started by email all still apply.
- **Files:** `lib/forward-email.ts` (`forwardSource`, `forwardSubject`, `forwardBody`, `forwardAttachments`), `lib/mouse/tools.ts` (`send_email`), `lib/mouse/prompt.ts`, `tests/forward-email.test.ts`.
- **Needs:** email (Resend inbound and outbound).

### Clearing a purchase order date, removing unused variants, sizes renamed in the materials list
- **Problem:** four small gaps showed up on one day. Clearing an order's expected date with "" crashed on an invalid date, so a date nobody had set stayed on the order. Renaming a product's sizes left size-specific materials lines pointing at the old name. The assistant had no way to remove variants that should never have existed. And when it called an action name as if it were a tool, it was only told "not available", so it gave up.
- **Change:** order dates go through `poDate`, which reads "" as clear and refuses anything that is not a date, in words. `rename_variant_sizes` renames matching materials lines in the same transaction, and refuses a rename that would make two lines for the same material and size. A new `remove_unused_variants` tool removes only variants with no Shopify link, no stock and nothing pointing at them, all or none. The runner's refusal for an unknown tool names the tool that has that action.
- **Files:** `lib/po-date.ts`, `lib/size-rename.ts`, `lib/mouse/unknown-tool.ts`, `lib/mouse/runner.ts`, `lib/mouse/tools.ts` (`update_purchase_order`, `rename_variant_sizes`, `remove_unused_variants`), `lib/mouse/tool-kinds.ts`, `tests/po-date-and-sizes.test.ts`.
- **Needs:** nothing.

### Plain questions go to the cheaper model
- **Problem:** chat sends a question to the cheaper model only when it passes a strict word filter. Any action word used as a noun ("when do we next need to order tees?"), any "and", or a question that follows a reply asking something sent it to the expensive model. 95% of one month's chat went there. A replay of 21 real messages on both models found the cheaper one as good on questions and weaker on requests to change things.
- **Change:** `plainQuestion` sends a single question, asked as a question, to the read lane whatever words it uses. These still go to the expensive model: more than one question, anything after the question mark, "can you"/"please", corrections, judgement words, files, the expensive-model-only tools (now including invoices and drafts), and an action word joined on with "and". The read lane runs at high effort (it was medium), as in the replay. A one-off replay script compares the two models in practice mode, with a toolless judge.
- **Files:** `lib/mouse/route.ts` (`plainQuestion`, `NEEDS_OPUS_TOOL`), `lib/mouse/agent.ts` (`READ_LANE_EFFORT`, `actionsCarriedOut` exported), `scripts/sonnet-chat-replay.ts`, `tests/route.test.ts`, `tests/read-lane.test.ts`.
- **Needs:** nothing (the read-lane switch `MOUSE_READ_LANE=1` must be on).

### Add lines to an existing purchase order
- **Problem:** the line tool could only change lines that were already on an order. Adding a size to an order that had already gone out meant cancelling it and drafting a replacement, which gave the vendor a number they had never seen and left the old order's history on a cancelled record.
- **Change:** `update_purchase_order_lines` takes `addLines`, in the same shape as a new order's lines (exactly one of component, variant or description, plus a quantity and unit). On a sent order this goes through the existing revision path: `revisingSentOrder` is required, the lines are frozen like the others, and "N lines added" goes into the internal revision note. A component line falls back to the component's own cost; a finished unit never gets a guessed price. Everything is checked before anything is written.
- **Files:** `lib/po-new-line.ts`, `lib/mouse/tools.ts` (`update_purchase_order_lines`), `tests/po-new-line.test.ts`.
- **Needs:** nothing.

### Low-stock warnings a month ahead, size by size, in the morning email
- **Problem:** a steady slow seller (about 3 a month) sold out with no warning. The size-by-size check had a floor of 3 a month on a rate weighted to the last fortnight, so one quiet month dropped it out right as it ran down. It only fired once stock was already inside the restock lead time, so any warning came too late to act on. It skipped products the pooled forecast could not judge (a missing count or lead time), and sizes with no sales in the last 56 days because they were sold out. And the warnings only showed on the home page, not in the daily email.
- **Change:** the per-size pace is the higher of the weighted recent rate and the flat 90-day rate (`shopPace`), with a floor of 2 a month. A size is flagged once its stock plus what is on order lasts less than its lead time plus `HEADS_UP_DAYS` (30): WARNING while there is still time, URGENT inside the lead time. It runs before the pooled forecast's early exits. Stock below zero (pre-sale) reads as "sold out with N on pre-order". Open `thin:` and `order:` alerts become lines in the daily email (`stockItem`), linking to the product or component; snoozed ones stay out.
- **Files:** `lib/forecast.ts` (`thinVariants`, `shopPace`, `thinAlert`, `thinText`, `recomputeForecasts`, `refreshForecastsAndAlerts`), `lib/mouse/daily-cheese.ts` (`stockItem`), `tests/forecast-thin.test.ts`.
- **Needs:** Shopify (sales history) and email (the daily email).

### A shorter morning email: three to-dos, the rest folded
- **Problem:** the daily email listed every red item as its own box, 35 of them one morning. The same delivery came twice (a "collect it" to-do and the PO coming due, worded differently), each low-stock product came twice (by size and as a reorder), and to-dos months old led every edition. Readers stopped finding what mattered.
- **Change:** the email opens with a fixed one-line headline ("3 to do first. 13 more can wait."), then at most three to-dos, each a verb and a deadline ("Today", "By Tue 8 Dec", "4 days late") with whose it is. The three are picked in a fixed order, no model: customer replies waiting, anything urgent or a delivery due today or tomorrow, restocks with an order-by date inside a week, other things due today or tomorrow, late deliveries, late to-dos, then what is coming up. Everything else folds into "Later", one line per kind. Every stock alert becomes one restock line read from the forecast's own wording (`stockSummary`). A to-do that covers a PO coming due on the same day (it names the PO, or its vendor and every product) replaces the PO line (`coversPo`). To-dos open three weeks or more past their date get a "Still needed?" suggestion each night (`suggestStaleCloses`), leave the email, and show on Home with Keep and Close but no Close all; kept ones come back and are not asked again for a month. Housekeeping and app updates move to one line each at the bottom; app updates stay in full in the text, which is how each is announced only once.
- **Files:** `lib/mouse/daily-cheese.ts` (`arrange`, `render`, `stockSummary`, `whenLabel`, `splitWho`, `tidyUp`, `STILL_NEEDED`), `lib/mouse/dupes.ts` (`coversPo`), `lib/mouse/tidy.ts` (`suggestStaleCloses`), `app/api/cron/nightly/route.ts`, `app/ui/suggested-closes.tsx`, `app/(main)/page.tsx`, `app/(main)/items/page.tsx`, `app/(main)/items/actions.ts`, `tests/daily-cheese-layout.test.ts`.
- **Needs:** email.

### Component stock in the Claude connector
- **Problem:** the read-only connector could read finished-goods stock but not components or materials. "How much of this leather is left at the maker?" had to be rebuilt by hand from supplier invoices and the recipes, although the app already keeps that count per place.
- **Change:** a new read tool, `list_component_stock`, returns each component's total, the count at each place (the studio or a vendor), what is still on order, the reorder level, and its latest stock movements so a number can be traced. It filters by words in the name, by where it is held, and by category. It runs in the same READ ONLY transaction and scrubber as every other look-up. It is not offered to the outside researcher, since it shows where suppliers hold what.
- **Files:** `lib/mcp/tools.ts` (`listComponentStock`, `MCP_TOOLS`), `lib/mcp/server.ts` (instructions), `tests/mcp-connector.test.ts`.
- **Needs:** nothing.

### Materials taken by the recipe at a maker who never counts
- **Problem:** fabric and leather are never taken off on delivery, because a maker normally counts what is left after cutting. One maker never sends that count, so her leather only ever went up: the app showed about three times the silver leather she really had, which hides when to reorder.
- **Change:** makers listed in `MATERIAL_BY_RECIPE` have their MATERIAL recipe lines taken off their count when finished goods arrive, in the same pass and under the same `[made-from <receipt>]` marker as trims. A recipe line with no quantity (0, not yet known) takes nothing. Everyone else is unchanged. Past deliveries can be backfilled once, with a separate `[material-from <receipt>]` marker so the backfill can't run twice.
- **Files:** `lib/maker-use.ts` (`MATERIAL_BY_RECIPE`, `trimsUsed` `opts.material`, `takeMakerTrims`), `tests/maker-use.test.ts`.
- **Needs:** nothing.

### SKUs for combined sizes (S/M, L/XL)
- **Problem:** the SKU format allows only number codes and fixed letter codes (XS, SM, MD, LG, XL, PT, OS), so a product sold in combined sizes could get no SKU at all, and proposing a new code was refused.
- **Change:** `combinedSizeCodes` numbers a product's combined sizes smallest first (S/M = 01, L/XL = 02), but only when every half is a plain size word, so the order is certain; otherwise it returns nothing. `assignSkus` uses it when the normal size mapping has no code. The size-code refusal now tells the assistant this instead of sending it to a person.
- **Files:** `lib/style-system.ts` (`combinedSizeCodes`), `lib/style-admin.ts` (`assignSkus`, `proposeCode` message), `tests/po-date-and-sizes.test.ts`.
- **Needs:** nothing.

### Bill-payment emails offer to close the matching "Pay" to-do
- **Problem:** QuickBooks emails the assistant's inbox each time a bill payment goes out ("Processing payment to X", "700.00 will be withdrawn"), but nothing compared those emails with the to-do list. Paid bills stayed open as "Pay X" to-dos for weeks.
- **Change:** a nightly code-only step reads the last 45 days of those emails, parses the payee and amount, and finds an open to-do that starts with "Pay", names the payee (company words like LLC or Design aside, possessive s ignored) and, if it gives an amount, gives the same one. When exactly one to-do matches and the email passed DMARC, the to-do is offered on Home with the payment named. A person taps Close, since an email is never an instruction. A to-do kept open after that email is not offered again for it.
- **Files:** `lib/paid-todos.ts` (`parsePayment`, `paysTodo`, `paidSuggestion`), `lib/mouse/tidy.ts` (`suggestPaidCloses`), `app/api/cron/nightly/route.ts` (step `paidTodos`), `tests/paid-todos.test.ts`.
- **Needs:** email (inbound, with QuickBooks bill-pay notices going to that inbox).

### Mark a PO received without touching stock
- **Problem:** the only way to mark a purchase order received was to log a receipt, which also adds stock. When a delivery had been counted before its receipt was logged, the assistant had to add the stock and then reset it with a count, so the ledger showed a brief double.
- **Change:** a `tick_off_po` tool marks the PO lines received using the existing receipt logic (`receiveOnPo`) and writes no stock entry. Its description limits it to deliveries already counted. It refuses an item that isn't an open line or more than the PO still owes, and then marks nothing.
- **Files:** `lib/po-tick.ts` (`tickOffProblems`), `lib/mouse/tools.ts` (`tick_off_po`), `lib/mouse/tool-kinds.ts`, `tests/po-new-line.test.ts`.
- **Needs:** nothing.

### Material and trim orders take off stock already held
- **Problem:** the assistant drafted a fabric order for the full quantity a production run needed while its own records showed a third of it sitting as leftover at the sewing factory. The figure was in its context; nothing in the drafting path checked it.
- **Change:** creating a purchase order, adding a line, or raising a component line's quantity is refused while that component is held anywhere (studio or any vendor) unless the line gives `totalNeeded` (the job's whole need before stock, in the line's unit) or `keepStockReason`. With `totalNeeded`, code takes everything held off and caps the order at what is left, rounded up to a whole purchase unit (rolls convert via the existing unit logic); a smaller order always passes, since quantities are the person's. Lowering a quantity never needs a reason. A line written out as a description that names a held component (full name or supplier style number) is refused too, so the check cannot be sidestepped. The deduction is returned to the assistant to say and kept as an internal note on the order, never in the vendor-facing notes. Counts older than 30 days (by last ledger movement at that place) are still taken off but flagged to confirm before sending. Prompt rule added to match.
- **Files:** `lib/po-on-hand.ts` (`onHandGate`, `checkComponentLines`, `describedComponent`, `checkDescribedLines`, `stockCheckText`), `lib/mouse/tools.ts` (`create_purchase_order`, `update_purchase_order_lines`), `lib/mouse/prompt.ts`, `tests/po-on-hand.test.ts`.
- **Needs:** nothing.

### Reply to the assistant from the Claude Connector page, and only recent items shown
- **Problem:** the page listing what a Claude chat told the assistant (and its replies) had no way to answer a reply, and it kept every exchange back for months.
- **Change:** each assistant reply has a "Reply to Mouse" box that sends into the same conversation, quoting the start of the item being answered so the assistant knows which one, as the signed-in person. Only the last 14 days are listed; older messages are counted and kept (nothing is deleted), so the assistant still has the context. `PageChat` gained optional `thread` and `replyingTo` props for this.
- **Files:** `lib/mcp/told-view.ts` (`recentTold`, `replyQuote`), `app/(main)/connector/page.tsx`, `app/ui/page-chat.tsx`, `app/api/chat/route.ts` (page name), `tests/told-view.test.ts`.
- **Needs:** nothing.

### Tiered per-lot pricing checked when planning a production run
- **Problem:** a dye house charging a flat price per colour lot by weight band means one unit too many in a colour can double that colour's cost, and the assistant only noticed lots sitting on a band edge after the quantities were set.
- **Change:** a pure planner takes units per colour, plans each lot's weight at a deliberately heavy weight per unit, keeps a 3% buffer under every band edge, and says the cost per unit for each colour. It flags lots inside the buffer or just over the band below, suggests filling a band only where weeks of stock at landing (from the same sales figures as the reorder maths) stay under 26, suggests pulling slow colours down a band, and warns when suggestions would take the run under a maker's minimum. A read-only tool exposes it, the draft-order tool appends it for any product whose colourways carry dye-house names, the router sends dye questions to the stronger model, and a prompt rule requires it. The bands, weight, buffer and minimum are constants at the top of the file.
- **Files:** `lib/dye-lots.ts`, `lib/mouse/tools.ts` (`dye_lot_plan`, `create_purchase_order`), `lib/mouse/tool-kinds.ts`, `lib/mouse/route.ts`, `lib/mouse/prompt.ts`, `tests/dye-lots.test.ts`, `tests/tool-kinds.test.ts`.
- **Needs:** sales history (Shopify) for the "steady seller" judgement; works without it, treating every colour as not steady.

### Notes search matches every word, and the name of what a note is about
- **Problem:** the connector's `search_notes` matched the whole query as one phrase. "Cinturificio minimum" and "belt minimum" returned nothing, though a note on that vendor said "about 10 pieces minimum" in a sentence about belt samples, so a fact the assistant already held was reported as never recorded.
- **Change:** the query is split into words (up to 8, punctuation trimmed); every word must appear, in any order, either in the note or in the name of the vendor (name or legal name), product or component the note is attached to.
- **Files:** `lib/mcp/tools.ts` (`noteWords`, `search_notes`), `tests/mcp-connector.test.ts`.
- **Needs:** nothing.

### Purchase order lines grouped by colour, then size
- **Problem:** order lines printed in the order they were added, so a colour's sizes could be split up (Small, then other colours, then that colour's Large), and sizes added later landed at the bottom. Vendors read the document colour by colour.
- **Change:** a pure `sortPoLines` puts every line of one colour (product + colourway, or the sent snapshot's product and colour) together, smallest size first (XXS, XS, S, M, L, XL, then 00, 0, 1, 2, 3..., one size last, unknown sizes after in entered order). Colours keep the order they first appear in, and component or written-out lines stay where they were. Applied to the PDF (and so the emailed attachment), the vendor web page, the PO list, the connector's `get_purchase_order`, the assistant's context and records, and the assistant's line-number edits, so "line 3" still means the third printed row.
- **Files:** `lib/po.ts` (`sizeRank`, `sortPoLines`), `lib/po-pdf.tsx`, `app/po/[poNumber]/page.tsx`, `app/(main)/purchase-orders/page.tsx`, `lib/mcp/tools.ts`, `lib/mouse/context.ts`, `lib/mouse/records.ts`, `lib/mouse/tools.ts` (`update_purchase_order_lines`), `tests/po-line-order.test.ts`.
- **Needs:** nothing.

### Daily digest: one item per line, drafts never "late", stale to-dos cut to what costs money
- **Problem:** the lower half of the daily digest email ran its lists together as one paragraph of links separated by semicolons. Thirty-odd stale to-dos (open three weeks or more) filled half a phone screen and could not be scanned, and a draft purchase order that had never been sent was listed under "Late deliveries".
- **Change:** every "Later" group, and the tidy-up list, renders as a table with one item per row and how late or how old on the right (late in red). Draft POs get their own group, "Draft POs not sent yet", with the day they were made; a draft is never counted as late. Stale to-dos show a count, at most three picked by fixed words (money first: pay, paid, payment, invoice, a dollar amount; then stock: running low, reorder, restock, sold out), oldest first, and one button to the home page's "Still needed?" list (now anchored `#still-needed`), saying how many more are about money. Multi-product PO lines name two products and "N more".
- **Files:** `lib/mouse/daily-cheese.ts` (`pickStale`, `arrange`, `whenLabel`, `render`), `app/ui/suggested-closes.tsx`, `app/(main)/page.tsx`, `tests/daily-cheese-layout.test.ts`.
- **Needs:** email.

### Files kept on a purchase order go out with it
- **Problem:** a supplier asked for a photo of the print being reordered "with the order", and a purchase order could carry only its lines and notes. The photo had to go in a second email that could go missing or arrive without the order, and the assistant said it had no way to attach one.
- **Change:** a purchase order is now something a kept file can be linked to (`purchase_order`, by id, found by number). A JPEG or PNG on the order prints on the PO PDF and web page under Reference (localised label), whole and kept with its heading; every linked file with bytes is attached to the PO email beside the PDF, refused before sending if they total over 20 MB. The assistant gets `attach_file_to_po` (link or remove a kept file by title or id; says when a sent order needs resending), `keep_file`/`keep_link` can link straight to a PO, the PO page has "+ Add a file", Files lists and links orders, and `scripts/attach-po-file.ts` does it from a terminal.
- **Files:** `lib/po-files.ts`, `lib/files.ts` (`LINK_KINDS`, `poNumberOf`, `poLinkName`, `checkLinks`, `recordHref`, `linkTargets`), `lib/po-pdf.tsx`, `lib/po-strings.ts`, `app/po/[poNumber]/page.tsx`, `app/(main)/files/page.tsx`, `app/(main)/files/file-controls.tsx`, `lib/mouse/tools.ts` (`attach_file_to_po`, `send_purchase_order`, `keep_file`, `keep_link`), `lib/mouse/tool-kinds.ts`, `scripts/attach-po-file.ts`, `tests/po-files.test.ts`.
- **Needs:** email, for the attachments.

### A purchase order that is emailed counts as sent, whoever it goes to
- **Problem:** `send_purchase_order` with a `to` override (the PDF going to a go-between, such as a production manager who passes orders to the factory) left the order as DRAFT, because the supplier's own address was not on it. The order was really placed, but the forecast, home page and reorder figures never counted it as on order, and the team had to remember to mark it sent by hand.
- **Change:** every PO email moves a DRAFT order to SENT and stamps the order date if none is set, with the same notes check, pattern gate, line snapshot and component kickoff as a send to the vendor. The only exception is a new `reviewOnly` flag, for a copy the person says in words is only to look over; it needs `to` and is refused without one. A re-send never winds back a part-received order's status. Pure decision in `poSendPlan`.
- **Files:** `lib/po-send.ts`, `lib/mouse/tools.ts` (`send_purchase_order`), `tests/po-send.test.ts`.
- **Needs:** email.

### Separate deliveries told apart by their paperwork
- **Problem:** to stop one pickup being logged twice, a second receipt of the same item within a week is held with a question. Two real deliveries a day apart, with different packing lists, were held too. In an email-driven run there is nobody to answer, so the second delivery sat unlogged until someone retried.
- **Change:** `paperworkNumbers` reads supplier document numbers from a receipt's note (packing list, slip, invoice, receipt, order, tracking; never a PO number, since one PO can arrive in several deliveries). When both notes name paperwork and none of it matches, `isRepeatOf` and `looksLikeSameDelivery` treat them as separate deliveries. The same paperwork, or none, still triggers the question.
- **Files:** `lib/inventory-duplicate.ts` (`paperworkNumbers`, `differentPaperwork`, `EventKey.note`), `tests/inventory-duplicate.test.ts`.
- **Needs:** nothing.

### Email that only copies the assistant is read as an FYI
- **Problem:** the inbound webhook's `to` is the mailbox the email was delivered to, so every email reaching the assistant reads as written to it, even when it was only on the Cc line. The background read of unread mail then treated requests between other people ("can you send the swatches by Friday?") as its own work and raised to-dos and questions for them. The team-email path already checked the real To line; the general mail read did not.
- **Change:** the read now fetches each email's own headers once per pass and marks it copied when our mailbox is on the Cc line and not the To line (`onlyCopied`; mail naming our mailbox on neither line, such as Bcc or a forward from another inbox, is read as before). A copied email opens with "COPIED, FYI only ... written to <To line>" (`mailHeading`), and the read's rules say it is background: no to-dos, flags or questions about what it asks, only a question for a change to records it states as settled fact.
- **Files:** `lib/mouse/team-mail.ts` (`ccLineFromHeaders`, `addressesIn`, `onlyCopied`, `mailHeading`, `inboundFacts` now returns the To and Cc lines), `lib/mouse/nightly-pass.ts` (`RULES`, per-pass headers cache), `tests/team-mail.test.ts`.
- **Needs:** email (inbound, Resend's raw message for the headers).

### Change announcements in the daily brief are short titles with a page for the detail
- **Problem:** every change shipped to the app was announced once in the morning brief by its full write-up. After a busy day that meant a dozen paragraphs at the bottom of the email, and the `<details>` fold meant to hide them opens by itself in Gmail.
- **Change:** each entry in `WHATS_NEW` now carries a `title` (a few words) beside its `text`. The brief lists only the titles, one per row, each linking to its anchor on a new What's new page (`/whats-new`), which shows every update in full, by day, the last month open and older months folded. An update counts as announced when an earlier edition carried its full text (older editions) or its anchor link (`updateAnchor`), so nothing repeats across the switch. Tests hold titles to eight words and anchors unique.
- **Files:** `lib/whats-new.ts` (`Update.title`, `unannounced`, `updateAnchor`, `byDay`), `lib/mouse/daily-cheese.ts` (`newLines`, `render`), `app/(main)/whats-new/page.tsx`, `app/ui/nav-bar.tsx`, `tests/daily-cheese-links.test.ts`, `tests/daily-cheese-layout.test.ts`.
- **Needs:** email.

### The assistant edits Shopify listings itself, and the sync carries renames and deletions
- **Problem:** the assistant could add a size to a listed product and nothing else, so price changes, renaming sizes, deleting a size, tax and category, shipping weight, sales channels and draft/active status all came back as "I couldn't do this" for a person to do in Shopify admin. And when someone did change sizes in Shopify, the nightly sync carried neither renames nor deletions: the app kept the old size names and rows linked to Shopify variants that no longer existed.
- **Change:** one tool, `edit_shopify_listing`, with actions look, set_price, rename_sizes (renames the Size option's values, so the same variants keep stock and history), delete_variants (only at 0 stock read live, never every variant), set_tax (taxable on every variant plus a taxonomy category, matched from a few words, never guessed between several), set_weight, publish/unpublish by channel name, and set_status. Each changes Shopify first, reads the listing back, then mirrors the app: size labels and size-specific material lines renamed, a deleted variant removed here if nothing ever touched it, otherwise unlinked and kept for its history with a COUNTED 0 entry so the ledger still adds up. Deleting, unpublishing and draft/archived return the exact question first and act only on `confirmed: true`, never from an email run. The nightly sync now does the same mirroring for changes made by hand in Shopify, and refuses to unlink more than a handful of variants in one night in case Shopify's list came back short. A missing Shopify permission is reported by name.
- **Files:** `lib/shopify-listing.ts`, `lib/shopify-listing-edit.ts`, `lib/integrations/shopify-sync.ts` (`sizesRenamed`, `variantsGone`, `syncProblems`), `lib/mouse/tools.ts`, `lib/mouse/tool-kinds.ts`, `lib/mouse/route.ts` (listing questions go to the stronger model), `lib/mouse/prompt.ts`, `lib/size-rename.ts`, `tests/shopify-listing.test.ts`, `tests/tool-kinds.test.ts`.
- **Needs:** Shopify, with `write_products`; publishing also needs `write_publications`.

### People copied on every purchase order, set once
- **Problem:** the only people copied on every PO were written into the send code, and anyone else had to be added to each vendor's standing cc list. Adding a third person meant editing every vendor by hand, and a vendor set up later left them off.
- **Change:** `PO_ALWAYS_CC_PEOPLE` lists the people copied on every PO by their person record, so their address comes from the record. `poCc` builds the cc list: the company inbox, those people, the vendor's own list and any one-off cc for a real send; only those people and one-off cc for a copy sent internally. Nobody is copied on a message already addressed to them, and every address appears once. A person with no address on file is skipped.
- **Files:** `lib/po-cc.ts` (`PO_ALWAYS_CC_PEOPLE`, `poCc`), `lib/mouse/tools.ts` (`send_purchase_order`), `tests/po-cc.test.ts`.
- **Needs:** email.

### The assistant opens a to-do in full
- **Problem:** the assistant's context lists to-dos and questions by title only, and its record reader opened products, vendors, orders and the like but not to-dos. A list kept in a to-do's detail, such as customers waiting for a restock, could not be read, so "how many are waiting?" went unanswered.
- **Change:** `open_record` takes a to-do or question id and returns `todoRecord`: its title, full detail, due date, whether it is urgent, open or closed (with when and why), who it is for and who raised it, and the record it is about.
- **Files:** `lib/mouse/records.ts` (`todoRecord`, `openRecord`), `lib/mouse/tools.ts` (`open_record` description), `tests/todo-record.test.ts`.
- **Needs:** nothing.

### Shopify listings readable without the sales-channels permission
- **Problem:** reading a Shopify listing also asked for its sales channels, which needs a separate permission (read_publications). Without it the whole read failed, so the assistant could not check sizes, prices or stock on a listing either.
- **Change:** if Shopify refuses the channels alone, `fetchListing` reads the listing again without them (`LISTING_NO_CHANNELS`) and marks the channels unknown, saying which permission is missing. Publishing and unpublishing stop with that message rather than guessing what channels exist.
- **Files:** `lib/shopify-listing.ts` (`fetchListing`, `LISTING_NO_CHANNELS`, `describeListing`), `lib/shopify-listing-edit.ts`, `tests/shopify-listing.test.ts`.
- **Needs:** Shopify.

### The assistant schedules an email for later
- **Problem:** the assistant's email tool could only send at once. Asked on a Saturday to email someone on Monday morning, it could only offer to send it early or wait to be asked again on Monday.
- **Change:** `send_email` takes `send_at`, a date and time read in the business's own time zone (never UTC), up to 29 days ahead. It drafts first as before, saying when it will go; once confirmed, Resend holds the email and sends it at that time, so nothing depends on a cron. Words like "Monday morning" are for the model to turn into a time and say back; code accepts only a full date and time and refuses the past, too far ahead, and times the clocks skip. Attachments are refused for a scheduled send. The time is recorded on the sent-mail row (no schema change), `check_sent_mail` shows held mail as "held, not sent yet", and `cancel_scheduled_email` stops one before it goes. A held email returns `scheduled: true` with no `sent` flag, so it is neither logged as a failed tool nor reported as sent.
- **Files:** `lib/scheduled-email.ts`, `lib/email.ts` (`scheduledAt`, `cancelScheduledEmail`), `lib/mouse/tools.ts` (`send_email`, `check_sent_mail`, `cancel_scheduled_email`), `lib/mouse/tool-kinds.ts`, `lib/mouse/prompt.ts`, `tests/scheduled-email.test.ts`.
- **Needs:** email (Resend).

### The assistant reads PDFs and photos attached to an email it opens
- **Problem:** opening an email gave the assistant its text and its attachments' names only. A supplier invoice that arrived as a PDF in the assistant's own inbox could not be read, so asked to log a delivery against it, the assistant asked a person to type in the quantities from that invoice.
- **Change:** `openEmail` takes an attachment fetcher; `open_email` passes `fileAttachments` (Resend's received-email attachments API), so up to three PDFs or photos under 4 MB come back as `filesForModel` and reach the model as document and image blocks. `toolResultContent` now takes several files (`filesForModel`) as well as one (`fileForModel`), and gives a PDF its filename as the document title. A PDF that could not be fetched is listed in `attachmentsNotRead` rather than skipped silently. Customer mail is still refused before anything is fetched, and the stored chat keeps only ids and sizes, never the bytes. The prompt now says to read a figure off an emailed invoice before asking for it, and that a purchase order the assistant made is its own record: log the PO quantities on delivery, then correct from the invoice.
- **Files:** `lib/email-lookup.ts` (`openEmail`, `EmailFiles`), `lib/mouse/runner.ts` (`toolResultContent`), `lib/mouse/tools.ts` (`open_email`), `lib/mouse/prompt.ts`, `tests/email-lookup.test.ts`.
- **Needs:** email (Resend inbound).

### Outside agents read the database through one service layer
- **Problem:** the only outside door was the Claude connector's handful of fixed tools and a single shared env-var key. Another agent (a personal assistant, a script, a different vendor's AI) could not read most tables, had no way to sync, and every client shared one key that could not be revoked alone. Records carried no version, and only a few tables had `updatedAt`, so nothing could tell what changed.
- **Change:** `lib/core/` is a read layer any client uses. `/api/v1` (REST, OpenAPI 3.1 at `/api/v1/openapi.json`) and five general MCP tools (`describe_schema`, `query_records`, `get_record`, `changes_since`, `summary`) both call it. It gives a data dictionary generated from the Prisma schema's comments, list/get/search with filters and stable cursors, NDJSON bulk export, a change feed with tombstones, provenance (`_meta`: version, updatedAt, last actor, source system) on every record, and calculated views that call the app's own functions (reorder, inventory position, open POs, component costs and stock, vendor spend, margins, cash inputs). Every table now has `updatedAt` and `version`, kept by Postgres triggers that also write `ChangeLog` (a save that changes nothing is not logged). Per-client keys (`ApiClient`, `ApiKey`): issued once on the connector page by a personal sign-in, hash only, revocable and rotatable per key, a client switch, scopes per client (`read`, `contacts`, `pii`, `correspondence`, `chats`, `system`; some tables never readable), a per-minute rate limit, and every call logged without arguments. The scrubber gained a `keepContacts` option for clients allowed contact details; keys, cards and bank details are always removed. Read-only: anything but GET is refused.
- **Files:** `lib/core/` (`read.ts`, `entities.ts`, `schema-parse.ts`, `dictionary.generated.json`, `summaries.ts`, `auth.ts`, `http.ts`, `openapi.ts`, `mcp-tools.ts`), `app/api/v1/[[...path]]/route.ts`, `proxy.ts`, `lib/mcp/server.ts`, `lib/mcp/scrub.ts`, `lib/mcp/tools.ts`, `lib/reorder.ts` and `lib/product-cost.ts` (optional client argument), `app/(main)/connector/` (key issuing), `prisma/schema.prisma`, `prisma/migrations/20261213200000_agent_access/`, `scripts/gen-dictionary.ts`, `tests/agent-access.test.ts`, `AGENT_ACCESS.md`.
- **Needs:** the migration run before deploy. Shopify only for live stock in `inventory_position` (falls back to the app's copy).

### Purchase order delivery block labelled "Address for delivery"
- **Problem:** the purchase order's middle address block was labelled just "ADDRESS". Vendors could not tell whose address it was or what it was for (an earlier label, "Deliver to", had been dropped because it looked wrong beside the vendor's own address).
- **Change:** the label reads "ADDRESS FOR DELIVERY" (Spanish "DIRECCIÓN DE ENTREGA", Italian "INDIRIZZO DI CONSEGNA") on the web PO and the PDF, which share the same strings.
- **Files:** `lib/po-strings.ts`, `app/po/[poNumber]/page.tsx` (comment).
- **Needs:** nothing.

### Dependency security updates (13 Dec 2026)
- **Problem:** `npm audit` listed 31 known issues, 2 critical: a remote code execution in Next.js's `next/og` image response, and a command injection in `cross-spawn`. Others included memory exhaustion in the MCP SDK and zod, and denial-of-service bugs in body-parser, sharp, hono and several build tools.
- **Change:** Next.js and eslint-config-next 16.3.4 → 16.5.1, `@modelcontextprotocol/sdk` 1.31.0 → 1.32.2, Prisma (CLI, client, adapters) → 7.10.1, zod → 4.6.7, transitive fixes through `npm audit fix`, and `overrides` for `effect` (Prisma CLI, ^3.22.6) and `uuid` (exceljs, ^11.1.1). Left: exceljs's `unzipper` (Zip Slip; exceljs reads in memory and never extracts to disk; the fixed 0.12.5 breaks the Next bundle by requiring `@aws-sdk/client-s3`), and moderate `glob`/`archiver` issues inside exceljs's writer, which only a breaking exceljs change would fix.
- **Files:** `package.json`, `package-lock.json`.
- **Needs:** nothing.

### Outside agents write through typed operations with gates (and the research API joins the same layer)
- **Problem:** the read layer gave outside agents no way to make a change, so an assistant that bought supplies or learned a fact had to ask a person to retype it. The research assistant had its own separate API and shared env-var key, a second door with its own rules.
- **Change:** `POST /api/v1/writes` and the MCP tool `make_change` take a named operation (`lib/core/write.ts`), most of which run the assistant's own tools so every existing check applies. Each write needs an idempotency key (replays return the first answer, a reused key with new content is refused) and a reason; a change to an existing record needs the `version` the client read and is refused with the current record if it moved; `dry_run` checks without changing. Each operation is gated APPLY or PROPOSE: proposals wait on an "Agent changes" page where a personal sign-in approves (re-checking the version, running the tool as that person), rejects, or undoes an applied change (never by editing history). Every request is a `WriteRequest` row, the audit log and approval queue in one, naming the record it made or changed. Notes an agent writes are labelled to the assistant as an outside assistant's. New `OrderRecord` table for purchases an agent makes for the business. Research tasks moved onto the same layer: `GET /api/v1/research` (list, read with files, what we pay now, questions and stored report, picks the task up) and the operations `ask_research_question` and `post_research_report` (summary, markdown, sources, comparisons by component, PDF and up to 5 attachments, replaceable, with an optimistic-concurrency version); the old per-agent API, key and MCP tool list are removed. `MuseTask`/`MuseQuestion` renamed `ResearchTask`/`ResearchQuestion`. New `write` scope.
- **Files:** `lib/core/write.ts`, `lib/core/research.ts`, `lib/core/http.ts`, `lib/core/openapi.ts`, `lib/core/mcp-tools.ts`, `lib/core/entities.ts`, `lib/mcp/server.ts`, `lib/mcp/tools.ts`, `lib/mcp/oauth.ts`, `lib/muse.ts` (attachments, key code removed), `lib/mouse/notes.ts`, `lib/mouse/records.ts`, `lib/files.ts`, `app/(main)/agent-changes/`, `app/(main)/muse/page.tsx`, `app/(main)/connector/`, `app/(main)/files/page.tsx`, `app/ui/nav-bar.tsx`, `app/api/v1/[[...path]]/route.ts` (300 s), `proxy.ts`, removed `app/api/muse/`, `prisma/schema.prisma`, `prisma/migrations/20261214200000_agent_writes/`, `tests/agent-writes.test.ts`, `AGENT_ACCESS.md`, `docs/MUSE-API.md`.
- **Needs:** the migration run before deploy. Email only for the existing "report is in" notice. Shopify only through the stock operation's existing write-through.

### Outside agents can search and read conversations with the assistant
- **Problem:** an outside agent could read every record but not what people told the assistant in chat, so it could not check whether something was said or done ("did someone log this pull, and what happened?"). The chat tables were reachable only through the generic table reader, with no search, no sender, and no record of who read them. Messages never stored who typed them.
- **Change:** three read-only tools over `lib/core/chats.ts`, on MCP (`search_chat_history`, `get_chat_thread`, `list_recent_chat_threads`) and REST (`/api/v1/chat-history/search`, `/threads`, `/threads/{id}`). Ranked word search over people's and the assistant's messages with Los Angeles date ranges, person filter, role, practice chats excluded by default, and offset cursors tied to the search. Each message carries thread and message ids, time, role, and a sender only where the record is tagged (`ChatMessage.personId`, now written from the sender's sign-in by the chat route, WhatsApp, Say and tell_mouse); otherwise "unknown", with the conversation's owner reported separately and labelled as not the sender. A conversation shows attachment metadata (never bytes) and what the assistant did on each turn (tool and status; inputs only with the `pii` scope). The scrubber also removes passwords, PINs and government id numbers, and each message says what was withheld. Gated by the existing `chats` scope, which a person can now switch per client on the connector page (each scope is a toggle; needs a personal sign-in). Chat reads, including generic reads of the chat tables, log their query (scrubbed), dates, person, thread and result count in a new `McpCall.detail`; nothing else logs arguments.
- **Files:** `lib/core/chats.ts`, `lib/core/mcp-tools.ts`, `lib/core/http.ts`, `lib/core/openapi.ts`, `lib/core/auth.ts`, `lib/mcp/server.ts`, `lib/mcp/tools.ts`, `lib/mcp/scrub.ts`, `lib/mcp/tell.ts`, `app/api/chat/route.ts`, `app/api/say/route.ts`, `lib/whatsapp.ts`, `app/(main)/connector/`, `prisma/schema.prisma`, `prisma/migrations/20261214230000_chat_history_reads/`, `lib/core/dictionary.generated.json`, `tests/chat-history.test.ts`, `AGENT_ACCESS.md` section 11.
- **Needs:** the migration run before deploy. No Shopify, no email.

### A per-client `apply` scope lets a trusted agent's stock, PO and component writes skip the approval queue
- **Problem:** an outside agent that had already been given a fact or an approval by the owner in chat still had to wait for a second approval on the Agent changes page for PO updates, stock movements and component changes. Approving the same thing twice was double work, and proposals sat stuck.
- **Change:** a new `apply` scope. A client holding `write` and `apply` has the PROPOSE operations marked `appliesWithScope` (`update_purchase_order`, `log_inventory_event`, `update_component`) applied at once; any other PROPOSE operation is unaffected. Every other control stays: scoped revocable key, idempotency key, reason, `expected_version` (a stale one is refused before anything is stored), the assistant's own tool with its refusals (duplicate-receipt and more-than-the-PO-owes guards), Shopify write-through for finished goods, per-place stock for components at a vendor, the `WriteRequest` audit row and undo. `list_operations` and `GET /api/v1/operations` show each gate as it is for the caller; `check_change` and `GET /api/v1/writes/{id}` now return the audit details (client, reason, source_ref, input, version read). The scope is a toggle on the connector page.
- **Files:** `lib/core/write.ts`, `lib/core/entities.ts`, `lib/core/mcp-tools.ts`, `lib/core/http.ts`, `app/(main)/connector/page.tsx`, `app/(main)/agent-changes/page.tsx`, `prisma/migrations/20261215000000_apply_scope/` (grants it to one client; no schema change), `tests/agent-writes.test.ts`, `AGENT_ACCESS.md`.
- **Needs:** Shopify only through the stock operation's existing write-through. No email.

### Customer invoices for work, not goods
- **Problem:** the assistant's customer invoice took only catalogue variants, so a one-off charge for work (a custom dye, an alteration) could not be invoiced at all, and putting a real product on at the agreed price would have taken stock that never moved.
- **Change:** the invoice tool takes `serviceItems`, each with the words and price the person gave (`serviceLines` refuses one with no price or no description, so nothing is guessed). They go to Shopify as custom lines that take no stock and need no shipping; an invoice of services only is handed over, with a link to pay. They work alongside goods, discounts and the no-tax option.
- **Files:** `lib/service-lines.ts`, `lib/live-sale.ts` (`SaleLine.service`, `requiresShipping`), `lib/mouse/tools.ts` (`invoice_live_sale`), `tests/service-lines.test.ts`.
- **Needs:** Shopify.

### A PO email says truthfully what it did to the order
- **Problem:** sending a copy of a purchase order that had already gone out always replied "marked sent, ordered today", though the order kept its status and its real date. The assistant repeated that, told the person the order date had been overwritten, and logged a bug that did not exist.
- **Change:** `poSentState` words the reply from the order as it was: a draft is marked sent (dated today, or keeping a date it already had); an order already sent says the copy changed nothing on it, its date included.
- **Files:** `lib/po-sent-state.ts`, `lib/mouse/tools.ts` (`send_purchase_order`), `tests/po-sent-state.test.ts`.
- **Needs:** email.

### Outside agents can do everything the assistant can, through the same layer
- **Problem:** an outside agent had twelve write operations against the assistant's hundred-odd tools. When it needed one that was missing (drafting a purchase order, say) it had to stop and leave a to-do for a person or ask the assistant, which defeats the point of giving it access.
- **Change:** every one of the assistant's tools is now a look-up (`mouse_lookup`, `POST /api/v1/lookups`, run with the scopes each needs) or a write operation of the same name (`make_change`, `POST /api/v1/writes`), held to the tool's own checks. `lib/core/mouse-ops.ts` classifies each tool (look-up, operation, outward, how it is undone), and a test fails if a new tool is added without a line there. A client with `write` + `apply` has every operation applied at once. Outward operations (anything that emails, reaches a customer's order, refunds or deletes for good, and marking a PO sent) need a new `send` scope and an `approval` field (`{ by, words, at }`) naming one active team member and their words; the tool then runs as that person, and the approval is kept in the audit row. Files can be kept and colour photos set from bytes in the input, since an agent has no chat attachment. `get_document` / `GET /api/v1/purchase-orders/{n}[/document]` returns a PO as the vendor reads it (lines in print order, terms, notes, deposit and balance, in each language, any second-language wording missing, and the PDF); `GET /api/v1/files/{id}` returns a kept file. Undo of an agent-drafted PO cancels it while still a draft. `scripts/capability-matrix.ts` writes `docs/CAPABILITY-MATRIX.md` from the code.
- **Bug fixed on the way:** the purchase order tool accepted second-language payment terms and notes and never saved them, so a bilingual order printed those in English only.
- **Files:** `lib/core/mouse-ops.ts`, `lib/core/write.ts`, `lib/core/lookups.ts`, `lib/core/documents.ts`, `lib/core/mcp-tools.ts`, `lib/core/http.ts`, `lib/core/openapi.ts`, `lib/core/entities.ts`, `lib/mcp/server.ts`, `lib/variant-photos.ts`, `lib/mouse/tools.ts` (`create_purchase_order`), `app/(main)/connector/page.tsx`, `prisma/migrations/20261215060000_send_scope/` (grants `send` to one client; no schema change), `scripts/capability-matrix.ts`, `tests/agent-ops.test.ts`, `AGENT_ACCESS.md`.
- **Needs:** whatever each operation's tool already needs (Shopify, email). Nothing new.

### An outside agent can record the approval in its reason, and withdraw its own proposals
- **Problem:** an agent allowed to send still saw its approved emails held for a second approval when it recorded the person's yes in the reason instead of the separate approval field, and a proposal it made by mistake could only be cleared by a person.
- **Change:** for an outward write applied at once, a reason naming exactly one active team member counts as their approval (the tool runs as them, the words are kept on the audit row); a reason naming nobody or two people is refused with nothing stored. New `withdraw_change` (MCP) and `POST /api/v1/writes/{id}/withdraw` let a client take back its own still-waiting proposal; it never runs and stays in the audit list as `WITHDRAWN`.
- **Files:** `lib/core/write.ts`, `lib/core/mcp-tools.ts`, `lib/core/http.ts`, `lib/core/openapi.ts`, `app/(main)/agent-changes/page.tsx`, `tests/agent-ops.test.ts`, `AGENT_ACCESS.md`.
- **Needs:** email only through the existing send tool. No Shopify.

### "Notify me when it's back" on sold-out sizes, without an outside app
- **Problem:** a shopper who finds their size sold out leaves, and nobody knows they wanted it. Back-in-stock apps solve it but put customer emails and sending in a third party's hands.
- **Change:** a small theme snippet shows an email box when the chosen size is sold out and posts it to a public, CORS-limited `POST /api/restock`. That route only stores the email against a real, active Shopify variant (read from Shopify), with a honeypot field, a per-email cap and a store-wide hourly cap; it sends nothing, so the form cannot be used to mail anyone. A card on Support lists who is waiting per size with Shopify's live count; once a size is back, a person taps "Email them" and each waiting shopper gets one fixed-text email (rows are claimed before sending, so a double tap sends once; a failed send goes back on the list). The morning digest lists sizes that are back with people waiting.
- **Files:** `lib/restock.ts`, `app/api/restock/route.ts`, `proxy.ts` (public path), `app/ui/restock-card.tsx`, `app/ui/restock-list.tsx`, `app/(main)/support/restock-actions.ts`, `app/(main)/support/page.tsx`, `lib/mouse/daily-cheese.ts`, `lib/core/entities.ts`, `prisma/schema.prisma` + `prisma/migrations/20261216180000_restock_requests/`, `docs/theme/restock-notify.liquid` (the theme snippet; set its `ENDPOINT` and the allowed origins in `RESTOCK_ORIGINS`), `tests/restock.test.ts`.
- **Needs:** Shopify (variant check and live stock) and email.

### Refund only the shipping on a paid order
- **Problem:** a team member asked the assistant to refund the shipping on a paid web order, and no tool could: the discount refund leaves shipping out on purpose and the support refunds are for returns, so it went to a to-do for someone to do in Shopify admin.
- **Change:** new `refund_shipping` tool. Shopify's own suggested refund (`refundShipping: true`, no items) sets the amount, shipping tax included; the assistant never computes it. A check run shows the amount and changes nothing; `confirmed: true` must carry the amount the check showed, and the refund is refused if Shopify's figure has moved. Idempotency key per order, so a second yes cannot pay twice. No restock and no customer email. Refused for cancelled, unpaid, free-shipping, already-refunded and split-payment orders. Not allowed from email (`NOT_FROM_EMAIL`); outward for agents.
- **Files:** `lib/refund-shipping.ts`, `lib/mouse/tools.ts`, `lib/mouse/prompt.ts`, `lib/mouse/team-mail.ts`, `lib/mouse/tool-kinds.ts`, `lib/core/mouse-ops.ts`, `docs/CAPABILITY-MATRIX.md`, `tests/refund-shipping.test.ts`.
- **Needs:** Shopify (refund write). No email.

### Linking a store listing names the counts it replaced
- **Problem:** linking an existing product to its Shopify listing takes Shopify's stock counts, as it should (the store is the master). But when a person had counted that product in the app minutes before, their count was replaced without a word, and nobody knew to check which was right.
- **Change:** when a variant that already had a count in the app is linked and Shopify's number differs, the import still takes Shopify's, and returns `countsReplaced` with each one: the app's number, Shopify's, and who logged the app's last entry and when. `replacedCountsSay` turns that into words that tell the assistant to name each one and ask which is right, and to log the person's count again (which writes it to the store) only on their say.
- **Files:** `lib/count-replaced.ts`, `lib/shopify-import.ts` (`importShopifyProduct`), `lib/mouse/tools.ts` (`import_from_shopify`), `tests/count-replaced.test.ts`.
- **Needs:** Shopify.

### Email a customer a receipt for a paid web order
- **Problem:** a team member asked the assistant to send a customer an invoice of their purchase for tax purposes, and nothing could: the invoice tools are for orders the assistant drafts, and the invoice copy goes to the team only.
- **Change:** new `email_order_receipt` tool. It reads the order from Shopify and draws a PDF receipt (lines, discount, subtotal, shipping, tax, total paid, any refund since), every figure Shopify's own under its label, none added up by the assistant. It is sent only to the email on the Shopify order, never to an address given in chat, with fixed covering text from the support address. A check run shows the address and total and sends nothing; `confirmed: true` must carry both, and the send is refused if either has changed. Refused for cancelled, unpaid, fully refunded and email-less orders. Only when a team member asks; not allowed from email (`NOT_FROM_EMAIL`); outward for agents.
- **Files:** `lib/order-receipt.tsx`, `lib/mouse/tools.ts`, `lib/mouse/prompt.ts`, `lib/mouse/team-mail.ts`, `lib/mouse/tool-kinds.ts`, `lib/core/mouse-ops.ts`, `docs/CAPABILITY-MATRIX.md`, `tests/order-receipt.test.ts`.
- **Needs:** Shopify (order read) and email.

### A free ($0) line can sit with an order-wide percentage discount
- **Problem:** an invoice with one item given free and others at the standing percentage discount was refused, because any named price was treated as clashing with the discount. The assistant split it into an invoice and a separate gift, and blamed the store platform for a check that was its own.
- **Change:** `namedPriceClashesWithFF` treats a $0 line as a gift, not a price, since the percentage of nothing is nothing; any other named price still stops and asks. The refusal now says the check is the app's own.
- **Files:** `lib/friends-family.ts`, `lib/mouse/tools.ts` (`invoice_live_sale`), `tests/friends-family-clash.test.ts`.
- **Needs:** Shopify.

### Hand a client key to someone by a one-time link, and name the assistant on what it writes
- **Problem:** a key could only be read off the Connector page by the person issuing it, so giving a colleague's own assistant a key meant sending the key in a chat or email. And an assistant's note read "an outside assistant", while a stock entry it made with someone's approval was filed under that person's name.
- **Change:** a key can be made and tested first, then handed over by a link that works once within 7 days. Until then it is kept encrypted under the link's own code, which is not stored and sits after the # so it reaches no log; claiming wipes the copy and emails the issuer; an unclaimed key dies with its link. The claim page walks a non-technical person through it. A client can belong to one person (`ApiClient.personId`): its records are never authored as a person, and every note, to-do, question, stock entry and email log an assistant writes ends "[from <its name>]". The bearer check also accepts the key alone or "Bearer" twice.
- **Files:** `lib/core/claim.ts`, `app/claim/`, `scripts/claim-link.ts`, `proxy.ts`, `lib/core/auth.ts`, `lib/core/write.ts`, `lib/mouse/actor.ts`, `lib/mouse/tools.ts`, `lib/unit-convert.ts`, `lib/mcp/server.ts`, `prisma/migrations/20261226200000_key_claims`, `tests/claim.test.ts`, `tests/agent-writes.test.ts`. Leave out the client row the migration inserts.
- **Needs:** email (the "claimed" notice). No Shopify.

### A tool call the model writes as text no longer kills the turn
- **Problem:** the model sometimes writes a tool call out as text while the API still reports the stop reason as "tool use". The loop found no tool blocks, sent back an empty list of results, and the API refused that with a 400. The person saw the raw call markup and "The model connection failed", and the step never happened.
- **Change:** a response that says "tool use" but holds no tool call is dropped and asked for again once, told why. If it happens again, the words stand and the person is told the step did not run. Tool-call markup is stripped from everything a person reads.
- **Files:** `lib/mouse/runner.ts` (`stripToolMarkup`, `TOOL_AS_TEXT`, `TOOL_DID_NOT_RUN`), `tests/runner.test.ts`.
- **Needs:** neither Shopify nor email.

---

## Setup notes for a new install

- **Email limits:** Resend's free plan allows 100 emails a day, and mail received counts toward that too. A bulk send to customers needs a paid plan.
- **Sending from the main domain:** set the bounce subdomain to something other than the one that receives the assistant's mail (here `bounces`, because `send` handles inbound). Then the main domain's MX and SPF records, which belong to the company's own mail, stay untouched.
