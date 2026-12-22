const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST ||= 'localhost';
process.env.DB_NAME ||= 'glowshelf';
process.env.DB_USER ||= 'glowshelf_app';
process.env.JWT_SECRET ||= 'test_secret_bukan_untuk_production';

const {
  ALLOWED_CATEGORIES,
  validateProductQuery,
  validateProductId,
} = require('../src/validators/product.validator');

function runQueryValidator(query) {
  const req = { query };
  let nextError;

  validateProductQuery(req, {}, (error) => {
    nextError = error;
  });

  return { req, nextError };
}

function runIdValidator(id) {
  const req = { params: { id } };
  let nextError;

  validateProductId(req, {}, (error) => {
    nextError = error;
  });

  return { req, nextError };
}

test('validateProductQuery menerima query kosong dan kategori valid', () => {
  assert.equal(runQueryValidator({}).nextError, undefined);

  for (const category of ALLOWED_CATEGORIES) {
    const { nextError } = runQueryValidator({ category, search: 'serum' });
    assert.equal(nextError, undefined);
  }
});

test('validateProductQuery menolak kategori tidak dikenal', () => {
  const { nextError } = runQueryValidator({ category: 'Lipstick' });
  assert.equal(nextError.statusCode, 400);
  assert.ok(nextError.details.length > 0);
});

test('validateProductId menerima integer positif dan menolak nilai tidak valid', () => {
  const valid = runIdValidator('12');
  assert.equal(valid.nextError, undefined);
  assert.equal(valid.req.productId, 12);

  for (const badId of ['0', '-5', 'abc', '1.5']) {
    const { nextError } = runIdValidator(badId);
    assert.equal(nextError.statusCode, 400);
  }
});
