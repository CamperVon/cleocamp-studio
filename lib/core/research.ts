import type { Db } from '@/lib/core/read'
import { ourCosts, settleTeamAnswers, taskForMuse } from '@/lib/muse'

/**
 * Research tasks, read by an outside client (Brandon, 13 Dec 2026: "bring
 * research-task parity into the same platform-agnostic service layer").
 * Mouse hands a task to a researcher with `hand_to_muse`; the researcher
 * reads it here, asks questions and posts its report through the write
 * operations `ask_research_question` and `post_research_report`
 * (lib/core/write.ts), and reads the task back to check what landed.
 *
 * Reading a task is what "picking it up" means, as it always was: the first
 * read stamps pickedUpAt, and answers the team has since given are filled in.
 * Those are the only changes a read makes.
 */

export const REPORT_FILE_KIND = 'research-report'

export const RESEARCH_STATUSES = ['open', 'reported', 'all'] as const

export class ResearchError extends Error {
  constructor(public status: 400 | 404, public code: string, message: string) { super(message) }
}

/** The tasks waiting on a researcher (open), reported ones, or both. */
export async function listResearchTasks(db: Db, status = 'open') {
  const s = status.toLowerCase()
  const where = s === 'all' ? { status: { in: ['OPEN', 'REPORTED'] } } : s === 'reported' ? { status: 'REPORTED' } : { status: 'OPEN' }
  const tasks = await db.researchTask.findMany({
    where, orderBy: { createdAt: 'asc' }, take: 50,
    select: { id: true, number: true, title: true, status: true, createdAt: true, reportedAt: true, version: true, questions: { select: { status: true } } },
  })
  return {
    tasks: tasks.map((t) => ({
      id: t.id, number: t.number, title: t.title, status: t.status.toLowerCase(), createdAt: t.createdAt.toISOString(),
      reported: !!t.reportedAt, questions: t.questions.length, pendingQuestions: t.questions.filter((q) => q.status !== 'ANSWERED').length,
      version: t.version,
    })),
  }
}

/** Every file id that belongs to a task: what was sent with it, and what came back in its report. */
async function taskFileIds(db: Db, t: { id: string; fileIds: string[]; reportFileId: string | null }) {
  const links = await db.storedFileLink.findMany({ where: { kind: REPORT_FILE_KIND, recordId: t.id }, orderBy: { createdAt: 'asc' }, select: { fileId: true } })
  return { sent: t.fileIds, reportPdf: t.reportFileId, attachments: links.map((l) => l.fileId) }
}

/** One task: brief, files, what we pay now, questions so far, and the report as stored. */
export async function getResearchTask(db: Db, id: string, origin: string) {
  const found = await db.researchTask.findUnique({ where: { id }, include: { questions: { orderBy: { createdAt: 'asc' } } } })
  if (!found || found.status === 'CANCELLED') throw new ResearchError(404, 'not_found', 'No such research task.')
  const t = await settleTeamAnswers(found)
  if (!t.pickedUpAt) await db.researchTask.update({ where: { id }, data: { pickedUpAt: new Date() } })
  const ids = await taskFileIds(db, t)
  const all = [...ids.sent, ...(ids.reportPdf ? [ids.reportPdf] : []), ...ids.attachments]
  const [files, costs, now] = await Promise.all([
    all.length ? db.storedFile.findMany({ where: { id: { in: all } }, select: { id: true, title: true, mediaType: true, sizeBytes: true } }) : [],
    ourCosts(t.records),
    db.researchTask.findUniqueOrThrow({ where: { id }, select: { version: true } }),
  ])
  const byId = new Map(files.map((f) => [f.id, f]))
  const view = taskForMuse(t, ids.sent.map((f) => byId.get(f)).filter((f) => !!f), origin, costs)
  const fileView = (fid: string) => {
    const f = byId.get(fid)
    return f ? { id: f.id, title: f.title, mediaType: f.mediaType, sizeBytes: f.sizeBytes, url: `${origin}/api/v1/research/${t.id}/files/${f.id}` } : null
  }
  return {
    ...view,
    // Send this as expected_version when posting or replacing the report.
    version: now.version,
    report: t.reportedAt ? {
      reportedAt: t.reportedAt.toISOString(), summary: t.summary, report: t.report,
      sources: Array.isArray(t.sources) ? t.sources : [], comparisons: Array.isArray(t.comparisons) ? t.comparisons : [],
      pdf: ids.reportPdf ? fileView(ids.reportPdf) : null,
      attachments: ids.attachments.map(fileView).filter((f) => !!f),
    } : null,
  }
}

/** A file on a task, and only a file on that task: never anything else in Files. */
export async function researchFile(db: Db, id: string, fileId: string) {
  const t = await db.researchTask.findUnique({ where: { id }, select: { id: true, fileIds: true, reportFileId: true, status: true } })
  if (!t || t.status === 'CANCELLED') throw new ResearchError(404, 'not_found', 'No such file on this task.')
  const ids = await taskFileIds(db, t)
  if (![...ids.sent, ids.reportPdf, ...ids.attachments].includes(fileId)) throw new ResearchError(404, 'not_found', 'No such file on this task.')
  const f = await db.storedFile.findUnique({ where: { id: fileId }, select: { id: true, title: true, filename: true, mediaType: true, sizeBytes: true, data: true } })
  if (!f) throw new ResearchError(404, 'not_found', 'No such file on this task.')
  return f
}
