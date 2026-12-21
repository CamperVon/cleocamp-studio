import { Document, Page, Text, View, Image, StyleSheet, renderToBuffer } from '@react-pdf/renderer'
import { shopifyGraphQL } from '@/lib/integrations/shopify'
import { wordmark, WORDMARK_RATIO } from '@/lib/brand'
// Importing draft-pdf also registers the PTSerif fonts this document uses.
import { addressBlock, catalogPhotos, jpegThumb } from '@/lib/draft-pdf'
import { shapeOfName, SUPPORT_FROM, SUPPORT_REPLY_TO } from '@/lib/support/reply'

/**
 * A receipt for a paid web order, emailed to the customer when one of the
 * team asks for it (Jane, 14 Dec 2026, #2303: "an invoice of their purchase,
 * for tax purposes"; Brandon, 21 Dec 2026: "Sure if we ask").
 *
 * Every figure is Shopify's, each shown under its own label; nothing here
 * adds or works out money (CLAUDE.md §6). It goes only to the email on the
 * Shopify order, never to an address given in chat, so a typo or a forged
 * request cannot send one customer's purchase to someone else. The covering
 * email is fixed text; no model writes it.
 */

type Money = { shopMoney: { amount: string } }
type Addr = { company: string | null; name: string | null; firstName: string | null; address1: string | null; address2: string | null; city: string | null; provinceCode: string | null; zip: string | null } | null

export type OrderForReceipt = {
  id: string
  name: string
  email: string | null
  createdAt: string
  processedAt: string | null
  cancelledAt: string | null
  displayFinancialStatus: string | null
  billingAddress: Addr
  shippingAddress: Addr
  shippingLine: { title: string } | null
  discountCodes: string[]
  paymentGatewayNames: string[]
  lineItems: { nodes: Array<{ title: string; variantTitle: string | null; quantity: number; originalUnitPriceSet: Money; originalTotalSet: Money; image: { url: string } | null; photo?: string | null }> }
  subtotalPriceSet: Money
  totalDiscountsSet: Money
  totalShippingPriceSet: Money
  totalTaxSet: Money
  totalPriceSet: Money
  totalRefundedSet: Money
}

const amt = (m: Money) => Number(m.shopMoney.amount)
export const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Why no receipt can go for this order, in words for the person; null when one can. Pure. */
export function receiptBlock(o: { name: string; email: string | null; cancelledAt: string | null; displayFinancialStatus: string | null }): string | null {
  if (o.cancelledAt) return `${o.name} is cancelled, so there is no purchase to give a receipt for.`
  const status = String(o.displayFinancialStatus ?? '')
  if (status === 'REFUNDED') return `${o.name} has been refunded in full, so there is no purchase to give a receipt for.`
  if (status !== 'PAID' && status !== 'PARTIALLY_REFUNDED') {
    return `${o.name} is ${(status || 'not paid').toLowerCase().replace(/_/g, ' ')}, not paid, so a receipt would be wrong.`
  }
  if (!o.email) return `${o.name} has no email address on it in Shopify, so there is nowhere to send a receipt.`
  return null
}

/** The totals as they print: Shopify's own figures, each under its label. Pure. */
export function receiptTotals(o: Pick<OrderForReceipt, 'lineItems' | 'subtotalPriceSet' | 'totalDiscountsSet' | 'totalShippingPriceSet' | 'totalTaxSet' | 'totalPriceSet' | 'totalRefundedSet' | 'shippingLine' | 'discountCodes'>): Array<{ label: string; amount: string; bold?: boolean }> {
  const rows: Array<{ label: string; amount: string; bold?: boolean }> = []
  const discount = amt(o.totalDiscountsSet)
  if (discount > 0) rows.push({ label: o.discountCodes.length ? `Discount (${o.discountCodes.join(', ')})` : 'Discount', amount: `−${usd(discount)}` })
  const units = o.lineItems.nodes.reduce((n, l) => n + l.quantity, 0)
  rows.push({ label: `Subtotal${discount > 0 ? ' after discount' : ''} (${units} ${units === 1 ? 'piece' : 'pieces'})`, amount: usd(amt(o.subtotalPriceSet)) })
  const shipping = amt(o.totalShippingPriceSet)
  if (shipping > 0 || o.shippingLine) rows.push({ label: o.shippingLine?.title ?? 'Shipping', amount: usd(shipping) })
  rows.push({ label: 'Sales tax', amount: usd(amt(o.totalTaxSet)) })
  rows.push({ label: 'Total paid', amount: usd(amt(o.totalPriceSet)), bold: true })
  const refunded = amt(o.totalRefundedSet)
  if (refunded > 0) rows.push({ label: 'Refunded since', amount: `−${usd(refunded)}` })
  return rows
}

/** The covering email. Fixed text, signed as the studio. Pure. */
export function receiptEmailText(firstName: string | null | undefined, orderName: string): string {
  return [
    `Hi ${shapeOfName(firstName) ?? 'there'},`,
    '',
    `Here is the receipt for your Cleo Camp order ${orderName}, attached as a PDF.`,
    '',
    'Thank you for shopping with us.',
    '',
    'Kindly,',
    'Cleo Studio',
  ].join('\n')
}

const styles = StyleSheet.create({
  page: { padding: 48, fontSize: 10, fontFamily: 'PTSerif', color: '#14181A' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  wordmark: { width: 120, height: 120 / WORDMARK_RATIO },
  sub: { marginTop: 6, fontSize: 8, letterSpacing: 1, color: '#6A736F' },
  stamp: { borderWidth: 1, borderColor: '#2F6B4F', color: '#2F6B4F', fontSize: 8, letterSpacing: 1, paddingVertical: 3, paddingHorizontal: 6 },
  muted: { color: '#6A736F' },
  addrLabel: { fontSize: 8, letterSpacing: 1, color: '#6A736F', marginBottom: 4, marginTop: 24 },
  table: { marginTop: 20 },
  thead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#14181A', paddingBottom: 5 },
  th: { fontSize: 7, letterSpacing: 1, color: '#6A736F' },
  tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#DEDFDB', paddingVertical: 6 },
  item: { flex: 5, paddingRight: 6, flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumb: { width: 30, height: 30, borderRadius: 2, objectFit: 'cover' },
  num: { flex: 1, textAlign: 'right' },
  totalRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 5 },
  grand: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#14181A', fontWeight: 'bold' },
  note: { marginTop: 28, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#DEDFDB', fontSize: 9, color: '#5C6663' },
})

export function ReceiptDoc({ o }: { o: OrderForReceipt }) {
  const date = new Date(o.processedAt ?? o.createdAt).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'long', year: 'numeric' })
  const billTo = addressBlock(o.billingAddress ?? o.shippingAddress, null)
  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.row}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image takes no alt */}
            <Image src={wordmark()} style={styles.wordmark} />
            <Text style={styles.sub}>RECEIPT</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.stamp}>PAID</Text>
            <Text style={{ marginTop: 8, fontWeight: 'bold' }}>Order {o.name}</Text>
            <Text style={styles.muted}>{date}</Text>
          </View>
        </View>

        <Text style={styles.addrLabel}>BILLED TO</Text>
        {billTo.map((l, i) => <Text key={i} style={i === 0 ? { fontWeight: 'bold' } : undefined}>{l}</Text>)}
        {o.email ? <Text style={styles.muted}>{o.email}</Text> : null}

        <View style={styles.table}>
          <View style={styles.thead}>
            <Text style={[styles.th, { flex: 5 }]}>ITEM</Text>
            <Text style={[styles.th, styles.num]}>QTY</Text>
            <Text style={[styles.th, styles.num]}>UNIT</Text>
            <Text style={[styles.th, styles.num]}>AMOUNT</Text>
          </View>
          {o.lineItems.nodes.map((l, i) => (
            <View key={i} style={styles.tr} wrap={false}>
              <View style={styles.item}>
                {l.photo ? <Image src={l.photo} style={styles.thumb} /> : null}
                <Text>{l.title}{l.variantTitle ? ` — ${l.variantTitle}` : ''}</Text>
              </View>
              <Text style={styles.num}>{l.quantity}</Text>
              <Text style={styles.num}>{usd(amt(l.originalUnitPriceSet))}</Text>
              <Text style={styles.num}>{usd(amt(l.originalTotalSet))}</Text>
            </View>
          ))}
        </View>

        {receiptTotals(o).map((r, i) => (
          <View key={i} style={r.bold ? styles.grand : styles.totalRow}>
            <Text style={{ width: 190 }}>{r.label}</Text>
            <Text style={{ width: 90, textAlign: 'right' }}>{r.amount}</Text>
          </View>
        ))}

        <Text style={styles.note}>
          {o.paymentGatewayNames.length ? `Paid online (${o.paymentGatewayNames.join(', ').replace(/_/g, ' ')}). ` : 'Paid online. '}
          Cleo Camp · Los Angeles · support@cleocamp.com
        </Text>
      </Page>
    </Document>
  )
}

/** Read the order from Shopify as it stands now. Changes nothing. */
export async function receiptOrder(orderName: string): Promise<(OrderForReceipt & { blocked: string | null }) | null> {
  const name = `#${orderName.replace(/^#/, '').trim()}`
  const d = await shopifyGraphQL<{ orders: { nodes: OrderForReceipt[] } }>(
    `query($q: String!) { orders(first: 5, query: $q) { nodes {
      id name email createdAt processedAt cancelledAt displayFinancialStatus
      billingAddress { company name firstName address1 address2 city provinceCode zip }
      shippingAddress { company name firstName address1 address2 city provinceCode zip }
      shippingLine { title }
      discountCodes paymentGatewayNames
      lineItems(first: 100) { nodes { title variantTitle quantity originalUnitPriceSet { shopMoney { amount } } originalTotalSet { shopMoney { amount } }
        image { url(transform: { maxWidth: 160, maxHeight: 160, preferredContentType: JPG }) } } }
      subtotalPriceSet { shopMoney { amount } } totalDiscountsSet { shopMoney { amount } }
      totalShippingPriceSet { shopMoney { amount } } totalTaxSet { shopMoney { amount } }
      totalPriceSet { shopMoney { amount } } totalRefundedSet { shopMoney { amount } }
    } } }`,
    { q: `name:${name}` },
  )
  const o = d.orders.nodes.find((n) => n.name === name)
  if (!o) return null
  return { ...o, blocked: receiptBlock(o) }
}

/**
 * Read the order again, draw the receipt and email it to the order's own
 * address. Refuses if the order has changed since the person was shown it:
 * a different address, or a different total.
 */
export async function sendOrderReceipt(orderName: string, expected: { email: string; total: number }): Promise<{ sent: boolean; reason?: string; to?: string; dryRun?: boolean }> {
  const o = await receiptOrder(orderName)
  if (!o) return { sent: false, reason: `No Shopify order #${orderName.replace(/^#/, '')}.` }
  if (o.blocked) return { sent: false, reason: o.blocked }
  if (o.email!.toLowerCase() !== expected.email.trim().toLowerCase()) {
    return { sent: false, reason: `The email on ${o.name} is now ${o.email}, not the ${expected.email} that was shown. Check again first.` }
  }
  if (Math.abs(amt(o.totalPriceSet) - expected.total) > 0.005) {
    return { sent: false, reason: `Shopify now shows ${usd(amt(o.totalPriceSet))} for ${o.name}, not the ${usd(expected.total)} that was shown. Check again first.` }
  }
  const missing = o.lineItems.nodes.filter((l) => !l.image)
  const ours = missing.length ? await catalogPhotos() : new Map<string, string>()
  for (const l of o.lineItems.nodes) l.photo = l.image?.url ?? jpegThumb(ours.get(l.title.trim().toLowerCase()) ?? null)
  const pdf = await renderToBuffer(<ReceiptDoc o={o} />)
  const { sendEmail } = await import('@/lib/email')
  const first = o.billingAddress?.firstName ?? o.shippingAddress?.firstName ?? null
  const res = await sendEmail({
    from: SUPPORT_FROM,
    to: [o.email!],
    replyTo: SUPPORT_REPLY_TO,
    subject: `Your Cleo Camp receipt, order ${o.name}`,
    text: receiptEmailText(first, o.name),
    attachments: [{ filename: `Receipt-${o.name.replace(/[^A-Za-z0-9]/g, '')}.pdf`, content: pdf }],
  })
  if (!res.sent) return { sent: false, reason: 'reason' in res ? String(res.reason) : 'the email did not send' }
  return { sent: true, to: o.email!, dryRun: 'dryRun' in res ? true : undefined }
}
