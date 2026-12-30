const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST ||= 'localhost';
process.env.DB_NAME ||= 'glowshelf';
process.env.DB_USER ||= 'glowshelf_app';
process.env.JWT_SECRET ||= 'test_secret_bukan_untuk_production';

const {
  ALLOWED_CATEGORIES,
  ALLOWED_USAGE_STATUSES,
  validateProductQuery,
  validateProductId,
  validateProductBody,
} = require('../src/validators/product.validator');
const { todayLocalString } = require('../src/utils/product-status');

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

function runBodyValidator(body) {
  const req = { body };
  let nextError;

  validateProductBody(req, {}, (error) => {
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

test('validateProductQuery menerima kategori custom dan menolak kategori tidak valid', () => {
  assert.equal(runQueryValidator({ category: 'Lipstick' }).nextError, undefined);
  assert.equal(runQueryValidator({ category: 'Eye Cream' }).nextError, undefined);

  const tooLong = runQueryValidator({ category: 'x'.repeat(51) });
  assert.equal(tooLong.nextError.statusCode, 400);
  assert.ok(tooLong.nextError.details.length > 0);

  const nonString = runQueryValidator({ category: 123 });
  assert.equal(nonString.nextError.statusCode, 400);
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

test('validateProductBody menormalkan payload produk yang valid', () => {
  const { req, nextError } = runBodyValidator({
    product_name: '  Niacinamide 10%  ',
    brand: '  The Ordinary  ',
    category: 'Serum',
    opened_date: '',
    expiry_date: '2027-06-30',
    usage_status: 'opened',
    notes: '   ',
  });

  assert.equal(nextError, undefined);
  assert.deepEqual(req.validatedProduct, {
    product_name: 'Niacinamide 10%',
    brand: 'The Ordinary',
    category: 'Serum',
    opened_date: todayLocalString(),
    expiry_date: '2027-06-30',
    usage_status: 'opened',
    pao_months: null,
    notes: null,
  });
});

test('validateProductBody memakai default usage_status unopened jika kosong', () => {
  const { req, nextError } = runBodyValidator({
    product_name: 'Sunscreen Gel',
    brand: 'Biore',
    category: 'Sunscreen',
    expiry_date: '2027-08-15',
  });

  assert.equal(nextError, undefined);
  assert.equal(req.validatedProduct.usage_status, ALLOWED_USAGE_STATUSES[0]);
});

test('validateProductBody menerima kategori custom', () => {
  const { req, nextError } = runBodyValidator({
    product_name: 'Eye Cream',
    brand: 'Lokal',
    category: 'Eye Cream',
    expiry_date: '2027-06-30',
    usage_status: 'unopened',
  });

  assert.equal(nextError, undefined);
  assert.equal(req.validatedProduct.category, 'Eye Cream');
});

test('validateProductBody menolak field wajib kosong, tanggal tidak valid, kategori terlalu panjang, dan enum salah', () => {
  const { nextError } = runBodyValidator({
    product_name: '   ',
    brand: '',
    category: 'x'.repeat(51),
    opened_date: '2026-02-30',
    expiry_date: '30-12-2026',
    usage_status: 'expired',
  });

  assert.equal(nextError.statusCode, 400);
  assert.equal(nextError.details.length, 6);
});
