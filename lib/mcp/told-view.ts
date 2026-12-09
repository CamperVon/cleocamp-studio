/**
 * What the "Claude told Mouse" list on the Claude Connector page shows
 * (9 Dec 2026). Brandon, reading Mouse's warning about the dye lots: "there's
 * no place on this page to respond to items. also we don't need to be keeping
 * items here that are months old."
 *
 * Only the last SHOWN_DAYS are listed, in the order they were said; older are
 * counted, not shown. Nothing is deleted: the conversation stays whole for
 * Mouse, which is what makes a reply from the page land in context. Pure.
 */
export const SHOWN_DAYS = 14

export type ToldMessage = { id: string; role: string; content: string; createdAt: Date }

export function recentTold<T extends ToldMessage>(messages: T[], now: Date, days = SHOWN_DAYS): { shown: T[]; hidden: number } {
  const since = now.getTime() - days * 864e5
  const shown = messages.filter((m) => m.createdAt.getTime() >= since)
  return { shown, hidden: messages.length - shown.length }
}

/** The start of a Mouse message, quoted on a reply so Mouse knows which item it answers. */
export function replyQuote(content: string, max = 140): string {
  const flat = content.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max).replace(/\s+\S*$/, '')}…`
}
