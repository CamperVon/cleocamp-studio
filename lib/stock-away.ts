/**
 * Does an open question or todo track stock that still has to come off?
 *
 * On 7 Dec 2026 Cleo told Mouse 14 Tutus were going to the NYC pop-up "in a
 * suitcase". Mouse could not log it yet and opened a question to track it.
 * The next day it closed that question with "stock needs no further
 * changes", nothing was taken off, and the 14 stayed on sale online for a
 * week. resolve_item now refuses to close an item like this until a stock
 * entry has been logged since it was raised, or Mouse says why none is
 * needed. Kept loose on purpose, like asksForFiguresToBeRecorded: a false
 * positive costs one sentence of explanation, a false negative is a week of
 * selling goods that are not here. Pure.
 */
export function tracksStockLeaving(text: string): boolean {
  const leaving = /\b(pop[- ]?ups?|nyc|new york|suitcase|consign\w*|trunk show|went to|going to|taken? (?:them |it )?(?:off|out)|come off|comes off|came off|remove[ds]? from stock|left at|still at)\b/i
  const stock = /\b(stock|inventory|count(?:ed)?|pieces|pcs|units|tutus?|sweaters?|tees?|dress(?:es)?|skirts?|shopify)\b/i
  return leaving.test(text) && stock.test(text)
}
