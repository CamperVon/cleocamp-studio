/**
 * What Mouse is told when it calls a tool it does not hold. On 30 Nov 2026 it
 * called "colour_code", which is an action of style_numbers, not a tool, and
 * was told only "not available in this context", so it gave up on Brandon's
 * request. When the name is an action of a tool it does hold, say which. Pure.
 */
export function unknownToolText(name: string, tools: Array<{ name: string; input_schema?: unknown }>): string {
  const owner = tools.find((t) => {
    const props = (t.input_schema as { properties?: Record<string, { enum?: unknown[] }> } | undefined)?.properties ?? {}
    return Object.values(props).some((p) => Array.isArray(p?.enum) && p.enum.includes(name))
  })
  if (owner) return `There is no tool called ${name}. It is an action of ${owner.name}: call ${owner.name} with action "${name}".`
  return 'That tool is not available in this context.'
}
