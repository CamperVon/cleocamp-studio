import { db } from '@/lib/db'

/**
 * Files kept on a purchase order (Brandon, 9 Dec 2026: "then you add the
 * photo to the PO"). Nancy at Deveaux asked for a photo of the pink print
 * with the order for PO 2431, and until now a PO could carry nothing but its
 * lines and notes, so the photo had to travel in a second email that could
 * go missing or arrive without the order.
 *
 * A kept file (lib/files.ts) linked to a PO goes out with it: a JPEG or PNG
 * prints on the PDF under Reference, and every linked file is attached to
 * the PO email as well, at full size, so the vendor can zoom in on a print.
 * A kept link (a Drive folder) has no bytes and is never attached.
 */

/** What react-pdf can draw. WebP and GIF are attached to the email but not printed. */
export const PDF_PHOTO_TYPES = new Set(['image/jpeg', 'image/png'])

/** Total size of the files attached to one PO email. Resend allows 40 MB; a PDF and margin sit on top. */
export const PO_ATTACH_MAX_BYTES = 20 * 1024 * 1024

export type PoFile = { id: string; title: string; filename: string; mediaType: string; data: string; url: string | null }

/** The files linked to this order, oldest first, so they print in the order they were added. */
export async function poFiles(poId: string): Promise<PoFile[]> {
  const links = await db.storedFileLink.findMany({
    where: { kind: 'purchase_order', recordId: poId },
    orderBy: { createdAt: 'asc' },
    select: { file: { select: { id: true, title: true, filename: true, mediaType: true, data: true, url: true } } },
  })
  return links.map((l) => l.file)
}

/** The photos that print on the PDF, each as a data URI react-pdf can draw. Pure. */
export function pdfPhotos(files: PoFile[]): Array<{ title: string; src: string }> {
  return files
    .filter((f) => !f.url && f.data && PDF_PHOTO_TYPES.has(f.mediaType))
    .map((f) => ({ title: f.title, src: `data:${f.mediaType};base64,${f.data}` }))
}

/**
 * What goes on the PO email beside the PDF: every linked file with bytes,
 * under its own filename. Over the size cap nothing is attached and the
 * problem says so, rather than the send failing at Resend half-done. Pure.
 */
export function poEmailAttachments(files: PoFile[], maxBytes = PO_ATTACH_MAX_BYTES): { attachments: Array<{ filename: string; content: Buffer }>; titles: string[] } | { problem: string } {
  const withBytes = files.filter((f) => !f.url && f.data)
  const attachments = withBytes.map((f) => ({ filename: f.filename || `${f.title}`, content: Buffer.from(f.data, 'base64') }))
  const total = attachments.reduce((n, a) => n + a.content.length, 0)
  if (total > maxBytes) {
    return { problem: `The files on this order come to ${(total / 1048576).toFixed(1)} MB, more than the ${Math.round(maxBytes / 1048576)} MB one email can carry. Take one off the order (in Files) and send again.` }
  }
  return { attachments, titles: withBytes.map((f) => f.title) }
}

/**
 * attach_file_to_po's work: put a kept file on an order, or take it off.
 * The file is named by title or id (lib/files.ts pickFile); nothing changes
 * unless exactly one file and the order are found. A kept link has no bytes
 * to send, so it is refused rather than silently left off the email.
 */
export async function attachFileToPo(input: { poNumber: string; file: string; remove?: boolean }) {
  const { pickFile, poNumberOf } = await import('@/lib/files')
  const po = await db.purchaseOrder.findFirst({ where: { poNumber: poNumberOf(input.poNumber) }, select: { id: true, poNumber: true, status: true } })
  if (!po) return { ok: false, error: `No purchase order ${input.poNumber}.` }
  const files = await db.storedFile.findMany({ select: { id: true, title: true, filename: true, mediaType: true, url: true }, orderBy: { title: 'asc' } })
  const got = pickFile(files, { id: input.file })
  const picked = 'file' in got ? got : pickFile(files, { title: input.file })
  if (!('file' in picked)) {
    return {
      ok: false,
      error: picked.candidates.length ? `"${input.file}" matches more than one kept file. Ask which.` : `No kept file is called "${input.file}".`,
      candidates: (picked.candidates.length ? picked.candidates : files).slice(0, 15).map((f) => f.title),
    }
  }
  const f = picked.file
  if (input.remove) {
    const r = await db.storedFileLink.deleteMany({ where: { fileId: f.id, kind: 'purchase_order', recordId: po.id } })
    return { ok: true, removed: r.count > 0, tellTheUser: r.count ? `Took "${f.title}" off PO ${po.poNumber}. It is still in Files.` : `"${f.title}" was not on PO ${po.poNumber}.` }
  }
  if (f.url) return { ok: false, error: `"${f.title}" is a link, not a file, so there is nothing to send with the order. Put the link in the PO notes if the vendor should have it.` }
  await db.storedFileLink.upsert({
    where: { fileId_kind_recordId: { fileId: f.id, kind: 'purchase_order', recordId: po.id } },
    create: { fileId: f.id, kind: 'purchase_order', recordId: po.id },
    update: {},
  })
  return {
    ok: true,
    tellTheUser: attachedSentence(po.poNumber, f.title, PDF_PHOTO_TYPES.has(f.mediaType), po.status !== 'DRAFT'),
  }
}

/** What to tell the person once a file is on an order. Pure. */
export function attachedSentence(poNumber: string, title: string, prints: boolean, alreadySent: boolean): string {
  return `"${title}" is on PO ${poNumber}. ` +
    (prints ? 'It prints on the PDF under Reference and goes with the PO email.' : 'It goes with the PO email (only JPEG and PNG photos print on the PDF).') +
    (alreadySent ? ' The vendor already has this order without it: offer to send it again.' : '')
}
