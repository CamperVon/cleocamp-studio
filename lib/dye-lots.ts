/**
 * Garment-dyed tee runs planned around LA Dye Masters' price lines
 * (9 Dec 2026).
 *
 * LDM charges a flat price per colour lot by weight (price sheet from Martin,
 * 5 Oct 2026): 1-10 lb $75, 11-20 $150, 21-30 $200, 31-50 $250, 51-70 $350,
 * 71-100 $450, and $4.50/lb from 100 lb. So one tee too many in a colour can
 * double what that colour costs to dye. On the Dec 2026 tee planning Mouse
 * noticed Sunshine at 9.7 lb and Shell at 29 lb, each a hair under a line,
 * only after the quantities were already chosen. Brandon: "make sure that
 * mouse factors this dye issue into future tee PO generation / thought".
 *
 * The rules, as given:
 *  - plan at a heavy 0.27 lb a tee (LDM's slips run 0.254-0.266);
 *  - never land just over a line, and keep a buffer under each one
 *    (BUFFER: 3% of the line, so 10 lb plans to 9.7);
 *  - only fill a tier (add tees up to its safe top) for a colour that sells
 *    steadily, judged by weeks of stock once the run lands;
 *  - pull a slow colour down to the tier below rather than over a line;
 *  - keep the run at Antonio's 1,000+ minimum by moving tees between
 *    colours, not by cutting the run;
 *  - show the dye cost per tee for every colour.
 * Advice only: quantities are Cleo's (CLAUDE.md §4). Pure, apart from
 * loadDyeColours at the bottom.
 */
export const LB_PER_TEE = 0.27
export const BUFFER = 0.03
export const RUN_MINIMUM = 1000
/** A colour sells steadily enough to fill its tier when the filled lot still sells through within this many weeks of landing. */
export const FILL_MAX_WEEKS = 26

/** Upper weight of each flat tier, and its price in cents. Above the last: per lb. */
export const TIERS: Array<{ upToLb: number; cents: number }> = [
  { upToLb: 10, cents: 7500 },
  { upToLb: 20, cents: 15000 },
  { upToLb: 30, cents: 20000 },
  { upToLb: 50, cents: 25000 },
  { upToLb: 70, cents: 35000 },
  { upToLb: 100, cents: 45000 },
]
export const PER_LB_CENTS = 450

const r1 = (n: number) => Math.round(n * 10) / 10
const usd = (c: number) => `$${(c / 100).toFixed(2).replace(/\.00$/, '')}`

export function lotWeight(tees: number, lbPerTee = LB_PER_TEE): number {
  return r1(tees * lbPerTee)
}

/** Which tier a weight falls in (index into TIERS, or TIERS.length for per-lb) and what it costs. */
export function dyeCost(lb: number): { tier: number; label: string; cents: number } {
  const i = TIERS.findIndex((t) => lb <= t.upToLb)
  if (i === -1) return { tier: TIERS.length, label: `100 lb+ at $4.50/lb`, cents: Math.round(lb * PER_LB_CENTS) }
  const from = i === 0 ? 1 : TIERS[i - 1].upToLb + 1
  return { tier: i, label: `${from}-${TIERS[i].upToLb} lb ${usd(TIERS[i].cents)}`, cents: TIERS[i].cents }
}

/** Most tees a tier holds with the buffer kept under its line. */
export function safeMaxTees(tier: number, lbPerTee = LB_PER_TEE): number {
  if (tier >= TIERS.length) return Infinity
  return Math.floor((TIERS[tier].upToLb * (1 - BUFFER)) / lbPerTee + 1e-9)
}

export type DyeColour = {
  colour: string
  tees: number
  /** Sold per week (retail); null = no sales history. */
  perWeek?: number | null
  /** Finished stock expected when this run lands (on hand + owed − sold until then). */
  atLanding?: number | null
}

export type LotAdvice = {
  colour: string
  tees: number
  lb: number
  tier: string
  costCents: number
  perTeeCents: number
  /** Within the buffer under its line, or just over the line below. */
  risk: string | null
  weeksAtLanding: number | null
  suggestion: { tees: number; why: string } | null
}

function weeks(c: DyeColour, tees: number): number | null {
  if (!c.perWeek || c.perWeek <= 0) return null
  return r1(((c.atLanding ?? 0) + tees) / c.perWeek)
}

/** One colour lot: its weight, tier, cost per tee, and what to do about a line. Pure. */
export function lotAdvice(c: DyeColour): LotAdvice {
  const lb = lotWeight(c.tees)
  const cost = dyeCost(lb)
  const perTee = c.tees > 0 ? Math.round(cost.cents / c.tees) : 0
  const w = weeks(c, c.tees)
  const base = { colour: c.colour, tees: c.tees, lb, tier: cost.label, costCents: cost.cents, perTeeCents: perTee, weeksAtLanding: w }
  if (cost.tier >= TIERS.length || c.tees <= 0) return { ...base, risk: null, suggestion: null }

  const max = safeMaxTees(cost.tier)
  const lowerMax = cost.tier > 0 ? safeMaxTees(cost.tier - 1) : 0
  const lowerLine = cost.tier > 0 ? TIERS[cost.tier - 1].upToLb : 0
  const steady = (n: number) => { const x = weeks(c, n); return x !== null && x <= FILL_MAX_WEEKS }
  const fill = (why: string) => ({ tees: max, why: `${why} Fill to ${max} (${lotWeight(max)} lb, ${usd(cost.cents)}, ${usd(Math.round(cost.cents / max))}/tee): it sells through in about ${weeks(c, max)} weeks of landing.` })
  const pullDown = (why: string) => lowerMax > 0
    ? { tees: lowerMax, why: `${why} Pull down to ${lowerMax} (${lotWeight(lowerMax)} lb, ${dyeCost(lotWeight(lowerMax)).label}, ${usd(Math.round(dyeCost(lotWeight(lowerMax)).cents / lowerMax))}/tee).` }
    : null

  // Over the buffer: a heavy lot tips into the next tier. Not at the top
  // flat tier: $450 at 100 lb is the same as 100 lb at $4.50, so no jump.
  if (c.tees > max && cost.tier < TIERS.length - 1) {
    const next = cost.tier + 1 < TIERS.length ? safeMaxTees(cost.tier + 1) : null
    const why = `${lb} lb is within ${Math.round(BUFFER * 100)}% of the ${TIERS[cost.tier].upToLb} lb line; a heavy lot is billed ${cost.tier + 1 < TIERS.length ? usd(TIERS[cost.tier + 1].cents) : 'per lb'}.`
    if (next && steady(next)) return { ...base, risk: why, suggestion: { tees: next, why: `${why} It sells steadily: go over properly and fill the next tier to ${next} (${lotWeight(next)} lb, ${usd(TIERS[cost.tier + 1].cents)}, ${usd(Math.round(TIERS[cost.tier + 1].cents / next))}/tee), about ${weeks(c, next)} weeks of stock at landing. Or keep it at ${max}.` } }
    return { ...base, risk: why, suggestion: { tees: max, why: `${why} Keep it at ${max} (${lotWeight(max)} lb).` } }
  }
  // Just over the line below: paying a whole tier for a few tees.
  if (cost.tier > 0 && lb <= lowerLine * 1.2) {
    const why = `${lb} lb is just over the ${lowerLine} lb line, so a whole ${usd(cost.cents)} tier is paid for ${c.tees - lowerMax} tees over ${lowerMax}.`
    if (steady(max)) return { ...base, risk: why, suggestion: fill(`${why} It sells steadily.`) }
    return { ...base, risk: why, suggestion: pullDown(`${why} ${w === null ? 'No steady sales on file.' : `It is slow (about ${w} weeks of stock at landing).`}`) }
  }
  // Safely inside its tier: room to fill for a steady seller.
  if (c.tees < max && steady(max)) return { ...base, risk: null, suggestion: fill(`Room in its tier.`) }
  return { ...base, risk: null, suggestion: null }
}

export type RunPlan = { lots: LotAdvice[]; totalTees: number; totalCents: number; minimumNote: string | null; text: string }

/** The whole run: every lot, the total against Antonio's minimum, and the words Mouse says. Pure. */
export function dyeRunPlan(colours: DyeColour[], minimum = RUN_MINIMUM): RunPlan {
  const lots = colours.filter((c) => c.tees > 0).map(lotAdvice)
  const totalTees = lots.reduce((n, l) => n + l.tees, 0)
  const totalCents = lots.reduce((n, l) => n + l.costCents, 0)
  const suggested = lots.reduce((n, l) => n + (l.suggestion?.tees ?? l.tees), 0)
  let minimumNote: string | null = null
  if (totalTees < minimum) minimumNote = `The run is ${totalTees}, under Antonio's ${minimum} minimum for his $10 rate. Move tees into the steadiest colours' tiers rather than cutting.`
  else if (suggested < minimum) minimumNote = `Taking every suggestion would bring the run to ${suggested}, under Antonio's ${minimum} minimum. Move the ${minimum - suggested} into the steadiest colours (fill their tiers, or any colour already over 100 lb, which dyes by the lb with no line) rather than cutting the run.`
  const lines = lots.map((l) =>
    `${l.colour}: ${l.tees} tees ≈ ${l.lb} lb, ${l.tier}, ${usd(l.perTeeCents)}/tee to dye` +
    (l.weeksAtLanding !== null ? `, ~${l.weeksAtLanding} wks of stock at landing` : '') +
    (l.suggestion ? `. ${l.suggestion.why}` : l.risk ? `. ${l.risk}` : '.'))
  const text =
    `Dye lots at LA Dye Masters (planned at ${LB_PER_TEE} lb a tee, ${Math.round(BUFFER * 100)}% kept under each price line): ` +
    lines.join(' ') + ` Dye total ${usd(totalCents)} for ${totalTees} tees.` + (minimumNote ? ` ${minimumNote}` : '') +
    ' These are suggestions for Cleo; the quantities are hers.'
  return { lots, totalTees, totalCents, minimumNote, text }
}

/**
 * Whether a product is garment-dyed at the dye house: any colourway carries a
 * dye-house name. Pre-dyed fabric (the Wilde's tee) has none.
 */
export function isGarmentDyed(colorways: Array<{ dyeHouseName: string | null }>): boolean {
  return colorways.some((c) => !!c.dyeHouseName?.trim())
}

/**
 * Sales pace and stock at landing for each colour of one product, from the
 * same figures reorder_math uses, so the plan judges "steady" on real numbers.
 */
export async function loadDyeColours(productId: string, teesByColour: Map<string, number>): Promise<{ product: string; dyed: boolean; colours: DyeColour[] } | null> {
  const { db } = await import('@/lib/db')
  const p = await db.product.findUnique({
    where: { id: productId },
    select: { name: true, productionLeadTimeDays: true, colorways: { select: { customerName: true, dyeHouseName: true } } },
  })
  if (!p) return null
  const { reorderTable } = await import('@/lib/reorder')
  const t = await reorderTable([p.name], [1], 365)
  const lead = (p.productionLeadTimeDays ?? 44) + 14 // + LDM's 10 business days
  const colours: DyeColour[] = []
  for (const [colour, tees] of teesByColour) {
    const rows = t.rows.filter((r) => r.item.startsWith(`${p.name} / ${colour} /`) || r.item === `${p.name} / ${colour}`)
    const perMonth = rows.reduce((n, r) => n + r.perMonth, 0)
    const perWeek = perMonth > 0 ? Math.round((perMonth / 4.345) * 10) / 10 : null
    const known = rows.length > 0 && rows.every((r) => r.onHand !== null)
    const now = rows.reduce((n, r) => n + Math.max(0, r.onHand ?? 0) + r.onOrder, 0)
    colours.push({ colour, tees, perWeek, atLanding: known ? Math.max(0, Math.round(now - (perWeek ?? 0) * (lead / 7))) : null })
  }
  return { product: p.name, dyed: isGarmentDyed(p.colorways), colours }
}
