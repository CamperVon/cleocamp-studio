import assert from 'node:assert/strict'
import test from 'node:test'
import { planNewVariants, variantInput, type ShopifySibling } from '../lib/shopify-variants'

const v = (colour: string, size: string, price = '94.00'): ShopifySibling => ({
  id: `gid://shopify/ProductVariant/${colour}${size}`, price, compareAtPrice: null, inventoryPolicy: 'DENY', taxable: true,
  selectedOptions: [{ name: 'Color', value: colour }, { name: 'Size', value: size }],
  inventoryItem: { tracked: true, requiresShipping: true, countryCodeOfOrigin: 'US', harmonizedSystemCode: '610990', measurement: { weight: { value: 6, unit: 'OUNCES' } } },
})
const cosmo = [v('Red Stripe', '1'), v('Red Stripe', '2'), v('Red Stripe', '3'), v('Red Stripe', '4')]

test('new sizes are planned from the largest existing size of the same colour', () => {
  const p = planNewVariants(['Color', 'Size'], cosmo, ['Red Stripe'], ['4', '5', '6'])
  assert.deepEqual(p.problems, [])
  assert.deepEqual(p.already, ['Red Stripe / 4'])
  assert.deepEqual(p.make.map((m) => m.label), ['Red Stripe / 5', 'Red Stripe / 6'])
  assert.equal(p.make[0].like.id, cosmo[3].id)
  assert.deepEqual(p.make[0].optionValues, [{ optionName: 'Color', name: 'Red Stripe' }, { optionName: 'Size', name: '5' }])
})

test('the Shopify input copies price, stock policy, customs and weight, at 0 in the studio', () => {
  const [m] = planNewVariants(['Color', 'Size'], cosmo, ['Red Stripe'], ['5']).make
  const input = variantInput(m, 'gid://shopify/Location/1')
  assert.equal(input.price, '94.00')
  assert.equal(input.inventoryPolicy, 'DENY')
  assert.deepEqual(input.inventoryQuantities, [{ locationId: 'gid://shopify/Location/1', availableQuantity: 0 }])
  assert.equal(input.inventoryItem.harmonizedSystemCode, '610990')
  assert.equal(input.inventoryItem.countryCodeOfOrigin, 'US')
  assert.deepEqual(input.inventoryItem.measurement, { weight: { value: 6, unit: 'OUNCES' } })
})

test('a new variant always charges tax, even copied from one that does not', () => {
  const [m] = planNewVariants(['Color', 'Size'], [{ ...cosmo[3], taxable: false }], ['Red Stripe'], ['5']).make
  assert.equal(variantInput(m, 'L').taxable, true)
})

test('a product with a third option, or nothing to copy, is refused rather than guessed', () => {
  assert.ok(planNewVariants(['Color', 'Material', 'Size'], cosmo, ['Red Stripe'], ['5']).problems.length)
  assert.ok(planNewVariants(['Color', 'Size'], [], ['Red Stripe'], ['5']).problems.length)
  assert.ok(planNewVariants(['Color'], [v('Red Stripe', '1')], ['Red Stripe'], ['5']).problems.length)
})

test('a new colour copies any variant when none of that colour exists', () => {
  const p = planNewVariants(['Color', 'Size'], cosmo, ['Navy Stripe'], ['1'])
  assert.equal(p.make.length, 1)
  assert.deepEqual(p.make[0].optionValues, [{ optionName: 'Color', name: 'Navy Stripe' }, { optionName: 'Size', name: '1' }])
})

test('an access-denied error is recognised so a newly granted permission gets a fresh token', async () => {
  const { isAccessDenied } = await import('../lib/integrations/shopify')
  assert.equal(isAccessDenied('Shopify GraphQL: Access denied for productVariantsBulkCreate field. Required access: `write_products` access scope.'), true)
  assert.equal(isAccessDenied('Shopify GraphQL: Product does not exist'), false)
})

import { listingsForColours } from '../lib/shopify-variants'

// The Cleo Tee, 28 Nov 2026: one app product, five Shopify listings.
const teeLinked = [
  { colour: 'Black', shopifyVariantId: 'b1' }, { colour: 'White', shopifyVariantId: 'w1' },
  { colour: 'Shell', shopifyVariantId: 's1' }, { colour: 'Shell', shopifyVariantId: 's2' },
  { colour: 'Splish', shopifyVariantId: 'p1' },
]
const teeListing = new Map([['b1', 'TEE'], ['w1', 'TEE'], ['s1', 'SHELL'], ['s2', 'SHELL'], ['p1', 'SPLISH']])

test('a product split over several Shopify listings sends each colour to its own listing', () => {
  const r = listingsForColours(null, ['Black', 'Shell', 'White', 'Splish'], teeLinked, teeListing)
  assert.deepEqual(r.problems, [])
  assert.deepEqual([...r.groups.entries()], [['TEE', ['Black', 'White']], ['SHELL', ['Shell']], ['SPLISH', ['Splish']]])
})

test('a product with its own listing keeps every colour on it', () => {
  const r = listingsForColours('ONE', ['Black', 'Navy'], [], new Map())
  assert.deepEqual([...r.groups.entries()], [['ONE', ['Black', 'Navy']]])
})

test('a colour with no linked variant, or none named on a split product, is named, not guessed', () => {
  assert.match(listingsForColours(null, ['Navy'], teeLinked, teeListing).problems[0], /Navy has no variant linked/)
  assert.match(listingsForColours(null, [null], teeLinked, teeListing).problems[0], /spread over 3 Shopify listings/)
  assert.deepEqual([...listingsForColours(null, [null], [{ colour: null, shopifyVariantId: 'x' }], new Map([['x', 'L']])).groups.entries()], [['L', [null]]])
})

test('sold out stops a new size selling at 0 even when its siblings take pre-orders', () => {
  const pre = { ...v('Black', '3'), inventoryPolicy: 'CONTINUE' }
  const [m] = planNewVariants(['Color', 'Size'], [pre], ['Black'], ['4']).make
  assert.equal(variantInput(m, 'L').inventoryPolicy, 'CONTINUE')
  assert.equal(variantInput(m, 'L', { soldOut: true }).inventoryPolicy, 'DENY')
})
