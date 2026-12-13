import { poAmounts, poLineAmount, poMoney, poUnitTotals, sortPoLines } from '@/lib/po'
import { notFound } from 'next/navigation'
import { PdfButton } from './pdf-button'
import { db } from '@/lib/db'
import { asSkuDisplayMode, lineLabel, lineView } from '@/lib/po-snapshot'
import { patternLine } from '@/lib/patterns'
import { asDocLanguage, confirmSentence, formatDate, label, type DocLanguage } from '@/lib/po-strings'
import { pdfPhotos, poFiles } from '@/lib/po-files'
import { AddFileTo } from '@/app/(main)/files/file-controls'

export const dynamic = 'force-dynamic'

/**
 * The purchase order document, rendered from the database.
 *
 * Same design as the PDFs sent to RichLine on 1 September — Cleo wordmark,
 * three address blocks, line items carrying the vendor's own style number, and
 * notes that say what needs confirming. Print to PDF from the browser; that
 * keeps one template rather than a script and a page drifting apart.
 */

export default async function PurchaseOrderDoc({
  params,
}: {
  params: Promise<{ poNumber: string }>
}) {
  const { poNumber } = await params
  // By number, or by id: a file's link to an order keeps the id (lib/files.ts recordHref).
  const po = await db.purchaseOrder.findFirst({
    where: { OR: [{ poNumber }, { id: poNumber }] },
    include: {
      vendor: true, forProduct: true,
      lines: { orderBy: { id: 'asc' }, include: { component: true, pattern: true, productVariant: { include: { product: { include: { style: { include: { patterns: true } } } }, colorway: true } } } },
    },
  })
  if (!po) notFound()
  // Photos kept on the order print under Reference, as on the PDF (lib/po-files.ts).
  const kept = await poFiles(po.id)
  const photos = pdfPhotos(kept)
  po.lines = sortPoLines(po.lines)
  // A colour not on Shopify still shows a photo (lib/variant-photos.ts).
  await (await import('@/lib/variant-photos')).fillPhotos(db, po.lines)

  const lang: DocLanguage = asDocLanguage(po.language)
  const t = (k: Parameters<typeof label>[1]) => label(lang, k)
  const total = poAmounts(po.lines)
  const unitTotals = poUnitTotals(po.lines)
  const date = formatDate(lang, po.orderedAt ?? po.createdAt)

  // Content, not layout — editable by anyone talking to Studio Mouse. See
  // DocumentDefaults in schema.prisma for why this stopped being hardcoded.
  const defaults = await db.documentDefaults.findUnique({ where: { id: 'singleton' } })
  const billTo = (defaults?.billToLines ?? '').split('\n').filter(Boolean)
  // The one standing sentence a vendor acts on. Spanish is a stored
  // sentence, not a translation made at render time — see lib/po-strings.ts
  // on why chrome translates and content does not.
  const confirmLine = confirmSentence(lang, defaults?.confirmLine ?? '', {
    es: defaults?.confirmLineEs,
    it: defaults?.confirmLineIt,
  })
  const contactLines = (po.contactLines ?? defaults?.contactLines ?? '').split('\n').filter(Boolean)
  // A sent order's variant lines read what they said when it was sent; a
  // draft reads them live, in this display mode. See lib/po-snapshot.ts.
  const skuMode = asSkuDisplayMode(defaults?.skuDisplayMode)

  // Brandon, 4 Sept 2026: "notes at the end of pdf should only be notes i
  // sent, not an endless list of things SM puts there." A generic per-line
  // "please confirm pricing" made sense for a handful of fabric lines with
  // different prices; on an 18-line uniform-price cut-and-sew order it was
  // the same sentence eighteen times, drowning the one real note. Notes is
  // now exactly what was actually written — nothing synthesized. Payment
  // terms is a real fact still worth printing, so it moved to the header,
  // its own line, not folded into "notes".
  const notes: string[] = po.notes ? [po.notes] : []

  // The same rule as the PDF: a bilingual document carries the ORDER twice,
  // not only its labels. Whatever is in the *Alt columns, never a translation
  // made here — see lib/po-strings.ts.
  const bilingual = lang === 'en_es' || lang === 'en_it'
  const pair = (main: string | null | undefined, alt: string | null | undefined) =>
    bilingual && alt && alt.trim() && alt.trim() !== (main ?? '').trim() ? alt.trim() : null

  return (
    <main className="mx-auto max-w-[8.5in] bg-white px-10 py-12 font-serif text-[11pt] leading-relaxed text-[#14181A] print:px-0 print:py-0">
      <style>{`@page { size: letter; margin: 0.85in 0.8in; } @media print { .no-print { display: none } }`}</style>

      <div className="flex items-start justify-between gap-8">
        <div>
          <div className="font-serif text-[22pt] italic tracking-[0.14em]">Cleo</div>
          <div className="mt-1.5 text-[8.5pt] uppercase tracking-[0.09em] text-[#6A736F]">
            Cleo Couture LLC
          </div>
        </div>
        <div className="max-w-[58%] text-right">
          <div className="text-[14pt] tracking-[0.08em]">{t('purchaseOrder')}</div>
          <div className="mt-2 tabular-nums">
            <span className="text-[#6A736F]">{t('no')} </span>{po.poNumber}
          </div>
          {po.forProduct ? (
            <div><span className="text-[#6A736F]">{t('for')} </span>{po.forProduct.name}</div>
          ) : null}
          <div><span className="text-[#6A736F]">{t('date')} </span>{date}</div>
          {po.expectedAt ? (
            <div>
              <span className="text-[#6A736F]">{t('expected')} </span>
              {formatDate(lang, po.expectedAt, 'UTC')}
            </div>
          ) : null}
          {po.paymentTerms ? (
            <>
              <div><span className="text-[#6A736F]">{t('terms')} </span>{po.paymentTerms}</div>
              {pair(po.paymentTerms, po.paymentTermsAlt) ? (
                <div className="text-[#6A736F]">{pair(po.paymentTerms, po.paymentTermsAlt)}</div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <hr className="my-5 border-t border-[#14181A]" />

      <div className="flex justify-between gap-7">
        {[
          // The registered name, not Cleo's own name for them — this goes
          // to the vendor, and "Antonio's" means nothing on Antonio's own
          // letterhead. legalName is exactly what a formal document needs;
          // fall back to name only if it was never given one.
          [t('vendor'), [po.vendor.legalName ?? po.vendor.name, po.vendor.contactName ? `${t('attn')} ${po.vendor.contactName}` : '', po.vendor.address ?? '']],
          // Brandon, 4 Sept 2026: "Deliver to" read as confusing when it's
          // the same address as the vendor block — a cut-and-sew order's
          // finished goods often go right back to the maker's own address,
          // and the two side by side looked like a mistake, not a fact.
          // Brandon, 13 Dec 2026: the bare "Address" that replaced it
          // confused vendors too, so it reads "Address for delivery".
          [t('address'), (po.deliverTo ?? '').split('\n')],
          [t('billTo'), billTo],
        ].map(([label, lines]) => (
          <div key={label as string} className="flex-1">
            <h2 className="mb-1.5 font-sans text-[8.5pt] uppercase tracking-[0.11em] text-[#6A736F]">
              {label as string}
            </h2>
            {(lines as string[]).filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}
          </div>
        ))}
      </div>

      <table className="mt-7 w-full border-collapse">
        <thead>
          <tr className="border-b border-[#14181A] text-left font-sans text-[8pt] uppercase tracking-[0.09em] text-[#6A736F]">
            <th className="w-1/2 pb-1.5 pr-2 font-normal">{t('item')}</th>
            <th className="pb-1.5 pr-2 text-right font-normal">{t('qty')}</th>
            <th className="pb-1.5 pr-2 text-right font-normal">{t('unit')}</th>
            <th className="pb-1.5 pr-2 text-right font-normal">{t('price')}</th>
            <th className="pb-1.5 text-right font-normal">{t('amount')}</th>
          </tr>
        </thead>
        <tbody>
          {po.lines.map((l) => (
            <tr key={l.id} className="border-b border-[#DEDFDB] align-top">
              <td className="py-2.5 pr-2">
                {l.component ? (
                  <>
                    <div>
                      {l.component.vendorSku ? `${t('style')} ${l.component.vendorSku} — ` : ''}
                      {l.component.vendorDescription || l.component.name}
                    </div>
                    {l.component.spec ? (
                      <div className="text-[9.5pt] text-[#5C6663]">{l.component.spec}</div>
                    ) : null}
                  </>
                ) : !l.productVariant ? (
                  // A line for something the catalogue does not hold yet — a
                  // colour nobody has dyed, a sample size. Its own text is the
                  // whole label. See lib/po.ts:poLineLabel.
                  <div>
                    <div>{l.description}</div>
                    {pair(l.description, l.descriptionAlt) ? (
                      <div className="text-[#6A736F]">{pair(l.description, l.descriptionAlt)}</div>
                    ) : null}
                  </div>
                ) : (() => {
                  const view = lineView(l, skuMode, { cutAndSew: po.vendor.role === 'MANUFACTURER' })!
                  return (
                    <div className="flex items-start gap-2.5">
                      {view.imageUrl ? (
                        // Plain img, not next/image — this page is rendered to a
                        // PDF (screenshot or print), where next/image's runtime
                        // optimisation endpoint has nothing to serve from.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={view.imageUrl}
                          alt=""
                          className="h-9 w-9 shrink-0 rounded object-cover"
                        />
                      ) : null}
                      {/* Its own wording, when set, replaces the built name (lib/po.ts:poLineLabel). */}
                      <div>
                        <div>{l.description?.trim() || lineLabel(view, t('style'))}</div>
                        {l.description?.trim() && pair(l.description, l.descriptionAlt) ? (
                          <div className="text-[#6A736F]">{pair(l.description, l.descriptionAlt)}</div>
                        ) : null}
                        {/* The pattern it is cut from (lib/patterns.ts); none on a line sent before patterns existed. */}
                        {view.pattern ? <div className="text-[#6A736F]">{patternLine(view.pattern, t('pattern'))}</div> : null}
                        {/* A draft only: the PDF is drawn after this is settled, so the vendor never sees it. */}
                        {po.status === 'DRAFT' && view.patternToPick ? (
                          <div className="text-[#B3261E] print:hidden">{t('pattern')}: not picked yet. {view.patternToPick}</div>
                        ) : null}
                      </div>
                    </div>
                  )
                })()}
              </td>
              <td className="py-2.5 pr-2 text-right tabular-nums">{Number(l.qtyOrdered).toLocaleString()}</td>
              <td className="py-2.5 pr-2 text-right">
                {l.unit}
                {pair(l.unit, l.unitAlt) ? ` / ${pair(l.unit, l.unitAlt)}` : ''}
              </td>
              <td className="py-2.5 pr-2 text-right tabular-nums">{l.unitCostCents !== null ? poMoney(l.unitCostCents, po.currency) : '—'}</td>
              <td className="py-2.5 text-right tabular-nums">
                {l.unitCostCents === null ? '—' : poMoney(poLineAmount(Number(l.qtyOrdered), l.unitCostCents)!, po.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ml-auto mt-3.5 w-[250px]">
        {unitTotals.map((u, i) => (
          <div key={i} className="flex justify-between border-t border-[#DEDFDB] pt-2 text-[10.5pt] text-[#5C6663]">
            <span>{t('totalUnits')}</span>
            <span className="tabular-nums">{u.qty.toLocaleString()} {u.unit}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-[#14181A] pt-2 text-[12.5pt]">
          <span>{t(total.incomplete ? 'knownSubtotal' : 'total')}</span>
          <span className="tabular-nums">{poMoney(total.knownCents, po.currency)}</span>
        </div>
      </div>

      {notes.length ? (
        <div className="mt-8 border-t border-[#DEDFDB] pt-3.5 text-[9.5pt] text-[#5C6663]">
          <h2 className="mb-1.5 font-sans text-[8.5pt] uppercase tracking-[0.11em] text-[#6A736F]">{t('notes')}</h2>
          <ul className="list-disc pl-5">
            {notes.map((n, i) => <li key={i} className="mb-1">{n}</li>)}
            {bilingual && po.notesAlt ? <li className="mb-1 text-[#6A736F]">{po.notesAlt}</li> : null}
          </ul>
        </div>
      ) : null}

      {photos.length ? (
        <div className="mt-6 border-t border-[#DEDFDB] pt-3.5">
          <h2 className="mb-1.5 font-sans text-[8.5pt] uppercase tracking-[0.11em] text-[#6A736F]">{t('reference')}</h2>
          <div className="flex flex-wrap gap-4">
            {photos.map((p, i) => (
              <figure key={i} className="w-[240px] break-inside-avoid">
                {/* eslint-disable-next-line @next/next/no-img-element -- a stored data URI */}
                <img src={p.src} alt={p.title} className="max-h-[340px] w-full object-contain" />
                <figcaption className="mt-1 text-[8pt] text-[#6A736F]">{p.title}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-7 text-[9pt] text-[#8B9491]">
        {confirmLine.split('\n').filter(Boolean).map((l, i) => <span key={i}>{l}<br /></span>)}
        {contactLines.map((l, i) => <span key={i}>{l}<br /></span>)}
      </div>

      <div className="no-print mt-10 flex flex-wrap items-start gap-5 border-t border-[#DEDFDB] pt-4 text-[9pt] text-[#8B9491]">
        <PdfButton path={`/po/${po.poNumber}/pdf`} name={`PO-${po.poNumber}`} />
        <span>or print this page from your browser.</span>
      </div>
      {/* Files that go out with the order: photos print above, and every one
          is attached to the PO email (lib/po-files.ts). */}
      <div className="no-print mt-4 text-[9pt] text-[#8B9491]">
        {kept.length ? <p className="mb-1">Goes with this order: {kept.map((f) => f.title).join(', ')}</p> : null}
        <AddFileTo kind="purchase_order" recordId={po.id} />
      </div>
    </main>
  )
}
