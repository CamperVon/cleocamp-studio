/**
 * Whether emailing a purchase order counts as sending it.
 *
 * Brandon, 9 Dec 2026: "if it is emailed it has been sent." Until then a PO
 * emailed to anyone but the vendor's own address (Jane, who passes Antonio's
 * orders on, for one) was left as a DRAFT, on the reasoning that the supplier
 * had not seen it. PO 2430 went to Jane that morning and still read DRAFT, so
 * the forecast and Home never counted 1,039 tees that were on order. Now every
 * PO email marks the order SENT, wherever it goes. The one exception is a copy
 * the person says in words is only for looking over (`reviewOnly`), which must
 * go to a named person rather than the vendor.
 */
export type PoSendPlan =
  | { ok: true; redirected: boolean; countsAsSent: boolean }
  | { ok: false; reason: string }

export function poSendPlan(to: string[], reviewOnly: unknown): PoSendPlan {
  const redirected = to.length > 0
  const review = reviewOnly === true || reviewOnly === 'true'
  if (review && !redirected) {
    return {
      ok: false,
      reason: 'A copy to look over goes to a named person (`to`), never the vendor. Say who it is for, or send it as the order.',
    }
  }
  return { ok: true, redirected, countsAsSent: !review }
}
