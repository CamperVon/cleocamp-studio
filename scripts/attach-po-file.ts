/**
 * Keep a file from disk and put it on a purchase order, for a maintainer
 * working from a terminal (the app does the same with "+ Add a file" on the
 * PO page, and Mouse with keep_file or attach_file_to_po).
 *
 *   npx tsx scripts/attach-po-file.ts <poNumber> <path to file> "<title>"
 *
 * A JPEG or PNG prints on the PO's PDF under Reference; every file on the
 * order goes with the PO email. Writes one StoredFile and one link, nothing
 * else, and sends nothing.
 */
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { db } from '@/lib/db'
import { keepFile } from '@/lib/files'

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.pdf': 'application/pdf', '.webp': 'image/webp' }

async function main() {
  const [poNumber, file, title] = process.argv.slice(2)
  if (!poNumber || !file || !title) throw new Error('Usage: npx tsx scripts/attach-po-file.ts <poNumber> <file> "<title>"')
  const mediaType = TYPES[path.extname(file).toLowerCase()]
  if (!mediaType) throw new Error(`Not a type that can be kept: ${path.extname(file)}`)
  const r = await keepFile({
    title, filename: path.basename(file), mediaType,
    base64: readFileSync(file).toString('base64'),
    links: [{ kind: 'purchase_order', recordId: poNumber }],
  })
  if (!r.ok) throw new Error(r.error)
  const po = await db.purchaseOrder.findFirst({ where: { poNumber: poNumber.replace(/^PO\s*/i, '') }, select: { id: true } })
  const linked = po ? await db.storedFileLink.count({ where: { fileId: r.id, kind: 'purchase_order', recordId: po.id } }) : 0
  console.log(linked === 1 ? `Kept "${title}" (${r.id}) on PO ${poNumber}.` : `Kept "${title}" (${r.id}) but the link to PO ${poNumber} is missing.`)
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1 }).finally(() => db.$disconnect())
