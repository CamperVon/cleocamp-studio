import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { EXTERNAL_SIGN_OFF, TEAM_SIGN_OFF } from '../lib/sign-off'

test('outside mail signs as the studio, team mail as Mouse', () => {
  assert.equal(EXTERNAL_SIGN_OFF, '— Cleo Studio')
  assert.equal(TEAM_SIGN_OFF, '— Studio Mouse')
})

test('a purchase order email and the send_email instruction sign as the studio', () => {
  const tools = readFileSync(new URL('../lib/mouse/tools.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(tools, /— Studio Mouse\\nmouse@send/, 'the PO covering email no longer signs as Mouse')
  assert.match(tools, /\$\{EXTERNAL_SIGN_OFF\}\\nmouse@send\.cleocamp\.com/)
  assert.match(tools, /Sign off as "— Cleo Studio" to anyone outside the team/)
})
