/**
 * Refund the shipping on a paid web order, and nothing else (Cleo, 17 Dec
 * 2026, on #3743: "refund the shipping"). Until then no tool could: the
 * Friends and Family refund leaves shipping out on purpose, and the Support
 * page refunds are for returns.
 *
 * Shopify works out the money, never us (CLAUDE.md §6): its suggested refund
 * with refundShipping and no items, which is what is still refundable on the
 * shipping line, with any tax on it. The customer keeps the goods; nothing
 * is restocked and Shopify sends no email of its own (notify: false).
 */
import { shopifyGraphQL } from '@/lib/integrations/shopify'

type Money = { shopMoney: { amount: string } }
const money = (m: Money | null | undefined) => Number(m?.shopMoney.amount ?? 0)

export type ShippingRefund = {
  id: string
  name: string
  email: string | null
  /** What Shopify says it would pay back for the shipping, tax included. */
  amount: number
  /** Why it cannot be done here, in words for the person; null when it can. */
  blocked: string | null
  gateway: string | null
  parentId: string | null
}

type OrderRead = {
  id: string; name: string; email: string | null; cancelledAt: string | null; displayFinancialStatus: string | null
  totalShippingPriceSet: Money
  suggestedRefund: {
    amountSet: Money
    suggestedTransactions: Array<{ gateway: string; parentTransaction: { id: string } | null; amountSet: Money }>
  } | null
}

/** Why a shipping refund cannot be made here, or null. Pure. */
export function shippingRefundBlock(o: {
  name: string; cancelledAt: string | null; displayFinancialStatus: string | null
  shipping: number; amount: number; transactions: number
}): string | null {
  if (o.cancelledAt) return `${o.name} is cancelled.`
  const status = String(o.displayFinancialStatus ?? '')
  if (status !== 'PAID' && status !== 'PARTIALLY_REFUNDED') {
    return `${o.name} is ${(status || 'not paid').toLowerCase().replace(/_/g, ' ')}, so there is no paid shipping to refund.`
  }
  if (o.shipping <= 0) return `${o.name} had free shipping, so there is nothing to refund.`
  if (o.amount <= 0) return `The shipping on ${o.name} has already been refunded.`
  if (o.transactions !== 1) return `${o.name} was paid in more than one way, so the refund has to be split by hand in Shopify.`
  return null
}

/** Read the order and what Shopify would refund for its shipping. Changes nothing. */
export async function shippingRefundOrder(orderName: string): Promise<ShippingRefund | null> {
  const name = `#${orderName.replace(/^#/, '').trim()}`
  const d = await shopifyGraphQL<{ orders: { nodes: OrderRead[] } }>(
    `query($q: String!) { orders(first: 5, query: $q) { nodes {
      id name email cancelledAt displayFinancialStatus totalShippingPriceSet { shopMoney { amount } }
      suggestedRefund(refundShipping: true) {
        amountSet { shopMoney { amount } }
        suggestedTransactions { gateway parentTransaction { id } amountSet { shopMoney { amount } } }
      }
    } } }`,
    { q: `name:${name}` },
  )
  const o = d.orders.nodes.find((n) => n.name === name)
  if (!o) return null
  const amount = money(o.suggestedRefund?.amountSet)
  const txns = (o.suggestedRefund?.suggestedTransactions ?? []).filter((t) => money(t.amountSet) > 0)
  const blocked = shippingRefundBlock({
    name: o.name, cancelledAt: o.cancelledAt, displayFinancialStatus: o.displayFinancialStatus,
    shipping: money(o.totalShippingPriceSet), amount, transactions: txns.length,
  }) ?? (txns[0] && !txns[0].parentTransaction ? `${o.name} has no payment Shopify can refund against.` : null)
  return {
    id: o.id, name: o.name, email: o.email, amount, blocked,
    gateway: txns[0]?.gateway ?? null, parentId: txns[0]?.parentTransaction?.id ?? null,
  }
}

/**
 * Make the refund, if Shopify's figure is still the one the person was shown.
 * The idempotency key is the order, so a second yes is the same refund and
 * cannot pay out twice.
 */
export async function refundShipping(orderName: string, expected: number, note: string): Promise<ShippingRefund> {
  const o = await shippingRefundOrder(orderName)
  if (!o) throw new Error(`No Shopify order #${orderName.replace(/^#/, '')}.`)
  if (o.blocked || !o.gateway || !o.parentId) throw new Error(o.blocked ?? 'No payment to refund against.')
  if (Math.abs(o.amount - expected) > 0.005) {
    throw new Error(`Shopify now says $${o.amount.toFixed(2)}, not the $${expected.toFixed(2)} that was shown. Check again first.`)
  }
  const r = await shopifyGraphQL<{ refundCreate: { refund: { id: string } | null; userErrors: Array<{ message: string }> } }>(
    `mutation($input: RefundInput!, $key: String!) { refundCreate(input: $input) @idempotent(key: $key) { refund { id } userErrors { message } } }`,
    {
      key: `refund-shipping-${o.id.split('/').pop()}`,
      input: {
        orderId: o.id, notify: false, note: note.slice(0, 250),
        shipping: { fullRefund: true },
        transactions: [{ orderId: o.id, gateway: o.gateway, kind: 'REFUND', amount: o.amount.toFixed(2), parentId: o.parentId }],
      },
    },
  )
  if (!r.refundCreate.refund) throw new Error(r.refundCreate.userErrors.map((e) => e.message).join('; ') || 'Shopify did not create the refund.')
  return o
}
