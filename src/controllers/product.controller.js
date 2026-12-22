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
  const [rows] = await pool.execute(
    `${PRODUCT_SELECT}
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [req.productId, req.user.id]
  );

  const product = rows[0];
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

module.exports = {
  getProducts,
  getProductById,
  getProductStats,
};
