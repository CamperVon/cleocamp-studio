import { Page, Card, Fold } from '@/app/ui/primitives'
import { WHATS_NEW, byDay, updateAnchor, type Update } from '@/lib/whats-new'

/**
 * What's new: every change the team has been told about, in full. The Daily
 * Cheese lists each one once as a few-word title and links here (Brandon,
 * 10 Dec 2026: the full paragraphs at the bottom of the email were "a mess").
 * The last month is open, older changes fold under the month.
 */

const PAGES: Record<string, string> = {
  '/': 'Home', '/chat': 'Chat', '/components': 'Components', '/connector': 'Claude Connector',
  '/customers': 'Customers', '/drive': 'Drive', '/files': 'Files', '/items': 'To-dos',
  '/manual': 'Mouse Manual', '/muse': 'Muse', '/whats-new': "What's New", '/products': 'Products', '/purchase-orders': 'Purchase Orders',
  '/style-numbers': 'Style Numbers', '/stylists': 'Stylists', '/support': 'Support', '/wholesale': 'Wholesale',
}

const dayLabel = (on: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
  .format(new Date(`${on}T12:00:00Z`))
const monthLabel = (on: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' })
  .format(new Date(`${on}T12:00:00Z`))

function One({ u }: { u: Update }) {
  return (
    <div id={updateAnchor(u)} className="scroll-mt-20 px-4 py-3 target:bg-sunk sm:px-5">
      <div className="font-medium text-ink">{u.title}</div>
      <p className="mt-1 text-sm leading-relaxed text-muted">{u.text}</p>
      {u.path ? <a href={u.path} className="mt-1 inline-block text-xs text-accent underline">Open {PAGES[u.path] ?? u.path}</a> : null}
    </div>
  )
}

export default function WhatsNew() {
  const days = byDay(WHATS_NEW)
  // A month back from the newest change, so the page never opens empty.
  const cut = new Date(`${days[0]?.on ?? '2026-01-01'}T12:00:00Z`)
  cut.setUTCDate(cut.getUTCDate() - 31)
  const recent = days.filter((d) => new Date(`${d.on}T12:00:00Z`) >= cut)
  const older = days.filter((d) => !recent.includes(d))
  const months = [...new Set(older.map((d) => monthLabel(d.on)))]

  return (
    <Page title="What's New" lede="Every change to the app, newest first. The Daily Cheese lists each one once, the morning after it goes live.">
      {recent.map((d) => (
        <Card key={d.on} title={dayLabel(d.on)}>
          <div className="divide-y divide-line">{d.items.map((u) => <One key={updateAnchor(u)} u={u} />)}</div>
        </Card>
      ))}
      {months.length ? (
        <Card title="Earlier">
          <div className="divide-y divide-line">
            {months.map((m) => {
              const items = older.filter((d) => monthLabel(d.on) === m).flatMap((d) => d.items)
              return (
                <Fold key={m} summary={<span className="font-medium">{m} <span className="text-faint">({items.length})</span></span>}>
                  <div className="divide-y divide-line border-t border-line">{items.map((u) => <One key={updateAnchor(u)} u={u} />)}</div>
                </Fold>
              )
            })}
          </div>
        </Card>
      ) : null}
    </Page>
  )
}
