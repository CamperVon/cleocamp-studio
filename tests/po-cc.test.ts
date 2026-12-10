import assert from 'node:assert/strict'
import test from 'node:test'
import { poCc } from '../lib/po-cc'

const always = ['brandon@cleocamp.com', 'jane@cleocamp.com']

test('a PO to a vendor copies Cleo, Brandon and Jane, then the vendor list, once each', () => {
  assert.deepEqual(
    poCc({ internal: false, to: ['michael@richline.com'], always, vendorCc: ['Jane@cleocamp.com', 'pm@richline.com'], oneOff: [] }),
    ['studio@cleocamp.com', 'brandon@cleocamp.com', 'jane@cleocamp.com', 'pm@richline.com'],
  )
})

test('a copy sent to Jane to pass on copies Brandon, not Jane herself, and skips the vendor list', () => {
  assert.deepEqual(poCc({ internal: true, to: ['jane@cleocamp.com'], always, vendorCc: ['pm@x.com'], oneOff: [] }), ['brandon@cleocamp.com'])
  assert.deepEqual(poCc({ internal: true, to: ['cleo@cleocamp.com'], always, vendorCc: [], oneOff: ['a@b.com'] }), ['brandon@cleocamp.com', 'jane@cleocamp.com', 'a@b.com'])
})

test('someone with no address on file is skipped, never guessed', () => {
  assert.deepEqual(poCc({ internal: false, to: ['v@x.com'], always: ['brandon@cleocamp.com', null], vendorCc: [], oneOff: [] }), ['studio@cleocamp.com', 'brandon@cleocamp.com'])
})
