import { Card, Fold } from '@/app/ui/primitives'
import { waitingList } from '@/lib/restock'
import { DropWaiting, EmailWaiting } from '@/app/ui/restock-list'

/**
 * Shoppers waiting on a sold-out size ("Notify me when it's back" on the
 * product page). A size Shopify shows back in stock says so on its closed
 * line, with the button to email them. Nothing goes without that tap.
 */
export async function RestockCard() {
  // A failure here must never take the Support page down with it.
  const list = await waitingList().catch((e) => { console.error('restock list failed', e); return null })
  if (!list?.groups.length) return null
  const { groups, stockKnown } = list
  const back = groups.filter((g) => (g.stock ?? 0) > 0).length
  return (
    <Card title={`Waiting for a restock (${groups.reduce((n, g) => n + g.people.length, 0)})${back ? ` · ${back} back in stock` : ''}`}>
      {!stockKnown ? <p className="px-4 pt-3 text-xs text-urgent sm:px-5">Shopify didn&apos;t answer, so stock is unknown for now.</p> : null}
      <ul className="divide-y divide-line">
        {groups.map((g) => {
          const label = `${g.productTitle}${g.variantTitle && g.variantTitle !== 'Default Title' ? `, ${g.variantTitle}` : ''}`
          const inStock = (g.stock ?? 0) > 0
          return (
            <li key={g.shopifyVariantId}>
              <Fold
                summary={
                  <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-medium">{label}</span>
                    <span className="text-muted">{g.people.length} waiting</span>
                    {inStock ? <span className="font-medium text-urgent">back in stock ({g.stock})</span> : <span className="text-faint">{g.stock === null ? 'stock unknown' : 'sold out'}</span>}
                  </span>
                }
              >
                <div className="flex flex-col gap-2 px-4 pb-3.5 sm:px-5">
                  {inStock ? <EmailWaiting variantId={g.shopifyVariantId} count={g.people.length} label={label} /> : <p className="text-xs text-muted">The email button shows here once Shopify has this size in stock.</p>}
                  <ul className="flex flex-col gap-1 text-xs">
                    {g.people.map((p) => (
                      <li key={p.id} className="flex items-baseline gap-2">
                        <span className="min-w-0 break-all">{p.email}</span>
                        <span className="text-faint">{new Date(p.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' })}</span>
                        <DropWaiting id={p.id} />
                      </li>
                    ))}
                  </ul>
                </div>
              </Fold>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
