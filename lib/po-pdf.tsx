import { poAmounts, poLineAmount, poMoney, poUnitTotals, sortPoLines } from '@/lib/po'
import path from 'node:path'
import { Document, Page, Text, View, Image, Font, StyleSheet, renderToBuffer } from '@react-pdf/renderer'
import { db } from '@/lib/db'
import { asDocLanguage, confirmSentence, formatDate, label, type DocLanguage } from '@/lib/po-strings'
import { asSkuDisplayMode, lineLabel as variantLabel, lineView } from '@/lib/po-snapshot'
import { patternLine } from '@/lib/patterns'
import { wordmark, WORDMARK_RATIO } from '@/lib/brand'

/**
 * The same purchase order as app/po/[poNumber]/page.tsx, as an actual PDF
 * file rather than a page someone prints from their browser. Used by the
 * download link on that page and by send_purchase_order, which has to
 * attach real bytes — a vendor has no login for our app, so a link in an
 * email to them is a dead end.
 *
 * Deliberately not a screenshot of the HTML page: that would mean running a
 * full headless browser on every download, for a document simple enough
 * that a second, direct rendering is the lighter and more reliable path.
 * Keep the two in sync by hand if the layout changes.
 *
 * The base-14 PDF font names ('Helvetica' etc.) are NOT embedded by
 * react-pdf and render as blank glyphs in real viewers (Chrome, poppler) —
 * only pdftotext's text-extraction made it look like they worked. Found by
 * actually opening a generated PDF rather than trusting a clean build.
 *
 * Registering a real font fixes that, but the first fix (fetching it from
 * our own deployment over HTTP) 500'd in production only: Vercel's own
 * deployment-protection blocks a request to a deployment's canonical URL,
 * even the deployment's own function calling itself. Reading the file
 * straight off disk sidesteps that layer entirely — see the
 * outputFileTracingIncludes entry in next.config.ts, which is what gets
 * these bytes into the deployed function in the first place.
 */
const FONT_DIR = path.join(process.cwd(), 'assets', 'fonts')

Font.register({
  family: 'PTSerif',
  fonts: [
    { src: path.join(FONT_DIR, 'PTSerif-Regular.ttf') },
    { src: path.join(FONT_DIR, 'PTSerif-Bold.ttf'), fontWeight: 'bold' },
    { src: path.join(FONT_DIR, 'PTSerif-Italic.ttf'), fontStyle: 'italic' },
    { src: path.join(FONT_DIR, 'PTSerif-BoldItalic.ttf'), fontWeight: 'bold', fontStyle: 'italic' },
  ],
})

// Brandon, 4 Sept 2026: the address column split "Los Angeles" as
// "Los Ange-les" across two lines. That's react-pdf's own default
// hyphenation kicking in on a narrow column — this turns it off entirely,
// so a word that doesn't fit wraps whole onto the next line instead.
Font.registerHyphenationCallback((word) => [word])


const styles = StyleSheet.create({
  page: { padding: 48, fontSize: 10, fontFamily: 'PTSerif', color: '#14181A' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  wordmark: { width: 120, height: 120 / WORDMARK_RATIO },
  sub: { marginTop: 3, fontSize: 8, letterSpacing: 1, color: '#6A736F' },
  docTitle: { fontSize: 13, letterSpacing: 1 },
  // Capped and right-aligned. Without a width the block grows until it runs
  // off the page: Empire's terms ("No deposit. Billed in two invoices: 1st on
  // cutting & sewing complete, 2nd on finishing & packing complete") was
  // clipped mid-word at the paper's edge on PO 2360.
  headerMeta: { alignItems: 'flex-end', maxWidth: '58%' },
  terms: { textAlign: 'right' },
  muted: { color: '#6A736F' },
  hr: { marginTop: 14, marginBottom: 14, borderBottomWidth: 1, borderBottomColor: '#14181A' },
  addrBlock: { flex: 1 },
  addrLabel: { fontSize: 8, letterSpacing: 1, color: '#6A736F', marginBottom: 4 },
  addrLine: { marginBottom: 1 },
  table: { marginTop: 20 },
  thead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#14181A', paddingBottom: 5 },
  th: { fontSize: 7, letterSpacing: 1, color: '#6A736F' },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#DEDFDB', paddingVertical: 7, alignItems: 'flex-start' },
  tdItem: { flex: 5, flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingRight: 6 },
  thumb: { width: 26, height: 26, borderRadius: 2 },
  tdQty: { flex: 1, textAlign: 'right' },
  tdUnit: { flex: 1, textAlign: 'right' },
  tdPrice: { flex: 1, textAlign: 'right' },
  tdAmount: { flex: 1, textAlign: 'right' },
  totalRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#14181A' },
  notes: { marginTop: 28, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#DEDFDB', fontSize: 9, color: '#5C6663' },
  footer: { marginTop: 20, fontSize: 8.5, color: '#8B9491' },
  refs: { marginTop: 22, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#DEDFDB' },
  refRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  refPhoto: { width: 260, maxHeight: 360, objectFit: 'contain' },
  refCaption: { marginTop: 3, fontSize: 8, color: '#6A736F', maxWidth: 260 },
})

/**
 * photos: kept files linked to the order that print under Reference
 * (lib/po-files.ts). Optional, so a test's hand-built order prints without.
 */
export type PoForPdf = NonNullable<Awaited<ReturnType<typeof loadPoRow>>> & { photos?: Array<{ title: string; src: string }> }

export async function loadPo(poNumber: string): Promise<PoForPdf | null> {
  const po = await loadPoRow(poNumber)
  if (!po) return po
  const { poFiles, pdfPhotos } = await import('@/lib/po-files')
  return Object.assign(po, { photos: pdfPhotos(await poFiles(po.id)) })
}

async function loadPoRow(poNumber: string) {
  const po = await db.purchaseOrder.findFirst({
    where: { poNumber },
    include: {
      vendor: true, forProduct: true,
      lines: { orderBy: { id: 'asc' }, include: { component: true, pattern: true, productVariant: { include: { product: { include: { style: { include: { patterns: true } } } }, colorway: true } } } },
    },
  })
  if (!po) return po
  // Each colour together, smallest size first (lib/po.ts:sortPoLines).
  po.lines = sortPoLines(po.lines)
  // A colour not on Shopify still prints with a photo (lib/variant-photos.ts);
  // the PDF is drawn here on the server, so the app's own photos go in as images.
  const { fillPhotos, inlinePhoto } = await import('@/lib/variant-photos')
  await fillPhotos(db, po.lines)
  for (const l of po.lines) {
    if (l.productVariant) l.productVariant.imageUrl = await inlinePhoto(db, l.productVariant.imageUrl)
    l.snapImageUrl = await inlinePhoto(db, l.snapImageUrl)
  }
  return po
}

export type DocContent = { billTo: string[]; confirmLine: string; contactLines: string[]; skuDisplayMode?: string | null }

/**
 * The product the "For" line names, or null when the order is not for one
 * product. Brandon, 4 Oct 2026: PO 2389 read "For: Cleo Bag — Silver" over
 * five Cleo Bags and two Bean Bags. A line for a different product's variant
 * means the order covers more than one product, so the line is left off.
 * Component lines (fabric, trim) never disqualify it: those are what a "For"
 * is for. Pure.
 */
export function forLine(po: { forProduct: { id: string; name: string } | null; lines: Array<{ productVariant: { productId: string } | null }> }): string | null {
  if (!po.forProduct) return null
  return po.lines.every((l) => !l.productVariant || l.productVariant.productId === po.forProduct!.id) ? po.forProduct.name : null
}

export function PurchaseOrderDoc({ po, content }: { po: PoForPdf; content: DocContent }) {
  const lang: DocLanguage = asDocLanguage(po.language)
  const t = (k: Parameters<typeof label>[1]) => label(lang, k)
  const total = poAmounts(po.lines)
  const unitTotals = poUnitTotals(po.lines)
  const date = formatDate(lang, po.orderedAt ?? po.createdAt)

  // See the same fix, and why, in app/po/[poNumber]/page.tsx: notes is
  // exactly what was actually written, nothing synthesized per line.
  const notes: string[] = po.notes ? [po.notes] : []
  const notesAlt: string[] = po.notesAlt ? [po.notesAlt] : []

  // A bilingual document carries the order twice, not just its labels twice.
  // Brandon, 21 Sept 2026: "These multi lingual POs need to have the actual
  // order in both languages." Printing ITEM / ARTICOLO above a line only an
  // English reader can act on is half a document.
  //
  // The second version is whatever somebody wrote into the *Alt columns. When
  // one is missing the single version prints on its own, which is honest —
  // better a vendor sees one language than two where the second was invented
  // at render time. See lib/po-strings.ts on why that line is drawn here.
  const bilingual = lang === 'en_es' || lang === 'en_it'
  const pair = (main: string | null | undefined, alt: string | null | undefined) =>
    bilingual && alt && alt.trim() && alt.trim() !== (main ?? '').trim() ? alt.trim() : null

  // A sent order's variant lines read what they said when it was sent; a
  // draft reads them live. See lib/po-snapshot.ts.
  const skuMode = asSkuDisplayMode(content.skuDisplayMode)
  const cutAndSew = po.vendor.role === 'MANUFACTURER'
  const viewOf = (l: (typeof po.lines)[number]) => (l.productVariant ? lineView(l, skuMode, { cutAndSew }) : null)
  const lineLabel = (l: (typeof po.lines)[number]) => {
    if (l.component) {
      return `${l.component.vendorSku ? `${t('style')} ${l.component.vendorSku} — ` : ''}${l.component.vendorDescription || l.component.name}`
    }
    // A line describing something the catalogue does not hold yet — a new
    // colour, a sample size. Its text is the whole label; there is no sku or
    // colourway to dress it up with. See lib/po.ts:poLineLabel.
    const view = viewOf(l)
    if (!view) return l.description ?? ''
    // Its own wording, when set, replaces the built name (lib/po.ts:poLineLabel).
    if (l.description?.trim()) return l.description.trim()
    return variantLabel(view, t('style'))
  }

  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.row}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image takes no alt */}
            <Image src={wordmark()} style={styles.wordmark} />
            <Text style={[styles.sub, { marginTop: 6 }]}>CLEO COUTURE LLC</Text>
          </View>
          <View style={styles.headerMeta}>
            <Text style={styles.docTitle}>{t('purchaseOrder')}</Text>
            <Text style={{ marginTop: 6 }}><Text style={styles.muted}>{t('no')} </Text>{po.poNumber}</Text>
            {forLine(po) ? <Text><Text style={styles.muted}>{t('for')} </Text>{forLine(po)}</Text> : null}
            <Text><Text style={styles.muted}>{t('date')} </Text>{date}</Text>
            {po.expectedAt ? (
              <Text>
                <Text style={styles.muted}>{t('expected')} </Text>
                {formatDate(lang, po.expectedAt, 'UTC')}
              </Text>
            ) : null}
            {po.paymentTerms ? (
              <>
                <Text style={styles.terms}><Text style={styles.muted}>{t('terms')} </Text>{po.paymentTerms}</Text>
                {pair(po.paymentTerms, po.paymentTermsAlt) ? (
                  <Text style={[styles.terms, styles.muted]}>{pair(po.paymentTerms, po.paymentTermsAlt)}</Text>
                ) : null}
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.hr} />

        <View style={styles.row}>
          <View style={styles.addrBlock}>
            <Text style={styles.addrLabel}>{t('vendor')}</Text>
            {/* Registered name, not Cleo's own name for them — see the same
                fix in app/po/[poNumber]/page.tsx. */}
            <Text style={styles.addrLine}>{po.vendor.legalName ?? po.vendor.name}</Text>
            {po.vendor.contactName ? <Text style={styles.addrLine}>{t('attn')} {po.vendor.contactName}</Text> : null}
            {po.vendor.address ? <Text style={styles.addrLine}>{po.vendor.address}</Text> : null}
          </View>
          <View style={styles.addrBlock}>
            <Text style={styles.addrLabel}>{t('address')}</Text>
            {(po.deliverTo ?? '').split('\n').filter(Boolean).map((l, i) => <Text key={i} style={styles.addrLine}>{l}</Text>)}
          </View>
          <View style={styles.addrBlock}>
            <Text style={styles.addrLabel}>{t('billTo')}</Text>
            {content.billTo.map((l, i) => <Text key={i} style={styles.addrLine}>{l}</Text>)}
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.thead}>
            <Text style={[styles.th, { flex: 5 }]}>{t('item')}</Text>
            <Text style={[styles.th, styles.tdQty]}>{t('qty')}</Text>
            <Text style={[styles.th, styles.tdUnit]}>{t('unit')}</Text>
            <Text style={[styles.th, styles.tdPrice]}>{t('price')}</Text>
            <Text style={[styles.th, styles.tdAmount]}>{t('amount')}</Text>
          </View>
          {po.lines.map((l) => (
            <View key={l.id} style={styles.tr}>
              <View style={styles.tdItem}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image takes no alt */}
                {viewOf(l)?.imageUrl ? <Image src={viewOf(l)!.imageUrl!} style={styles.thumb} /> : null}
                <View>
                  <Text>{lineLabel(l)}</Text>
                  {/* Stacked, not slashed. A line description is a sentence,
                      and two of them joined by a slash reads as one confused
                      sentence rather than as the same thing said twice. */}
                  {pair(lineLabel(l), l.descriptionAlt) ? (
                    <Text style={styles.muted}>{pair(lineLabel(l), l.descriptionAlt)}</Text>
                  ) : null}
                  {/* Which physical pattern it is cut from (lib/patterns.ts).
                      A line sent before patterns existed has none and prints
                      exactly as it did. */}
                  {viewOf(l)?.pattern ? <Text style={styles.muted}>{patternLine(viewOf(l)!.pattern!, t('pattern'))}</Text> : null}
                </View>
              </View>
              <Text style={styles.tdQty}>{Number(l.qtyOrdered).toLocaleString()}</Text>
              <Text style={styles.tdUnit}>
                {l.unit}
                {pair(l.unit, l.unitAlt) ? ` / ${pair(l.unit, l.unitAlt)}` : ''}
              </Text>
              <Text style={styles.tdPrice}>{l.unitCostCents !== null ? poMoney(l.unitCostCents, po.currency) : '—'}</Text>
              <Text style={styles.tdAmount}>{l.unitCostCents === null ? '—' : poMoney(poLineAmount(Number(l.qtyOrdered), l.unitCostCents)!, po.currency)}</Text>
            </View>
          ))}
        </View>

        {unitTotals.map((u, i) => (
          <View key={i} style={styles.totalRow}>
            <Text style={{ width: 100 }}>{t('totalUnits')}</Text>
            <Text style={{ width: 90, textAlign: 'right' }}>
              {u.qty.toLocaleString()} {u.unit}
            </Text>
          </View>
        ))}
        <View style={styles.totalRow}>
          <Text style={{ width: 100 }}>{t(total.incomplete ? 'knownSubtotal' : 'total')}</Text>
          <Text style={{ width: 90, textAlign: 'right' }}>{poMoney(total.knownCents, po.currency)}</Text>
        </View>

        {notes.length ? (
          <View style={styles.notes}>
            <Text style={styles.addrLabel}>{t('notes')}</Text>
            {notes.map((n, i) => <Text key={i} style={{ marginBottom: 3 }}>{'• ' + n}</Text>)}
            {bilingual
              ? notesAlt.map((n, i) => <Text key={`alt-${i}`} style={{ marginBottom: 3 }}>{'• ' + n}</Text>)
              : null}
          </View>
        ) : null}

        {/* Photos kept on the order (lib/po-files.ts): the print the vendor
            is matching, say. Whole, never cropped, and kept together with
            their captions so a photo does not split from its name. */}
        {po.photos?.length ? (
          // Kept whole when it is one row (two photos at most): a heading
          // alone at the foot of page 1, its photo on page 2, reads as a
          // missing picture. More than a row may break between photos.
          <View style={styles.refs} wrap={po.photos.length > 2}>
            <Text style={styles.addrLabel}>{t('reference')}</Text>
            <View style={styles.refRow}>
              {po.photos.map((p, i) => (
                <View key={i} wrap={false}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image takes no alt */}
                  <Image src={p.src} style={styles.refPhoto} />
                  <Text style={styles.refCaption}>{p.title}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <Text style={styles.footer}>
          {[content.confirmLine, ...content.contactLines].filter(Boolean).join('\n')}
        </Text>
      </Page>
    </Document>
  )
}

/** Null if the PO doesn't exist. */
/**
 * @param opts.asSent / opts.clean No longer change the rendered PDF as of
 * 11 Sept 2026 — see the comment on the draft-stamp line inside
 * PurchaseOrderDoc. Originally `asSent` rendered the document as SENT even
 * though the row still said DRAFT: send_purchase_order writes the real
 * status only after a successful send (so a failed send leaves the order
 * untouched rather than marked sent when it isn't), which meant the file in
 * the vendor's hands was built while the row still said DRAFT — RichLine
 * received PO 2361 that way on 9 Sept 2026. Brandon then asked for the
 * stamp gone from the PDF entirely, unconditionally, which is a strictly
 * bigger fix that makes this flag redundant for that purpose. Kept as a
 * parameter, not removed, since send_purchase_order and the export path
 * still pass it — deleting the plumbing is a separate cleanup from what was
 * actually asked for.
 */
export async function renderPurchaseOrderPdf(poNumber: string): Promise<Buffer | null> {
  const [po, defaults] = await Promise.all([
    loadPo(poNumber),
    db.documentDefaults.findUnique({ where: { id: 'singleton' } }),
  ])
  if (!po) return null
  return renderPoSnapshot(po, defaults)
}

export async function renderPoSnapshot(
  po: PoForPdf,
  defaults: { billToLines: string; confirmLine: string; confirmLineEs?: string | null; confirmLineIt?: string | null; contactLines: string; skuDisplayMode?: string | null } | null,
): Promise<Buffer> {
  const content: DocContent = {
    billTo: (defaults?.billToLines ?? '').split('\n').filter(Boolean),
    // Spanish and Italian are stored sentences, not render-time translations.
    confirmLine: confirmSentence(asDocLanguage(po.language), defaults?.confirmLine ?? '', {
      es: defaults?.confirmLineEs,
      it: defaults?.confirmLineIt,
    }),
    // A per-order override wins; almost nothing sets one.
    contactLines: (po.contactLines ?? defaults?.contactLines ?? '').split('\n').filter(Boolean),
    skuDisplayMode: defaults?.skuDisplayMode,
  }
  return renderToBuffer(<PurchaseOrderDoc po={po} content={content} />)
}
