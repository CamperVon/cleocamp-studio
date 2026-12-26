/**
 * What changed in the app that the team will see, in their words (Brandon,
 * 8 Oct 2026: "alert the team of this (and all new updates continually) in
 * the daily cheese"). Whoever ships something the team will notice adds a
 * line here in the same commit (CLAUDE.md). The Daily Cheese carries every
 * line no earlier edition has, so each is announced once, on the first
 * morning after it is live, however long a review took. Fixed text, never
 * written by a model. Pure: no imports.
 *
 * `title` is the few words the email shows (Brandon, 10 Dec 2026: eleven full
 * paragraphs at the bottom of the Cheese were "a mess"). `text` is the full
 * write-up, shown on the What's new page (/whats-new) the email links to.
 * Keep titles short (about six words) and different from each other.
 */
export type Update = { on: string; title: string; text: string; path?: string }

export const WHATS_NEW: Update[] = [
  {
    on: '2026-10-09', path: '/stylists',
    title: 'Stylist inventory moved up on Stylists',
    text: 'Stylists page: the stylist inventory now sits second, under Requests, as "ready to pull", with every piece named on the closed line and a photo of each.',
  },
  {
    on: '2026-10-09',
    title: 'New Shopify items come in overnight',
    text: 'Anything new on Shopify now comes into the app by itself overnight: a new size or colour joins its product, and a new colour listing joins its style (as the Black and White Boy Belts do). If it looks like something already here, Mouse asks once instead of guessing. The Daily Cheese lists what came in.',
  },
  {
    on: '2026-10-09', path: '/components',
    title: 'Tell-Mouse box on Components',
    text: 'Components page: a box at the top to tell Mouse something, the same as on Products.',
  },
  {
    on: '2026-10-12',
    title: 'Change a colour code after SKUs exist',
    text: 'Mouse can now change a colour\'s code after SKUs are made (like RST to CST on the Cosmo Tee) and rebuild the SKUs, and it tells you which ones the Shopify listing still needs changed to match.',
  },
  {
    on: '2026-10-12',
    title: 'Add an email to a Shopify order',
    text: 'Mouse can now add an email to a Shopify order made without one, like a gift, so the person gets their shipping emails. Ask in chat, or email Mouse yourself.',
  },
  {
    on: '2026-10-12', path: '/support',
    title: 'Support finds orders by name',
    text: 'Support now finds a customer\'s order by their name, or by another email they mention, when they write from a different address. Tracy Dong\'s #2725 is the one it missed.',
  },
  {
    on: '2026-10-12',
    title: 'Wholesale-only colours with their own SKU',
    text: 'Mouse can now set up a wholesale-only colour on a product that is also on Shopify, like the Cannellini and Espresso Petite Bean Bags, with its own SKU.',
  },
  {
    on: '2026-10-12', path: '/',
    title: 'Your Mouse chat follows you across devices',
    text: 'Your chat with Mouse now follows you: start it on your phone and it is there on your computer, and the other way round. It starts with your next message.',
  },
  {
    on: '2026-10-12', path: '/purchase-orders',
    title: 'Photos for colours not on Shopify',
    text: 'Purchase orders now show a photo for colours that are not on Shopify, like the Cannellini and Espresso Bean Bags. Send Mouse a photo in chat and say which colour it is.',
  },
  {
    on: '2026-10-12', path: '/components',
    title: 'Metre and yard prices on fabric',
    text: 'Components page: fabric bought by the metre but measured in yards now shows both prices, metre first, like the 5to7 Skirt shell: $12.24/metre, $11.19/yard.',
  },
  {
    on: '2026-10-13', path: '/components',
    title: 'Thermal labels count down by themselves',
    text: 'Thermal shipping labels now come off studio stock by themselves, two per package shipped (Jane uses two a package), in the same nightly count as mailers and postcards. Jane\'s count of 80 is where it starts.',
  },
  {
    on: '2026-10-13', path: '/components',
    title: "Orders in packs count what's inside",
    text: 'Orders written in packs, like "2 packs of 2,000" on PO 2407, now count as what is inside: 4,000 thermal labels show as on the way, and logging the delivery ticks the order off.',
  },
  {
    on: '2026-10-13', path: '/components',
    title: 'Shipping supplies forecast at true pace',
    text: 'Shipping supplies now run down at their true pace in the forecast. Recently counted supplies were reading far too slow: mailers now show about 9 weeks left instead of 14, so reorders get flagged sooner. Labels join them after their first night.',
  },
  {
    on: '2026-10-13',
    title: 'Clearer word when Mouse runs out of steps',
    text: 'When Mouse runs out of steps on a long request, it now tells you what it did and what is left, instead of "I reached this turn\'s reasoning limit… please continue from here", which made finished work look like a failure.',
  },
  {
    on: '2026-10-13',
    title: 'Reworded PO lines print on the PO',
    text: 'Purchase orders: when you ask Mouse to reword a product line (say "Boy Belt / Small (90)"), that wording now prints on the PO. Before, it said it had changed it but the PO kept the plain name.',
  },
  {
    on: '2026-10-13', path: '/wholesale',
    title: 'App-only colours on wholesale invoices',
    text: 'Wholesale invoices can now include colours that are only in the app, like the Red, Cannellini and Espresso Petite Bean Bags. They go on the Shopify invoice as their own line, and the rest of the order still comes off stock as usual.',
  },
  {
    on: '2026-10-13',
    title: "Ask what's still waiting to ship",
    text: 'Ask Mouse what is still waiting to ship, like "which Story Dress orders haven\'t shipped?" or "how many Black size 1s are we waiting to send?". It answers from Shopify with the order numbers and how long the oldest has been waiting.',
  },
  {
    on: '2026-10-14', path: '/support',
    title: 'Fewer Pressing support emails',
    text: 'Support: fewer Pressing emails. A customer\'s second email now sends one only when it still asks for something (a question, or "I haven\'t heard back"), not when it just confirms or updates you, like "I sent all three back." Changes to an order that hasn\'t shipped still email right away. If the second email only says the problem sorted itself out ("the tracking just updated!"), the case closes itself with a note, and you can reopen it.',
  },
  {
    on: '2026-10-14',
    title: "Mouse stays quiet when only cc'd",
    text: 'Email: when you only cc Mouse on an email to someone else, like a reply to a vendor, Mouse stays quiet. It writes back only if your own words ask it something by name ("Mouse, how many yards do we have?"). What it learns from the thread still lands in the app for a tap, as before.',
  },
  {
    on: '2026-10-15',
    title: 'Mouse can email the team for you',
    text: 'Email: when you email Mouse and ask it to tell someone on the team something ("let Cleo know the charge is $69.59"), it now emails them itself. It can only write to the team this way. Email to a vendor or customer still goes through the app chat, where you see the draft first.',
  },
  {
    on: '2026-10-15', path: '/files',
    title: 'Delete a kept file from chat',
    text: 'Files: Mouse can now delete a kept file when you ask in the chat ("delete the old W-9"). If more than one file could be the one you mean, it asks which before deleting anything.',
  },
  {
    on: '2026-10-15', path: '/files',
    title: 'Attach kept files to emails',
    text: 'Mouse can now attach anything kept in Files to an email ("send Kaylinn our W-9"). The draft names the attachment, and nothing goes until you say send.',
  },
  {
    on: '2026-10-16', path: '/connector',
    title: 'Claude can read Studio Mouse',
    text: 'Claude (claude.ai) can now read Studio Mouse directly: products, live Shopify stock, prices, POs, vendors, open questions, notes and the daily brief. It can\'t change anything. To connect it, add a custom connector in Claude with https://admin.cleocamp.com/api/mcp and tap Allow. The new Claude Connector page (under More) shows what is connected, every look-up, a Disconnect button, and a switch that lets Muse read products, stock, prices, POs and vendors too.',
  },
  {
    on: '2026-10-16', path: '/connector',
    title: '"Tell Mouse" from a Claude chat',
    text: 'In a Claude chat you can now say "tell Mouse …" and Claude passes it straight to Mouse, which acts on it as if you had typed it; or "tell Claude Code …" for an idea about how the app should work. Everything Claude told Mouse, with Mouse\'s reply, is on the Claude Connector page.',
  },
  {
    on: '2026-10-16',
    title: 'Draft invoices by email',
    text: 'You can now ask Mouse by email to draft a wholesale or live-sale invoice. It drafts it in Shopify and replies with the link; sending it to the customer is still done in the app chat.',
  },
  {
    on: '2026-10-16', path: '/style-numbers',
    title: 'New style number format',
    text: 'Style numbers are now three letters and three digits: the Cleo Tee is TCO101, so a SKU reads TCO101-BLK-01. Old numbers like TP101 still find the product. Products page, "How style numbers work" explains it all, with the full list of styles.',
  },
  {
    on: '2026-10-16', path: '/purchase-orders',
    title: 'Patterns named on POs',
    text: 'Purchase orders now say which pattern each piece is cut from, like "Pattern: TCO101-P2" under the Cleo Tee line. A style with one pattern fills it in by itself; a Cleo Tee order waits until you tell Mouse P1 (pre-washed fabric) or P2 (PFD). Patterns never touch SKUs or Shopify.',
  },
  {
    on: '2026-10-16',
    title: 'Fewer doubled-up to-dos',
    text: 'Fewer doubled-up todos. The Daily Cheese now says each thing once (the Antonio\'s pickup was coming as a todo, a calendar entry and PO 2360 all at once), Mouse will not add a todo or question that is already open, and any copies already there show up on Home each morning for a one-tap close.',
  },
  {
    on: '2026-10-16',
    title: 'Deposit invoices',
    text: 'Mouse can now draft a wholesale invoice as a deposit: say "half now, the rest on delivery" and the invoice keeps the full order, adds a line like "50% deposit. Balance of $3,530 due on delivery." and asks for what is due now. Shopify works out every figure, and a revision keeps the deposit, or a discount you added in Shopify, instead of wiping it.',
  },
  {
    on: '2026-10-16', path: '/components',
    title: 'Leather in square feet',
    text: 'Mouse can now switch a leather from skins to square feet once stock is counted. Tell it how many sq ft a skin was (from the invoice) and it restates the stock, the recipes and the price together.',
  },
  {
    on: '2026-10-16',
    title: 'Mouse can email Lorena',
    text: 'Mouse can now email Lorena (and any vendor) at the address on their record. It was refusing her address as "not on file".',
  },
  {
    on: '2026-10-16', path: '/components',
    title: 'Components that go into no product',
    text: 'You can tell Mouse a component goes into no product on purpose, like the gold safety pins and the brass rivets. They stay counted and stop showing up as "on no product" each morning.',
  },
  {
    on: '2026-10-25',
    title: 'Lead times update by themselves',
    text: 'Mouse no longer asks whether to update a lead time after a delivery. It sets the new one itself and notes what changed on the record; tell Mouse if a delivery was unusual and it puts it back.',
  },
  {
    on: '2026-10-25', path: '/manual',
    title: 'Ship a wholesale order in parts',
    text: 'Shipping a wholesale order in parts: tell Mouse what went in each box ("Cosimo\'s box went out with the Shell and Splish tees") and it marks just those as shipped in Shopify, without emailing the customer. The Daily Cheese now flags any paid wholesale order still not marked shipped after a week. See Invoices in the Mouse Manual.',
  },
  {
    on: '2026-10-25', path: '/wholesale',
    title: 'Wholesale stock comes off on fulfilment',
    text: 'Wholesale invoices and stock: when an invoice that ships is sent, Shopify holds the items, and they come off stock when the order is marked fulfilled as the box goes. An unpaid invoice that gets cancelled puts them back. Nothing to log by hand; Mouse now explains it this way.',
  },
  {
    on: '2026-10-24', path: '/products',
    title: 'Wait lists for a colour and size',
    text: 'Mouse can keep a wait list. Tell it who is waiting for a colour and size (for example the Shell size 1 tees for Aidan and Al), and when that stock is logged in, Mouse tells you by name and order number who can now be sent theirs.',
  },
  {
    on: '2026-10-23',
    title: 'Emailed PDFs and photos read every time',
    text: 'When you email Mouse a PDF or photo (an invoice, a packing slip), Mouse now reads it every time, even if the first attempt hits a snag. If acting on your email fails, it goes in the troubleshooting log instead of disappearing.',
  },
  {
    on: '2026-10-21', path: '/support',
    title: 'Refund timing in support replies',
    text: 'When a customer returns something for a refund, the support reply now says the refund is processed within 10 days of the return reaching us, as the refund policy says.',
  },
  {
    on: '2026-10-21', path: '/support',
    title: 'Final sale known in support replies',
    text: 'Support replies now know what is final sale (Cleo Special items, sample sale pieces, custom made-to-order) and say so kindly instead of agreeing to a return. They also mention the 7-day return window whenever a customer asks about returning.',
  },
  {
    on: '2026-10-21',
    title: "Mouse's WhatsApp profile photo",
    text: 'Mouse has a face on WhatsApp: the pink mouse is now the profile photo on the studio WhatsApp number.',
  },
  {
    on: '2026-10-21',
    title: 'Mouse answers on WhatsApp',
    text: 'Mouse now answers on WhatsApp. Messages to the studio WhatsApp number were reaching the app empty, so Mouse never replied. Text it from your own phone and the answer comes back there, and shows in your app chat too.',
  },
  {
    on: '2026-10-17',
    title: 'LOG codes are gone',
    text: 'The LOG codes are gone. Tell Mouse a delivery came in ("log the whites", or send the packing slip) and it logs it, the way it did before. If something does not add up it asks you in plain words.',
  },
  {
    on: '2026-10-16', path: '/products',
    title: 'Links in Files',
    text: 'Files can now hold a link as well as a file. The Google Drive folders for the Cleo Tee, Cosmo Stripe Tee and Story Dress (tech packs and pattern files) show under each product; tap to open. Ask Mouse "where are the Story Dress files?" and it gives you the link, or paste a link on the Files page.',
  },
  {
    on: '2026-10-16',
    title: 'Email customers and stores',
    text: 'Mouse can now email a customer or a wholesale store at the address on their record, like asking order #2835 for a phone number for DHL. It still shows you the email in the chat and sends only when you say so.',
  },
  {
    on: '2026-10-27', path: '/muse',
    title: 'Muse buys shipping tape',
    text: 'When shipping tape gets down to about two weeks\' worth, Mouse now hands it to Muse to buy by itself. Muse asks one of you to approve the item, price and quantity first, and that question shows up in your to-dos. If the tape count looks wrong (below zero), Mouse asks for a count instead.',
  },
  {
    on: '2026-10-28', path: '/products',
    title: 'Add a size or colour on Shopify',
    text: 'Mouse can now add a new size or colour to a product that is already on Shopify, like sizes 5 and 6 of the Cosmo Tee. It makes them in Shopify at 0 stock, at the same price as the next size down, and ties them to the purchase order. No more adding sizes in Shopify by hand. If a bigger size should cost more, change its price in Shopify.',
  },
  {
    on: '2026-10-29', path: '/stylists',
    title: 'Undo a stylist return logged by mistake',
    text: 'Stylists page: if a return was logged by mistake (they kept the piece after all), tell Mouse and it puts the piece back as still out on the pull and takes it back off stock. Natasha Colvin\'s Black Cleo Tee size 1 is out again on the Adriana Lima pull.',
  },
  {
    on: '2026-10-29',
    title: 'Drag files onto the chat',
    text: 'Mouse\'s chat box: you can now drag a file or photo from your computer anywhere onto the chat to attach it, not just onto the typing box. It says "Drop to attach" while you hold it there.',
  },
  {
    on: '2026-10-29', path: '/components',
    title: "Maker's trim comes off when tees return",
    text: 'When finished tees come back from Antonio\'s (or any maker\'s PO), the labels, hangtags, glassine, buttons and stickers they used now come off what that maker holds, by themselves. Everything delivered so far has already been taken off, so Empire\'s trim counts are now what should be left there.',
  },
  {
    on: '2026-11-03',
    title: 'Fix a Shopify shipping address',
    text: 'Mouse can now fix a Shopify order\'s shipping address when you ask, like "change the street number on #2962 to 629". It changes only what you name, tells you the old and new address, and won\'t touch an order that has already shipped. The customer isn\'t emailed.',
  },
  {
    on: '2026-11-03',
    title: 'Daily Cheese back at 8am',
    text: 'The Daily Cheese is back to arriving around 8am. It came an hour early after the clocks went back, and it now follows Los Angeles time by itself, summer and winter.',
  },
  {
    on: '2026-11-04',
    title: 'Waive tax or take money off an invoice',
    text: 'Invoicing in Mouse chat: you can now say "waive the tax" or "take $14 off" on an invoice, including a Friends and Family one. Mouse shows the new total from Shopify before anything is sent.',
  },
  {
    on: '2026-11-06', path: '/products',
    title: 'Cost to make on Products',
    text: 'Products page: each product now shows what it costs to make, the maker\'s price plus every material and trim, with the breakdown inside. Anything without a price is named, and the total then says "at least".',
  },
  {
    on: '2026-11-06', path: '/products',
    title: '"On order" counts only what is owed',
    text: 'Products page: "on order" now counts only what is still owed. The Cleo Bags all showed PO 2405 as on order, when only 2 Olive bags are left on it.',
  },
  {
    on: '2026-11-06', path: '/wholesale',
    title: 'Invoices to addresses abroad',
    text: 'Invoices can now go to addresses outside the US, like Turn Shop in London. Abroad, Mouse asks what to charge for shipping, because the flat $25 is the US rate.',
  },
  {
    on: '2026-11-06',
    title: 'More menu scrolls on a phone',
    text: 'On a phone, the More menu now scrolls. It had grown taller than the screen, so Claude Connector, Cleo Crew, Components and Customers were hidden off the top. Scroll up in More to reach them.',
  },
  {
    on: '2026-11-06', path: '/customers',
    title: 'Notable customers in this email',
    text: 'A reminder of what this email already does: anyone who ordered since the last Daily Cheese and looks notable (a celebrity or person of note, found by a nightly web check), any repeat buyer and any big buyer is listed here. The full Notable list is on the Customers page, under More.',
  },
  {
    on: '2026-11-06', path: '/purchase-orders',
    title: "Change a PO's delivery address",
    text: 'Mouse can now change where a purchase order is delivered without making a new PO number. Ask her in chat.',
  },
  {
    on: '2026-11-10', path: '/support',
    title: 'Turn an exchange into a refund',
    text: 'Support: a return checked in as an exchange can now become a refund when the customer changes their mind. Tap "They want a refund instead" on the case, then refund less the 10% fee as usual.',
  },
  {
    on: '2026-11-12',
    title: 'Discount codes on invoices',
    text: 'Mouse can now put a Shopify discount code on an invoice ("use CLEOFRIEND"). Shopify checks the code and takes it off itself; if the code does not exist, Mouse names the ones that do, and if it would not apply to that order, nothing is made and Mouse says so.',
  },
  {
    on: '2026-11-12',
    title: 'Withdraw an unpaid invoice',
    text: 'Mouse can now withdraw an invoice that has not been paid yet (a D number, like D71), for example when it should have been a handed-over sale. Say "withdraw D71"; Mouse shows it first and waits for your yes. The customer\'s payment link stops working.',
  },
  {
    on: '2026-11-15',
    title: 'Excel and CSV files in chat',
    text: 'You can now send Mouse an Excel or CSV file in chat (like the stylist line sheet draft), and keep one in Files. Mouse reads it row by row.',
  },
  {
    on: '2026-11-15', path: '/stylists',
    title: 'Stylist line sheet',
    text: 'There is now a stylist line sheet: the same pieces as the wholesale sheet with bigger photos and no prices, minimums or terms. The link is at the top of Stylists and next to the wholesale sheet on Wholesale.',
  },
  {
    on: '2026-11-15', path: '/items',
    title: 'Stylist pulls become urgent to-dos',
    text: 'A stylist pull request, or an email titled "Cleo Camp x …", that reaches Mouse now puts an urgent to-do at the top of To-dos straight away. Tick it off once the stylist has an answer.',
  },
  {
    on: '2026-11-16',
    title: 'Email Cleo Crew and Friends of the Brand',
    text: 'Mouse can now email anyone saved in Cleo Crew or Friends of the Brand. Until now it refused their addresses as not on file, which is why Mia\'s gift confirmation never went.',
  },
  {
    on: '2026-11-17',
    title: 'Email from thecampbrand.com now acts',
    text: 'Mouse now acts on email Brandon sends from his thecampbrand.com address, the same as from cleocamp.com. Until now she could only answer it, because that domain is not set up to prove its mail is real. If she ever can\'t act on an email, her reply now says why.',
  },
  {
    on: '2026-11-18',
    title: 'Forecast checks each size and colour',
    text: 'The nightly forecast now checks each size and colour, not just the product as a whole. When one will sell out before a new run could arrive (like You Dress Black / 2 now), you get an alert naming it, how many are left and roughly when it runs out.',
  },
  {
    on: '2026-11-19', path: '/drive',
    title: 'New Drive page',
    text: 'New Drive page (in the menu): your Google Drive pages one tap away, in sections, plus a search box that opens Google Drive. Add a link there, or tell Mouse "put this on Drive under Newsletter". The five Cleo Camp files edited most recently show at the top, updated every two hours through the day.',
  },
  {
    on: '2026-11-20',
    title: 'Stay signed in',
    text: 'You should not have to open your link or type the password again. Signing in used to run out every 30 days; now it renews each time you use the app, so you stay signed in unless you go six months without opening it.',
  },
  {
    on: '2026-11-20',
    title: 'Free shipping and item notes on invoices',
    text: 'Mouse can now send a shipped invoice with free shipping, and put a note under an item that shows on the invoice, the order and the packing slip (like "* extra holes punched in"). Just say it when you ask for the invoice.',
  },
  {
    on: '2026-11-20', path: '/stylists',
    title: 'Stylist pieces from sales stock',
    text: 'When a piece for a stylist came from sales stock rather than the stylist inventory, tell Mouse "from sales stock" and she logs it that way, leaving the stylist inventory as it is.',
  },
  {
    on: '2026-11-22', path: '/chat',
    title: 'Mark an invoice handed over',
    text: 'If an invoice was sent to ship but the customer already has the piece, tell Mouse "mark D71 handed over" (or the order number) and she switches it at once, so no label gets made. She also now asks "Shall I send it?" instead of sending when you say a draft looks good.',
  },
  {
    on: '2026-11-24', path: '/chat',
    title: 'Send an invoice without its D number',
    text: 'Say "send the Cosimo invoice" without a D number and Mouse now finds the draft in Shopify herself, even one she made from an email, instead of saying there isn\'t one.',
  },
  {
    on: '2026-11-24', path: '/stylists',
    title: 'Book back one piece from a pull',
    text: 'Mouse can now book back a single piece from a stylist pull ("Karolyn\'s Splish tee came back"), leaving the rest of the pull out. Before, she could only take back the whole pull.',
  },
  {
    on: '2026-11-28', path: '/chat',
    title: 'Add a size across several Shopify listings',
    text: 'Mouse can now add a new size to a product that is several listings on Shopify, like the Cleo Tee, where each colour has its own page. Each colour gets the size on its own listing. Say "sold out" and it shows sold out even where the other sizes take pre-orders.',
  },
  {
    on: '2026-11-30',
    title: 'Forward an email with attachments',
    text: 'Mouse can now forward an email she received, PDFs and all. Ask in chat ("forward the Calamo invoice to Jane") and she shows you the draft with every attachment named before it goes.',
  },
  {
    on: '2026-11-30', path: '/chat',
    title: 'Clear a TBD arrival date, remove unused sizes',
    text: 'Mouse can now clear a purchase order\'s arrival date when it is TBD, and remove sizes or colours that were made in the app but never used (like the Tutu\'s old L/XL). When sizes are renamed, any size-specific materials line is renamed with them.',
  },
  {
    on: '2026-12-01',
    title: 'Faster answers to plain questions',
    text: 'Plain questions to Mouse ("how many Bean Bags are left?", "is the Calamo PO paid?") are now answered by a faster, cheaper model, usually in about 10 seconds. Anything that asks her to change, add or send something still goes to the full model, as before.',
  },
  {
    on: '2026-12-02', path: '/purchase-orders',
    title: 'Add a line to a sent PO',
    text: 'Mouse can now add a line to a purchase order that has already gone out, like a new size, and the order keeps its number. Before, she had to cancel it and draft a replacement with a new number.',
  },
  {
    on: '2026-12-03', path: '/products',
    title: 'Earlier low-stock warnings by size',
    text: 'Mouse now warns about a size or colour running low about a month before it is too late to restock, using how fast it sells and how long a new run takes, and those warnings are in this email every morning until it is restocked. Steady slow sellers like the Champagne Bean Bag count now too.',
  },
  {
    on: '2026-12-07', path: '/',
    title: 'Shorter Daily Cheese',
    text: 'This email is shorter: three things to do first, each with its deadline, and everything else folded under Later. To-dos open three weeks or more leave the email, and Mouse asks on Home whether each is still needed. Keep one and it comes back.',
  },
  {
    on: '2026-12-07', path: '/connector',
    title: 'Ask Claude what components are where',
    text: 'In a Claude chat you can now ask what components and materials are left and where they sit ("how much silver leather does Lorena have?"). Claude reads the running count by place and the latest movements, instead of rebuilding it from invoices.',
  },
  {
    on: '2026-12-08', path: '/components',
    title: "Lorena's count comes off by recipe",
    text: "Lorena's leather and fabric now come off her count by the recipe whenever her bags come in, since she doesn't send counts. Her past deliveries since the 2 Oct count are taken off too, so silver Cleo Bag leather now reads about 44 sq ft, not 147.5.",
  },
  {
    on: '2026-12-08', path: '/products',
    title: 'Tutu SKUs, and combined sizes numbered',
    text: 'The Tutu has its SKUs: S/M is 01 and L/XL is 02 (BTU101-WHT-01, BTU101-PNK-02 and so on). Any product with combined sizes like these now gets numbered SKUs the same way, smallest first.',
  },
  {
    on: '2026-12-08', path: '/',
    title: 'Bill payments close their to-dos',
    text: 'When QuickBooks emails that a bill payment is going out, Mouse finds the matching "Pay ..." to-do and offers it on Home under "Mouse thinks these are done", with the payment named. One tap closes it.',
  },  {
    on: '2026-12-09', path: '/purchase-orders',
    title: 'Mark a counted delivery received',
    text: 'If you have already counted a delivery, tell Mouse and she can mark it received on its PO without adding the stock a second time.',
  },
  {
    on: '2026-12-09', path: '/purchase-orders',
    title: 'No ordering fabric or trim we have',
    text: "Mouse can no longer order fabric or trim we already have. Before she drafts a PO, whatever is sitting at the studio or any vendor (leftover rolls at Antonio's, say) comes off the order, and she tells you how much she took off and where. If a count is more than a month old, she asks you to check it's still there before the PO goes out.",
  },
  {
    on: '2026-12-09', path: '/connector',
    title: 'Reply to Mouse on Claude Connector',
    text: "On the Claude Connector page you can now answer Mouse right there: tap \"Reply to Mouse\" under anything she said, and she replies in the same conversation. The page only shows the last two weeks now, so old items are out of the way. Mouse still has them.",
  },
  {
    on: '2026-12-09', path: '/purchase-orders',
    title: 'Dye cost checked on tee runs',
    text: "When Mouse plans or drafts a tee run, she now checks every colour against LA Dye Masters' weight price lines. She shows the dye cost per tee, warns when a colour sits right on a line, suggests filling a tier only for colours that sell steadily or pulling slow ones down, and keeps the run at Antonio's 1,000.",
  },
  {
    on: '2026-12-09',
    title: 'Better note search from Claude',
    text: 'When you ask Claude to look up Mouse\'s notes, it now finds a note by any of the words you use, in any order, and by the vendor or product it is filed under. "Cinturificio minimum" used to find nothing.',
  },  {
    on: '2026-12-09', path: '/',
    title: 'Tidier bottom of the Daily Cheese',
    text: "The Daily Cheese is easier to read at the bottom: late deliveries are one per line with how many days late, draft POs are listed as not sent instead of late, and old to-dos show only the ones about money or stock running low, with one button to keep or close the rest on Home.",
  },
  {
    on: '2026-12-09', path: '/purchase-orders',
    title: 'PO sizes kept together by colour',
    text: 'Purchase orders now keep each colour together, smallest size first, on the PDF, the vendor\'s copy and in the app. Before, a colour\'s sizes could be split up by other colours.',
  },  {
    on: '2026-12-09', path: '/purchase-orders',
    title: 'Photos on purchase orders',
    text: 'A photo can now go on a purchase order: it prints on the PO under Reference and is attached to the PO email, so a vendor gets the picture with the order. Use "+ Add a file" at the bottom of the PO, or send Mouse the photo and say which PO.',
  },
  {
    on: '2026-12-09', path: '/purchase-orders',
    title: 'Emailed POs marked sent',
    text: "A purchase order Mouse emails is now marked sent with that day's date, whoever it goes to, Jane for Antonio's included. Only a copy you say is just for looking over stays a draft.",
  },  {
    on: '2026-12-09', path: '/components',
    title: 'Fewer "same delivery?" questions',
    text: 'Mouse no longer asks "is this the same delivery?" when two deliveries of the same thing name different packing lists or invoices. Same paperwork, or none, still gets the question.',
  },
  {
    on: '2026-12-10',
    title: "Cc'd email read as an FYI",
    text: "When you only cc Mouse on an email, she reads it as an FYI. She won't make to-dos or questions out of what it asks the other people on it, and only answers if you speak to her by name.",
  },
  {
    on: '2026-12-10', path: '/whats-new',
    title: "Short titles here, full notes on What's New",
    text: "This section of the Daily Cheese now lists each change as a few words. Tap one, or \"What each one does\", to read it in full on the new What's New page (under More), which keeps every change, newest first.",
  },
  {
    on: '2026-12-10', path: '/products',
    title: 'Mouse edits Shopify listings herself',
    text: 'Mouse can now change a listing on Shopify herself: prices, size names (like S, M, L to S/M and L/XL), deleting a size at 0 stock, charging tax and the product category, shipping weight, which sales channels it is on, and draft or active. The app\'s own sizes follow. She asks you first before deleting a size or taking anything off sale.',
  },
  {
    on: '2026-12-10', path: '/purchase-orders',
    title: 'Jane can issue POs',
    text: "Jane can issue purchase orders herself: her yes is enough for Mouse to send one, no waiting on Brandon. She is also copied on every PO automatically, like Brandon and Cleo, including for vendors added later.",
  },
  {
    on: '2026-12-10', path: '/items',
    title: 'Mouse reads a to-do in full',
    text: 'Mouse can now open any to-do and read everything written on it, so she can answer "how many are on the Silver Cleo Bag wait list?" from the list itself.',
  },
  {
    on: '2026-12-13',
    title: 'Mouse can schedule an email',
    text: 'Mouse can now send an email later instead of right away. Ask in chat, like "email Jane Monday at 8am about the Greta Lee pull": she shows the draft with the time it will go, and once you say send, it goes out by itself then. Ask her to cancel it any time before.',
  },
  {
    on: '2026-12-13',
    title: 'Mouse reads emailed invoices',
    text: 'Mouse can now open the PDF on an email in her inbox, like a supplier\'s invoice, and read the figures off it herself. When a delivery comes in against a PO she made, she logs the PO amounts straight away and then corrects them from the invoice, instead of asking you to type them in.',
  },
  {
    on: '2026-12-13', path: '/connector',
    title: 'Agent keys on Claude Connector',
    text: 'Claude Connector page: a new card, Agents with their own key, lets you issue a key to an outside assistant like Poke so it can read Mouse\'s records. The key shows once, to paste into that assistant\'s vault. You can revoke a key or switch an assistant off there at any time. Nothing else in the app changes.',
  },
  {
    on: '2026-12-13',
    title: 'POs say "Address for delivery"',
    text: 'Purchase orders: the middle address block on the PO and its PDF now reads "ADDRESS FOR DELIVERY" instead of just "ADDRESS", so a vendor can tell where the goods go. Spanish and Italian POs say the same in their language.',
  },
  {
    on: '2026-12-14', path: '/agent-changes',
    title: 'Agent changes page',
    text: 'Agent changes (in the More menu): outside assistants like Poke can now record purchases, notes and to-dos, and post research reports to the Muse page. Anything that touches a PO, stock or a component\'s cost waits there for your tap to approve or reject, and anything they did can be undone there.',
  },
  {
    on: '2026-12-15', path: '/connector',
    title: 'Agents can read Mouse chats, if allowed',
    text: 'Claude Connector page: Poke can now look up what was said to Mouse and what Mouse did, to check things like a stock pull. Each agent has a row of switches for what it may read; tap "Chat history" to turn that off for one agent without stopping anything else. Each look-up shows in the list at the bottom with what was searched. Mouse works exactly as before.',
  },
  {
    on: '2026-12-15', path: '/agent-changes',
    title: 'Poke\'s PO and stock updates apply now',
    text: 'Agent changes page: when Poke marks a PO paid or received, logs stock, or changes a component, it now goes straight in instead of waiting for a tap, since Brandon already told Poke. Each one is still listed there with Poke\'s reason, and can be undone. The switch is on the Claude Connector page ("PO, stock and component changes apply without approval"). Mouse works exactly as before for everyone.',
  },  {
    on: '2026-12-14', path: '/',
    title: 'Invoices for a service',
    text: 'Mouse can now invoice work that is not a product on the site, like a custom tee dye, at the price you give. It takes no stock and nothing ships.',
  },
  {
    on: '2026-12-15', path: '/purchase-orders',
    title: 'Spanish terms and notes print on POs',
    text: 'Purchase orders: a bilingual order now prints the Spanish payment terms and notes Mouse is given. Before, Mouse accepted them and the document showed them in English only.',
  },
  {
    on: '2026-12-15', path: '/agent-changes',
    title: 'Poke can do anything Mouse can',
    text: 'Poke can now do anything Mouse can do, including drafting purchase orders, without leaving Mouse a to-do. Anything that emails, touches a customer\'s order, refunds or deletes still needs Brandon, Cleo or Jane\'s yes, and Poke records whose yes it was. Everything it does is listed on Agent changes, where you can undo it.',
  },
  {
    on: '2026-12-16', path: '/agent-changes',
    title: 'Poke sends emails you approved',
    text: 'When you approve an email\'s exact text to Poke and say send, it now goes out straight away through Mouse, as you, instead of waiting on the Agent changes page. Poke can also take back something it proposed by mistake; it shows there as "withdrawn by the assistant".',
  },
  {
    on: '2026-12-15', path: '/purchase-orders',
    title: 'Vendor emails sign as Cleo Studio',
    text: 'Purchase orders and every email Mouse sends outside the team now sign "— Cleo Studio", as Brandon asked. Emails to the three of you still sign "— Studio Mouse".',
  },
  {
    on: '2026-12-16', path: '/support',
    title: '"Notify me" on sold-out sizes',
    text: 'Sold-out sizes on the website now show "Notify me when it\'s back" with an email box. Everyone waiting shows on the Support page under "Waiting for a restock". When Shopify has the size again, it says "back in stock" there with an "Email them" button, and the Daily Cheese reminds you. Nobody gets an email until someone taps it.',
  },
  {
    on: '2026-12-17',
    title: 'Mouse can refund just the shipping',
    text: 'Ask Mouse in chat to refund the shipping on a paid order (for example "refund the shipping on 3743"). She shows the amount Shopify works out and waits for your yes; the customer keeps everything and is not emailed.',
  },
  {
    on: '2026-12-18', path: '/',
    title: 'Finances page and QuickBooks removed',
    text: 'The Finances page and the nightly QuickBooks figures are gone, and Mouse no longer tracks revenue or bank balances. For money questions, ask Brandon.',
  },
  {
    on: '2026-12-21',
    title: 'Mouse can email a customer their receipt',
    text: 'Ask Mouse in chat for a receipt on a paid web order (for example "send the receipt for 2303"). She shows the address on the order and the total, and on your yes emails the customer a PDF receipt, signed Cleo Studio. It only ever goes to the email on the order.',
  },
  {
    on: '2026-12-23',
    title: 'Free item and Friends and Family together',
    text: 'One invoice can now have a free item at $0 next to items at Friends and Family 20% off. Mouse no longer splits it into an invoice and a separate gift.',
  },
  {
    on: '2026-12-26', path: '/agent-changes',
    title: 'Cleo\'s Muse can use Mouse',
    text: 'Cleo\'s Muse has its own key to Mouse, separate from Poke\'s, and can be switched off on its own on the Claude Connector page. Notes, to-dos and stock it writes say "from Cleo\'s Muse", and Poke\'s now say "from Poke"; the Agent changes page lists every change with the assistant that made it.',
  },
]

/**
 * The updates no earlier edition carried, oldest first. `earlier` is the text
 * of past editions. Editions before 10 Dec 2026 carried each update's full
 * text; later ones carry its title with a link to its anchor, which is what
 * is looked for. Pure.
 */
export function unannounced(updates: Update[], earlier: string[]): Update[] {
  return updates.filter((u) => !earlier.some((body) => body.includes(u.text) || body.includes(`#${updateAnchor(u)}`)))
}

/** The anchor of an update on the What's new page, so the email can link straight to it. Pure. */
export function updateAnchor(u: Pick<Update, 'on' | 'title'>): string {
  return `u-${u.on}-${u.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
}

/** Updates by the day they went live, newest day first and newest first within a day. Pure. */
export function byDay(updates: Update[]): Array<{ on: string; items: Update[] }> {
  const days = new Map<string, Update[]>()
  for (const u of [...updates].reverse()) days.set(u.on, [...(days.get(u.on) ?? []), u])
  return [...days].sort((a, b) => b[0].localeCompare(a[0])).map(([on, items]) => ({ on, items }))
}
