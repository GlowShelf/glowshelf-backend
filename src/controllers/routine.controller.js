const { pool } = require('../config/database');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  computeProductStatus,
  buildRoutineProductWarning,
} = require('../utils/product-status');

const ROUTINE_SELECT = `
  SELECT
    r.id,
    r.user_id,
    r.product_id,
    p.product_name,
    p.brand,
    p.category,
    DATE_FORMAT(p.expiry_date, '%Y-%m-%d') AS product_expiry_date,
    DATE_FORMAT(p.opened_date, '%Y-%m-%d') AS product_opened_date,
    p.usage_status AS product_usage_status,
    p.pao_months AS product_pao_months,
    p.image_url AS product_image_url,
    r.time_of_day,
    r.step_order,
    r.notes,
    r.created_at,
    r.updated_at
  FROM routines r
  INNER JOIN skincare_products p ON p.id = r.product_id
`;

function serializeRoutine(row) {
  if (!row) return null;
  if (!row.product_expiry_date) {
    return {
      ...row,
      product_status: null,
      product_status_label: null,
      product_status_warning: null,
    };
  }

  const statusInfo = computeProductStatus({
    category: row.category,
    usage_status: row.product_usage_status,
    opened_date: row.product_opened_date,
    expiry_date: row.product_expiry_date,
    pao_months: row.product_pao_months,
  });

  return {
    ...row,
    product_status: statusInfo.product_status,
    product_status_label: statusInfo.status_label,
    product_days_remaining: statusInfo.days_remaining,
    product_effective_expiry_date: statusInfo.effective_expiry_date,
    product_expiry_reason: statusInfo.expiry_reason,
    product_status_warning: buildRoutineProductWarning(statusInfo),
  };
}

async function findOwnedRoutine(routineId, userId) {
  const [rows] = await pool.execute(
    `${ROUTINE_SELECT}
     WHERE r.id = ? AND r.user_id = ?
     LIMIT 1`,
    [routineId, userId]
  );

  return serializeRoutine(rows[0] || null);
}

async function findOwnedProduct(productId, userId) {
  const [rows] = await pool.execute(
    `SELECT id
     FROM skincare_products
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [productId, userId]
  );

  return rows[0] || null;
}

async function assertProductOwnedByUser(productId, userId) {
  const product = await findOwnedProduct(productId, userId);
  if (!product) {
    throw new ApiError(400, 'Produk tidak ditemukan atau bukan milik Anda');
  }
}

const getRoutines = asyncHandler(async (req, res) => {
  const conditions = ['r.user_id = ?'];
  const params = [req.user.id];

  if (req.timeOfDayFilter) {
    conditions.push('r.time_of_day = ?');
    params.push(req.timeOfDayFilter);
  }

  const sql = `
    ${ROUTINE_SELECT}
    WHERE ${conditions.join(' AND ')}
    ORDER BY r.step_order ASC, r.id ASC
  `;

  const [rows] = await pool.execute(sql, params);

  return res.json({
    success: true,
    data: {
      routines: rows.map((row) => serializeRoutine(row)),
    },
  });
});

const getRoutineById = asyncHandler(async (req, res) => {
  const routine = await findOwnedRoutine(req.routineId, req.user.id);
  if (!routine) {
    throw new ApiError(404, 'Rutinitas tidak ditemukan');
  }

  return res.json({
    success: true,
    data: {
      routine,
    },
  });
});

const createRoutine = asyncHandler(async (req, res) => {
  const { product_id, time_of_day, step_order, notes } = req.validatedRoutine;

  // Pastikan produk yang dipilih benar-benar milik user yang sedang login.
  await assertProductOwnedByUser(product_id, req.user.id);

  const [result] = await pool.execute(
    `INSERT INTO routines
       (user_id, product_id, time_of_day, step_order, notes)
     VALUES (?, ?, ?, ?, ?)`,
    [req.user.id, product_id, time_of_day, step_order, notes]
  );

  const routine = await findOwnedRoutine(result.insertId, req.user.id);

  return res.status(201).json({
    success: true,
    message: 'Rutinitas berhasil ditambahkan',
    data: {
      routine,
    },
  });
});

const updateRoutine = asyncHandler(async (req, res) => {
  const { product_id, time_of_day, step_order, notes } = req.validatedRoutine;

  const existing = await findOwnedRoutine(req.routineId, req.user.id);
  if (!existing) {
    throw new ApiError(404, 'Rutinitas tidak ditemukan');
  }

  // Jika produk diganti, produk baru juga harus milik user yang sedang login.
  await assertProductOwnedByUser(product_id, req.user.id);

  const [result] = await pool.execute(
    `UPDATE routines
     SET
       product_id = ?,
       time_of_day = ?,
       step_order = ?,
       notes = ?
     WHERE id = ? AND user_id = ?`,
    [product_id, time_of_day, step_order, notes, req.routineId, req.user.id]
  );

  if (result.affectedRows === 0) {
    throw new ApiError(404, 'Rutinitas tidak ditemukan');
  }

  const routine = await findOwnedRoutine(req.routineId, req.user.id);

  return res.json({
    success: true,
    message: 'Rutinitas berhasil diperbarui',
    data: {
      routine,
    },
  });
});

const deleteRoutine = asyncHandler(async (req, res) => {
  const [result] = await pool.execute(
    `DELETE FROM routines
     WHERE id = ? AND user_id = ?`,
    [req.routineId, req.user.id]
  );

  if (result.affectedRows === 0) {
    throw new ApiError(404, 'Rutinitas tidak ditemukan');
  }

  return res.json({
    success: true,
    message: 'Rutinitas berhasil dihapus',
  });
});

module.exports = {
  getRoutines,
  getRoutineById,
  createRoutine,
  updateRoutine,
  deleteRoutine,
};
