/**
 * Writes lib/core/dictionary.generated.json from prisma/schema.prisma: the
 * data dictionary /api/v1/schema and the describe_schema tool serve. Run it
 * after any schema change (tests/core-dictionary.test.ts fails until you do).
 *
 *   npx tsx scripts/gen-dictionary.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSchema } from '../lib/core/schema-parse'

const root = process.cwd()
const dict = parseSchema(readFileSync(join(root, 'prisma', 'schema.prisma'), 'utf8'))
writeFileSync(join(root, 'lib', 'core', 'dictionary.generated.json'), JSON.stringify(dict, null, 1) + '\n')
console.log(`${dict.models.length} models, ${dict.enums.length} enums`)
