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

router.use(auth);

router.get('/stats', getProductStats);
router.get('/', validateProductQuery, getProducts);
router.get('/:id', validateProductId, getProductById);
router.post('/', validateProductBody, createProduct);
router.put('/:id', validateProductId, validateProductBody, updateProduct);
router.delete('/:id', validateProductId, deleteProduct);

module.exports = router;
