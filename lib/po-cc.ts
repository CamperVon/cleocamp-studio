/**
 * Who is copied on a purchase order email. Pure.
 *
 * Cleo (studio@) and Brandon have always been copied on every PO a vendor
 * receives, and Brandon on every PO email of any kind (22 Sept 2026: "you are
 * always supposed to cc me"). Since 10 Dec 2026 Jane is too (Brandon: "Jane
 * should be cc'd on all POs as well"). Until then the only way to do it was
 * the vendor's own standing cc list, so Mouse added her to 34 vendors one at
 * a time, and a vendor set up later would have left her off. The people on
 * every PO are listed here instead, by person, so their address comes from
 * their record and never from a copy typed into each vendor.
 */
export const PO_ALWAYS_CC_PEOPLE = ['per_brandon', 'per_jane'] as const

export function poCc(o: {
  /** Sent to someone other than the vendor (a production manager passing it on, or a review copy). */
  internal: boolean
  to: string[]
  /** Addresses of PO_ALWAYS_CC_PEOPLE, from their records; missing ones are skipped. */
  always: Array<string | null | undefined>
  vendorCc: string[]
  oneOff: string[]
}): string[] {
  const addressed = new Set(o.to.map((a) => a.toLowerCase()))
  const always = o.always.filter((a): a is string => !!a)
  // A copy sent inside the company skips studio@ and the vendor's own list,
  // as before: the vendor's production manager has no reason to get an order
  // not being placed. The people on every PO still get it.
  const all = o.internal ? [...always, ...o.oneOff] : ['studio@cleocamp.com', ...always, ...o.vendorCc, ...o.oneOff]
  const seen = new Set<string>()
  return all.filter((a) => {
    const k = a.toLowerCase()
    if (addressed.has(k) || seen.has(k)) return false
    seen.add(k)
    return true
  })
}
