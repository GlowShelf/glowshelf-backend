const router = require('express').Router();

const {
  getProducts,
  getProductById,
  getProductStats,
  createProduct,
  updateProduct,
  deleteProduct,
} = require('../controllers/product.controller');
const {
  validateProductQuery,
  validateProductId,
  validateProductBody,
} = require('../validators/product.validator');
const { auth } = require('../middleware/auth');
const { uploadProductImage } = require('../middleware/upload');

// Semua route produk wajib JWT terlebih dahulu sebelum middleware lain (termasuk Multer) berjalan.
router.use(auth);

router.get('/stats', getProductStats);
router.get('/', validateProductQuery, getProducts);
router.get('/:id', validateProductId, getProductById);
router.post('/', uploadProductImage, validateProductBody, createProduct);
router.put(
  '/:id',
  validateProductId,
  uploadProductImage,
  validateProductBody,
  updateProduct
);
router.delete('/:id', validateProductId, deleteProduct);

module.exports = router;
