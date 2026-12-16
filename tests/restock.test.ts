import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanEmail, cleanVariantId, restockEmail, variantUrl } from '../lib/restock'
import { ruleFor } from '../lib/core/entities'

test('cleanEmail lower-cases and refuses what is not an email', () => {
  assert.equal(cleanEmail('  Jo@Example.COM '), 'jo@example.com')
  assert.equal(cleanEmail('jo@example'), null)
  assert.equal(cleanEmail('a b@example.com'), null)
  assert.equal(cleanEmail('"x"<y@z.com>'), null)
  assert.equal(cleanEmail(42), null)
  assert.equal(cleanEmail(`${'a'.repeat(250)}@x.com`), null)
})

test('cleanVariantId takes a number or a Shopify gid and nothing else', () => {
  assert.equal(cleanVariantId('123'), '123')
  assert.equal(cleanVariantId(123), '123')
  assert.equal(cleanVariantId('gid://shopify/ProductVariant/987'), '987')
  assert.equal(cleanVariantId('gid://shopify/Product/987'), null)
  assert.equal(cleanVariantId('12; drop'), null)
  assert.equal(cleanVariantId(undefined), null)
})

test('variantUrl opens the product on that size', () => {
  assert.equal(variantUrl('https://cleocamp.com/products/cleo-sweater', '5'), 'https://cleocamp.com/products/cleo-sweater?variant=5')
  assert.equal(variantUrl(null, '5'), 'https://cleocamp.com')
})

test('the shopper email is fixed words with the size and link filled in', () => {
  const e = restockEmail({ productTitle: 'Shadow Sweater', variantTitle: 'Black / S/M', productUrl: 'https://cleocamp.com/products/cleo-sweater', shopifyVariantId: '77' })
  assert.equal(e.subject, 'Back in stock: Shadow Sweater in Black / S/M')
  assert.match(e.text, /Shadow Sweater in Black \/ S\/M came back/)
  assert.match(e.text, /https:\/\/cleocamp\.com\/products\/cleo-sweater\?variant=77/)
  assert.match(e.text, /Kindly,\nCleo Studio$/)
  const one = restockEmail({ productTitle: 'Tutu', variantTitle: 'Default Title', productUrl: null, shopifyVariantId: '1' })
  assert.equal(one.subject, 'Back in stock: Tutu')
})

test('shopper emails are customer data: pii scope only', () => {
  assert.equal(ruleFor('RestockRequest').scope, 'pii')
})
