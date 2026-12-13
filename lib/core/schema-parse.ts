/**
 * Reads prisma/schema.prisma into a data dictionary: every model, its fields,
 * their types and the `///` comments written above them. Pure (text in,
 * object out), so the dictionary an agent sees is built from the same file
 * the database is, and a test can tell when the committed copy is stale.
 *
 * Deliberately small: it understands the shapes this schema uses (one field
 * per line, `///` doc comments, `//` trailing comments, enums, @id, @default,
 * @unique, @updatedAt, @relation). It is not a general Prisma parser.
 */

export type DictField = {
  name: string
  /** Scalar type (String, Int, DateTime, Decimal, Boolean, Json, BigInt), an enum's name, or a model's name. */
  type: string
  kind: 'scalar' | 'enum' | 'relation'
  optional: boolean
  list: boolean
  id?: true
  unique?: true
  hasDefault?: true
  /** The model this field points at, for relation fields. */
  relationTo?: string
  /** Foreign-key fields behind a relation field. */
  relationFields?: string[]
  doc?: string
}

export type DictModel = { name: string; doc?: string; idField: string; fields: DictField[] }
export type DictEnum = { name: string; doc?: string; values: string[] }
export type Dictionary = { models: DictModel[]; enums: DictEnum[] }

const SCALARS = new Set(['String', 'Int', 'BigInt', 'Float', 'Decimal', 'Boolean', 'DateTime', 'Json', 'Bytes'])

function takeDoc(lines: string[]): string | undefined {
  const t = lines.map((l) => l.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
  lines.length = 0
  return t || undefined
}

export function parseSchema(text: string): Dictionary {
  const rows = text.split('\n')
  const enumNames = new Set<string>()
  for (const r of rows) {
    const m = /^enum\s+(\w+)\s*\{/.exec(r)
    if (m) enumNames.add(m[1])
  }
  const models: DictModel[] = []
  const enums: DictEnum[] = []
  const doc: string[] = []
  let current: { kind: 'model'; m: DictModel } | { kind: 'enum'; e: DictEnum } | null = null
  for (const raw of rows) {
    const line = raw.trim()
    if (line.startsWith('///')) { doc.push(line.slice(3)); continue }
    if (!current) {
      const m = /^model\s+(\w+)\s*\{/.exec(line)
      const e = /^enum\s+(\w+)\s*\{/.exec(line)
      if (m) current = { kind: 'model', m: { name: m[1], doc: takeDoc(doc), idField: '', fields: [] } }
      else if (e) current = { kind: 'enum', e: { name: e[1], doc: takeDoc(doc), values: [] } }
      else if (line && !line.startsWith('//')) doc.length = 0
      continue
    }
    if (line === '}') {
      if (current.kind === 'model') models.push(current.m)
      else enums.push(current.e)
      current = null
      doc.length = 0
      continue
    }
    if (!line || line.startsWith('//')) continue
    if (current.kind === 'enum') {
      const v = /^(\w+)/.exec(line)
      if (v) current.e.values.push(v[1])
      doc.length = 0
      continue
    }
    if (line.startsWith('@@')) {
      const id = /^@@id\(\[(\w+)/.exec(line)
      if (id && !current.m.idField) current.m.idField = id[1]
      doc.length = 0
      continue
    }
    const f = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(line)
    if (!f) { doc.length = 0; continue }
    const [, name, type, list, optional, rest0] = f
    const cut = rest0.indexOf('//')
    const rest = cut >= 0 ? rest0.slice(0, cut) : rest0
    const trailing = cut >= 0 ? rest0.slice(cut + 2).trim() : ''
    const field: DictField = {
      name,
      type,
      kind: SCALARS.has(type) ? 'scalar' : enumNames.has(type) ? 'enum' : 'relation',
      optional: !!optional,
      list: !!list,
    }
    if (/@id\b/.test(rest)) { field.id = true; current.m.idField = name }
    if (/@unique\b/.test(rest)) field.unique = true
    if (/@default\(/.test(rest) || /@updatedAt\b/.test(rest)) field.hasDefault = true
    if (field.kind === 'relation') {
      field.relationTo = type
      const fk = /fields:\s*\[([^\]]*)\]/.exec(rest)
      if (fk) field.relationFields = fk[1].split(',').map((s) => s.trim()).filter(Boolean)
    }
    const d = [takeDoc(doc), trailing].filter(Boolean).join(' ')
    if (d) field.doc = d
    current.m.fields.push(field)
  }
  return { models, enums }
}
