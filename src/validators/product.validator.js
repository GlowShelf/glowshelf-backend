const ApiError = require('../utils/ApiError');

const ALLOWED_CATEGORIES = [
  'Cleanser',
  'Toner',
  'Serum',
  'Moisturizer',
  'Sunscreen',
  'Mask',
];

function validateProductQuery(req, res, next) {
  const { search, category } = req.query;
  const errors = [];

  if (category !== undefined && category !== '') {
    if (typeof category !== 'string' || !ALLOWED_CATEGORIES.includes(category)) {
      errors.push(
        `Kategori tidak valid. Pilihan: ${ALLOWED_CATEGORIES.join(', ')}`
      );
    }
  }

  if (search !== undefined && typeof search !== 'string') {
    errors.push('Parameter search harus berupa teks');
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Parameter pencarian tidak valid', errors));
  }

  return next();
}

function validateProductId(req, res, next) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return next(new ApiError(400, 'ID produk tidak valid'));
  }

  req.productId = id;
  return next();
}

module.exports = {
  ALLOWED_CATEGORIES,
  validateProductQuery,
  validateProductId,
};
