import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dyeCost, safeMaxTees, lotAdvice, dyeRunPlan, isGarmentDyed, lotWeight } from '../lib/dye-lots'

test('the price sheet, tier by tier, and per lb from 100 lb', () => {
  assert.equal(dyeCost(9.7).cents, 7500)
  assert.equal(dyeCost(10.3).cents, 15000)
  assert.equal(dyeCost(29).cents, 20000)
  assert.equal(dyeCost(34).cents, 25000)
  assert.equal(dyeCost(60).cents, 35000)
  assert.equal(dyeCost(99).cents, 45000)
  assert.equal(dyeCost(224).cents, 100800, 'invoice 5165: 224 lb White at $4.50 = $1,008')
})

test('safe tops keep 3% under each line at 0.27 lb a tee', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((t) => safeMaxTees(t)), [35, 71, 107, 179, 251, 359])
  for (const t of [0, 1, 2, 3, 4, 5]) assert.ok(lotWeight(safeMaxTees(t)) <= [10, 20, 30, 50, 70, 100][t] * 0.97)
})

test('Sunshine at 9.7 lb and Shell at 29 lb are flagged as sitting on a line', () => {
  const sun = lotAdvice({ colour: 'Sunshine', tees: 36, perWeek: 2, atLanding: 100 })
  assert.match(sun.risk!, /10 lb line/)
  assert.equal(sun.suggestion!.tees, 35)
  const shell = lotAdvice({ colour: 'Shell', tees: 108, perWeek: 1, atLanding: 50 })
  assert.match(shell.risk!, /30 lb line/)
  assert.equal(shell.suggestion!.tees, 107)
})

test('a slow colour just over a line is pulled down to the tier below', () => {
  const pink = lotAdvice({ colour: 'Hot Pink', tees: 40, perWeek: 1, atLanding: 200 })
  assert.equal(pink.tier, '11-20 lb $150')
  assert.equal(pink.suggestion!.tees, 35)
  assert.match(pink.suggestion!.why, /Pull down to 35/)
  const unknown = lotAdvice({ colour: 'Ruby Red', tees: 40, perWeek: null })
  assert.match(unknown.suggestion!.why, /No steady sales/)
})

test('a steady colour is filled to the top of its tier, never past it', () => {
  const splish = lotAdvice({ colour: 'Splish', tees: 60, perWeek: 5, atLanding: 10 })
  assert.equal(splish.suggestion!.tees, 71)
  assert.match(splish.suggestion!.why, /Fill to 71/)
  const steadyOver = lotAdvice({ colour: 'Splish', tees: 38, perWeek: 5, atLanding: 0 })
  assert.equal(steadyOver.suggestion!.tees, 71, 'just over 10 lb and steady: fill the tier it is paying for')
  const slowInside = lotAdvice({ colour: 'Shell', tees: 60, perWeek: 0.5, atLanding: 40 })
  assert.equal(slowInside.suggestion, null)
})

test('cost per tee is shown for every colour, and Black by the lb has no line', () => {
  const black = lotAdvice({ colour: 'Black', tees: 850, perWeek: 10, atLanding: 50 })
  assert.equal(black.tier, '100 lb+ at $4.50/lb')
  assert.equal(black.perTeeCents, 122)
  assert.equal(black.risk, null)
  const near100 = lotAdvice({ colour: 'Black', tees: 365, perWeek: 1, atLanding: 0 })
  assert.equal(near100.risk, null, 'no jump at 100 lb: $450 either side')
})

test('the run is held at the 1,000 minimum by moving tees, not cutting', () => {
  const short = dyeRunPlan([{ colour: 'Black', tees: 600 }, { colour: 'Sunshine', tees: 36 }])
  assert.match(short.minimumNote!, /under Antonio's 1000 minimum/)
  const pulls = dyeRunPlan([{ colour: 'Black', tees: 924, perWeek: 10, atLanding: 50 }, { colour: 'Hot Pink', tees: 40, perWeek: 1, atLanding: 200 }, { colour: 'Sunshine', tees: 36, perWeek: 1, atLanding: 100 }])
  assert.equal(pulls.totalTees, 1000)
  assert.match(pulls.minimumNote!, /bring the run to 994/)
  assert.match(pulls.text, /Hot Pink: 40 tees ≈ 10.8 lb, 11-20 lb \$150, \$3.75\/tee/)
  assert.match(pulls.text, /quantities are hers/)
  assert.equal(dyeRunPlan([{ colour: 'Black', tees: 1000 }]).minimumNote, null)
})

test('only products with dye-house colour names are treated as garment-dyed', () => {
  assert.equal(isGarmentDyed([{ dyeHouseName: null }, { dyeHouseName: 'Pastel Yellow' }]), true)
  assert.equal(isGarmentDyed([{ dyeHouseName: null }, { dyeHouseName: ' ' }]), false)
})

test('per-lb pricing comes from the lot weight, never the colour name', () => {
  const white = lotAdvice({ colour: 'White', tees: 33, perWeek: null })
  assert.equal(white.lb, 8.9)
  assert.equal(white.tier, '1-10 lb $75')
  assert.equal(white.costCents, 7500)
  const bigPink = lotAdvice({ colour: 'Hot Pink', tees: 400 })
  assert.equal(bigPink.tier, '100 lb+ at $4.50/lb')
  assert.doesNotMatch(dyeRunPlan([{ colour: 'Black', tees: 924, perWeek: 10, atLanding: 50 }, { colour: 'Hot Pink', tees: 40, perWeek: 1, atLanding: 200 }, { colour: 'Sunshine', tees: 36, perWeek: 1, atLanding: 100 }]).text, /Black and White/)
})
