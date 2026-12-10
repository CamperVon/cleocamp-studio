import assert from 'node:assert/strict'
import test from 'node:test'
import {
  channelName, deleteProblems, deniedSay, matchChannels, pickCategory, pickVariants, planSizeRenames, priceText,
  syncRenames, weightUnit, type ListingOption, type ListingVariant,
} from '../lib/shopify-listing'
import { needsYes } from '../lib/shopify-listing-edit'

const v = (colour: string, size: string, stock: number | null = 0): ListingVariant => ({
  id: `gid://shopify/ProductVariant/${colour}${size}`, title: `${colour} / ${size}`, price: '328.00', compareAtPrice: null, taxable: true,
  inventoryQuantity: stock, selectedOptions: [{ name: 'Color', value: colour }, { name: 'Size', value: size }],
  inventoryItem: { tracked: true, measurement: { weight: { value: 0, unit: 'POUNDS' } } },
})
// The Shadow Sweater as it was on 10 Dec 2026, before S / M / L became S/M and L/XL.
const sweater = [v('Black', 'S', 11), v('Black', 'M', 0), v('Black', 'L', 4), v('Cream', 'S', 9), v('Cream', 'M', 0), v('Cream', 'L', 4)]
const options: ListingOption[] = [
  { id: 'opt-colour', name: 'Color', optionValues: [{ id: 'c1', name: 'Black', hasVariants: true }, { id: 'c2', name: 'Cream', hasVariants: true }] },
  { id: 'opt-size', name: 'Size', optionValues: [{ id: 's', name: 'S', hasVariants: true }, { id: 'm', name: 'M', hasVariants: true }, { id: 'l', name: 'L', hasVariants: true }] },
]

test('the Shadow Sweater rename: S to S/M and L to L/XL, by option value', () => {
  const p = planSizeRenames(options, [{ from: 'S', to: 'S/M' }, { from: 'l', to: 'L/XL' }])
  assert.deepEqual(p.problems, [])
  assert.equal(p.optionId, 'opt-size')
  assert.deepEqual(p.updates, [{ id: 's', name: 'S/M', from: 'S' }, { id: 'l', name: 'L/XL', from: 'L' }])
})

test('a rename onto a size that exists is refused whole, unless that size is renamed away too', () => {
  assert.match(planSizeRenames(options, [{ from: 'S', to: 'M' }]).problems.join(), /already a size/)
  assert.deepEqual(planSizeRenames(options, [{ from: 'S', to: 'M' }, { from: 'M', to: 'L/XL' }, { from: 'L', to: 'XL' }]).problems, [])
  assert.match(planSizeRenames(options, [{ from: 'XS', to: 'S' }]).problems.join(), /no size "XS"/)
  assert.match(planSizeRenames([options[0]], [{ from: 'S', to: 'S/M' }]).problems.join(), /no Size option/)
})

test('M in both colours is picked by size alone; a size the listing lacks changes nothing', () => {
  const { picked, problems } = pickVariants(sweater, { sizes: ['m'] })
  assert.deepEqual(problems, [])
  assert.deepEqual(picked.map((x) => x.title), ['Black / M', 'Cream / M'])
  assert.equal(pickVariants(sweater, {}).picked.length, 6)
  assert.deepEqual(pickVariants(sweater, { colours: ['Cream'], sizes: ['L'] }).picked.map((x) => x.title), ['Cream / L'])
  assert.match(pickVariants(sweater, { sizes: ['XL'] }).problems.join(), /no size "XL"/)
})

test('only a variant at 0 stock is deleted, and never every variant', () => {
  const m = pickVariants(sweater, { sizes: ['M'] }).picked
  assert.deepEqual(deleteProblems(m, sweater), [])
  assert.match(deleteProblems(pickVariants(sweater, { sizes: ['S'] }).picked, sweater).join(), /11 in stock/)
  assert.match(deleteProblems([v('Black', 'M')], [v('Black', 'M')]).join(), /every variant/)
})

test('channels by the names people use', () => {
  assert.equal(channelName('Channel Catalog 177256956157 for Online Store'), 'Online Store')
  const chs = ['Online Store', 'Point of Sale', 'Shop'].map((name, n) => ({ id: `p${n}`, name, published: false }))
  assert.deepEqual(matchChannels(chs, ['POS', 'online store', 'Shop']).matched.map((c) => c.id), ['p1', 'p0', 'p2'])
  assert.match(matchChannels(chs, ['Amazon']).problems.join(), /no sales channel "Amazon"/)
})

test('prices, weights and categories are read, never guessed', () => {
  assert.equal(priceText('328'), '328.00')
  assert.equal(priceText('$1,250.5'), '1250.50')
  assert.equal(priceText('about 300'), null)
  assert.equal(weightUnit('lb'), 'POUNDS')
  assert.equal(weightUnit('OUNCES'), 'OUNCES')
  assert.equal(weightUnit('stone'), null)
  const found = [
    { id: 'aa-1-25-9-12', fullName: "Apparel & Accessories > Clothing > Baby & Children's Clothing > Baby & Children's Tops > Sweaters" },
    { id: 'aa-1-13-12', fullName: 'Apparel & Accessories > Clothing > Clothing Tops > Sweaters' },
    { id: 'ap-2-6-17', fullName: 'Animals & Pet Supplies > Pet Supplies > Pet Apparel > Pet Sweaters' },
  ]
  assert.equal(pickCategory(found, 'Sweaters')?.id, 'aa-1-13-12')
  assert.equal(pickCategory(found, 'Animals & Pet Supplies > Pet Supplies > Pet Apparel > Pet Sweaters')?.id, 'ap-2-6-17')
  assert.equal(pickCategory(found, 'knitwear'), null)
})

test('taking something off sale waits for a yes; putting it on does not', () => {
  assert.equal(needsYes('delete_variants'), true)
  assert.equal(needsYes('unpublish'), true)
  assert.equal(needsYes('set_status', 'draft'), true)
  assert.equal(needsYes('set_status', 'ACTIVE'), false)
  assert.equal(needsYes('publish'), false)
  assert.equal(needsYes('set_price'), false)
})

test('a missing permission names the permission', () => {
  assert.match(deniedSay('Access denied for publishablePublish field. Required access: `write_publications` access scope.')!, /write_publications/)
  assert.equal(deniedSay('Price must be positive'), null)
})

test('the nightly sync mirrors a size renamed in Shopify only where it is one clear rename', () => {
  const r = syncRenames([
    { productId: 'sweater', appSize: 'S', shopifySize: 'S/M' },
    { productId: 'sweater', appSize: 'S', shopifySize: 'S/M' },
    { productId: 'sweater', appSize: 'L', shopifySize: 'L/XL' },
    { productId: 'tee', appSize: '1', shopifySize: '1' },
    { productId: 'odd', appSize: 'M', shopifySize: 'S/M' },
    { productId: 'odd', appSize: 'M', shopifySize: 'M/L' },
  ])
  assert.deepEqual(r.get('sweater'), [{ from: 'S', to: 'S/M' }, { from: 'L', to: 'L/XL' }])
  assert.equal(r.has('tee'), false)
  assert.equal(r.has('odd'), false)
})

import { LISTING_NO_CHANNELS, describeListing as describeL } from '../lib/shopify-listing'
test('without read_publications a listing is still read, its channels marked unknown', () => {
  assert.ok(!/publication/i.test(LISTING_NO_CHANNELS), 'the fallback asks for no channels')
  assert.match(LISTING_NO_CHANNELS, /variants\(first: 100\)/)
  assert.match(LISTING_NO_CHANNELS, /^query\(\$id: ID!\) \{[\s\S]*\}\s*$/)
  const d = describeL({ id: 'gid://shopify/Product/1', title: 'Shadow Sweater', handle: 'shadow', status: 'ACTIVE', category: null, options: [], variants: [], channels: [], channelsUnknown: 'Shopify refused: no read_publications.' })
  assert.equal(d.channels, 'unknown: Shopify refused: no read_publications.')
})
