/**
 * A count the app held that linking a Shopify listing replaced (Mouse,
 * 17 Dec 2026: linking the Cleo Tee Wilde's listing reset four counts to
 * Shopify's, overwriting Jane's count logged minutes before, and nothing
 * said so). Shopify is the master for finished goods, so its count still
 * wins; but a person's own recent count is never replaced in silence. Each
 * replaced count is named with who logged it and when, so Mouse can ask
 * which was right. Pure.
 */
export type ReplacedCount = { label: string; app: number; shopify: number; by: string | null; at: Date | null }

/** The words Mouse is given about replaced counts, or null when none were. */
export function replacedCountsSay(rows: ReplacedCount[]): string | null {
  if (!rows.length) return null
  const day = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const lines = rows.map((r) => `${r.label}: the app had ${r.app}${r.by || r.at ? ` (${[r.by, r.at ? day(r.at) : null].filter(Boolean).join(', ')})` : ''}, Shopify has ${r.shopify}`)
  return (
    `Linking took Shopify's counts, which replaced the app's own: ${lines.join('; ')}. ` +
    'Tell the person, naming each, and ask which is right. If the app\'s was, log it again as COUNTED, which writes it to Shopify. Never decide it yourself.'
  )
}
