const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { UPLOAD_DIR } = require('../middleware/upload');
const {
  serializeProduct,
  computeProductStats,
} = require('../utils/product-status');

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
    pao_months,
    notes,
    image_url,
    created_at,
    updated_at
  FROM skincare_products
`;

// Mengubah URL lokal '/uploads/<file>' menjadi path file di disk secara aman.
// Mengembalikan null untuk URL eksternal atau path yang tidak dikenal.
function resolveLocalImagePath(imageUrl) {
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith('/uploads/')) {
    return null;
  }
  const filename = path.basename(imageUrl);
  if (!filename || filename === '.' || filename === '..' || filename === '.gitkeep') {
    return null;
  }
  return path.join(UPLOAD_DIR, filename);
}

// Menghapus file foto lokal tanpa melempar error bila file sudah tidak ada di disk.
async function deleteLocalImage(imageUrl) {
  const filePath = resolveLocalImagePath(imageUrl);
  if (!filePath) return;

  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[GlowShelf] Gagal menghapus file foto produk:', error.message);
    }
  }
}

async function findOwnedProduct(productId, userId) {
  const [rows] = await pool.execute(
    `${PRODUCT_SELECT}
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [productId, userId]
  );

  return serializeProduct(rows[0] || null);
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
  const products = rows
    .map((row) => serializeProduct(row))
    .sort((a, b) => {
      const byEffectiveExpiry = String(a.effective_expiry_date || '').localeCompare(
        String(b.effective_expiry_date || '')
      );
      if (byEffectiveExpiry !== 0) return byEffectiveExpiry;
      return Number(b.id) - Number(a.id);
    });

  return res.json({
    success: true,
    data: {
      products,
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
       category,
       usage_status,
       pao_months,
       DATE_FORMAT(opened_date, '%Y-%m-%d') AS opened_date,
       DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry_date
     FROM skincare_products
     WHERE user_id = ?`,
    [req.user.id]
  );

  return res.json({
    success: true,
    data: computeProductStats(rows),
  });
});

// Menghapus file yang baru di-upload oleh request ini jika request gagal.
async function discardUploadedFile(req) {
  if (req.file) {
    await deleteLocalImage(`/uploads/${req.file.filename}`);
  }
}

const createProduct = asyncHandler(async (req, res) => {
  const {
    product_name,
    brand,
    category,
    opened_date,
    expiry_date,
    usage_status,
    pao_months,
    notes,
  } = req.validatedProduct;

  const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

  try {
    const [result] = await pool.execute(
      `INSERT INTO skincare_products
         (user_id, product_name, brand, category, opened_date, expiry_date, usage_status, pao_months, notes, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        product_name,
        brand,
        category,
        opened_date,
        expiry_date,
        usage_status,
        pao_months,
        notes,
        imageUrl,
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
  } catch (error) {
    await discardUploadedFile(req);
    throw error;
  }
});

const updateProduct = asyncHandler(async (req, res) => {
  const {
    product_name,
    brand,
    category,
    opened_date,
    expiry_date,
    usage_status,
    pao_months,
    notes,
  } = req.validatedProduct;

  try {
    // Ambil data lama lebih dulu (sekaligus cek kepemilikan sebelum UPDATE).
    const existing = await findOwnedProduct(req.productId, req.user.id);
    if (!existing) {
      throw new ApiError(404, 'Produk tidak ditemukan');
    }

    const newImageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    // Jika tidak ada file baru, pertahankan image_url lama.
    const imageUrl = newImageUrl || existing.image_url || null;

    const [result] = await pool.execute(
      `UPDATE skincare_products
       SET
         product_name = ?,
         brand = ?,
         category = ?,
         opened_date = ?,
         expiry_date = ?,
         usage_status = ?,
         pao_months = ?,
         notes = ?,
         image_url = ?
       WHERE id = ? AND user_id = ?`,
      [
        product_name,
        brand,
        category,
        opened_date,
        expiry_date,
        usage_status,
        pao_months,
        notes,
        imageUrl,
        req.productId,
        req.user.id,
      ]
    );

    if (result.affectedRows === 0) {
      throw new ApiError(404, 'Produk tidak ditemukan');
    }

    const product = await findOwnedProduct(req.productId, req.user.id);

    // Hapus file foto lama hanya SETELAH database berhasil diperbarui dengan foto baru.
    if (newImageUrl && existing.image_url && existing.image_url !== newImageUrl) {
      await deleteLocalImage(existing.image_url);
    }

    return res.json({
      success: true,
      message: 'Produk berhasil diperbarui',
      data: {
        product,
      },
    });
  } catch (error) {
    await discardUploadedFile(req);
    throw error;
  }
});

const deleteProduct = asyncHandler(async (req, res) => {
  const existing = await findOwnedProduct(req.productId, req.user.id);
  if (!existing) {
    throw new ApiError(404, 'Produk tidak ditemukan');
  }

  const [result] = await pool.execute(
    `DELETE FROM skincare_products
     WHERE id = ? AND user_id = ?`,
    [req.productId, req.user.id]
  );

  if (result.affectedRows === 0) {
    throw new ApiError(404, 'Produk tidak ditemukan');
  }

  // Hapus file foto di disk setelah baris database terhapus.
  await deleteLocalImage(existing.image_url);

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
