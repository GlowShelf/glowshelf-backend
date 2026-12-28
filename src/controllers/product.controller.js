const { pool } = require('../config/database');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const PRODUCT_SELECT = `
  SELECT
    id,
    user_id,
    product_name,
    brand,
    category,
    DATE_FORMAT(opened_date, '%Y-%m-%d') AS opened_date,
    DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry_date,
    usage_status,
    notes,
    created_at,
    updated_at
  FROM skincare_products
`;

async function findOwnedProduct(productId, userId) {
  const [rows] = await pool.execute(
    `${PRODUCT_SELECT}
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [productId, userId]
  );

  return rows[0] || null;
}

const getProducts = asyncHandler(async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

  const conditions = ['user_id = ?'];
  const params = [req.user.id];

  if (search) {
    const pattern = `%${search}%`;
    conditions.push('(product_name LIKE ? OR brand LIKE ?)');
    params.push(pattern, pattern);
  }

  if (category) {
    conditions.push('category = ?');
    params.push(category);
  }

  const sql = `
    ${PRODUCT_SELECT}
    WHERE ${conditions.join(' AND ')}
    ORDER BY expiry_date ASC, id DESC
  `;

  const [rows] = await pool.execute(sql, params);

  return res.json({
    success: true,
    data: {
      products: rows,
    },
  });
});

const getProductById = asyncHandler(async (req, res) => {
  const product = await findOwnedProduct(req.productId, req.user.id);
  if (!product) {
    throw new ApiError(404, 'Produk tidak ditemukan');
  }

  return res.json({
    success: true,
    data: {
      product,
    },
  });
});

const getProductStats = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN expiry_date > DATE_ADD(CURDATE(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS safe_count,
       SUM(CASE WHEN expiry_date >= CURDATE() AND expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS soon_count,
       SUM(CASE WHEN expiry_date < CURDATE() THEN 1 ELSE 0 END) AS expired_count
     FROM skincare_products
     WHERE user_id = ?`,
    [req.user.id]
  );

  const stats = rows[0] || {};

  return res.json({
    success: true,
    data: {
      total: Number(stats.total) || 0,
      safe: Number(stats.safe_count) || 0,
      soon: Number(stats.soon_count) || 0,
      expired: Number(stats.expired_count) || 0,
    },
  });
});

const createProduct = asyncHandler(async (req, res) => {
  const {
    product_name,
    brand,
    category,
    opened_date,
    expiry_date,
    usage_status,
    notes,
  } = req.validatedProduct;

  const [result] = await pool.execute(
    `INSERT INTO skincare_products
       (user_id, product_name, brand, category, opened_date, expiry_date, usage_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      req.user.id,
      product_name,
      brand,
      category,
      opened_date,
      expiry_date,
      usage_status,
      notes,
    ]
  );

  const product = await findOwnedProduct(result.insertId, req.user.id);

  return res.status(201).json({
    success: true,
    message: 'Produk berhasil ditambahkan',
    data: {
      product,
    },
  });
});

const updateProduct = asyncHandler(async (req, res) => {
  const {
    product_name,
    brand,
    category,
    opened_date,
    expiry_date,
    usage_status,
    notes,
  } = req.validatedProduct;

  const [result] = await pool.execute(
    `UPDATE skincare_products
     SET
       product_name = ?,
       brand = ?,
       category = ?,
       opened_date = ?,
       expiry_date = ?,
       usage_status = ?,
       notes = ?
     WHERE id = ? AND user_id = ?`,
    [
      product_name,
      brand,
      category,
      opened_date,
      expiry_date,
      usage_status,
      notes,
      req.productId,
      req.user.id,
    ]
  );

  if (result.affectedRows === 0) {
    throw new ApiError(404, 'Produk tidak ditemukan');
  }

  const product = await findOwnedProduct(req.productId, req.user.id);

  return res.json({
    success: true,
    message: 'Produk berhasil diperbarui',
    data: {
      product,
    },
  });
});

const deleteProduct = asyncHandler(async (req, res) => {
  const [result] = await pool.execute(
    `DELETE FROM skincare_products
     WHERE id = ? AND user_id = ?`,
    [req.productId, req.user.id]
  );

  if (result.affectedRows === 0) {
    throw new ApiError(404, 'Produk tidak ditemukan');
  }

  return res.json({
    success: true,
    message: 'Produk berhasil dihapus',
  });
});

module.exports = {
  getProducts,
  getProductById,
  getProductStats,
  createProduct,
  updateProduct,
  deleteProduct,
};
