import type { Db } from '@/lib/core/read'
import { LOOKUPS, MOUSE_EXPOSURE } from '@/lib/core/mouse-ops'
import { checkToolInput, mouseToolDefs, WriteError, type ToolRunner } from '@/lib/core/write'

/**
 * Mouse's look-up tools for an outside client (15 Dec 2026): the same code a
 * chat turn runs to search Shopify, work out a reorder, read a kept file or an
 * email. They change nothing (tests/tool-kinds.test.ts holds them to that).
 * Each needs every scope lib/core/mouse-ops.ts lists for it, since some reach
 * customers' orders, email or chats that the plain `read` scope never shows.
 */

const runLookupTool: ToolRunner = async (tool, input) => {
  const { TOOLS } = await import('@/lib/mouse/tools')
  return TOOLS[tool].run(input, {})
}

export async function listLookups(scopes?: readonly string[]) {
  const defs = await mouseToolDefs(LOOKUPS)
  return LOOKUPS.map((name) => {
    const e = MOUSE_EXPOSURE[name] as { scopes: string[] }
    return {
      name, scopes: e.scopes, description: defs[name]?.description ?? '', input_schema: defs[name]?.input_schema ?? null,
      ...(scopes ? { allowed: e.scopes.every((s) => scopes.includes(s)) } : {}),
    }
  })
}

export async function runLookup(
  deps: { db?: Db; runTool?: ToolRunner },
  scopes: readonly string[],
  name: string,
  raw: unknown,
): Promise<{ lookup: string; result: unknown }> {
  const e = MOUSE_EXPOSURE[name]
  if (!e || e.as !== 'lookup') throw new WriteError(404, 'unknown_lookup', `No look-up "${name}". Look-ups: ${LOOKUPS.join(', ')}.`)
  const missing = e.scopes.filter((s) => !scopes.includes(s))
  if (missing.length) throw new WriteError(403, 'scope', `${name} needs the ${missing.map((s) => `"${s}"`).join(' and ')} scope, which this key does not have.`)
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const defs = await mouseToolDefs([name])
  const bad = checkToolInput(defs[name].input_schema, input)
  if (bad) throw new WriteError(400, 'invalid_input', `${name}: ${bad}`)
  const result = await (deps.runTool ?? runLookupTool)(name, input, null)
  return { lookup: name, result }
}
