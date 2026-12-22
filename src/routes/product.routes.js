const router = require('express').Router();

const {
  getProducts,
  getProductById,
  getProductStats,
} = require('../controllers/product.controller');
const {
  validateProductQuery,
  validateProductId,
} = require('../validators/product.validator');
const { auth } = require('../middleware/auth');

router.use(auth);

router.get('/stats', getProductStats);
router.get('/', validateProductQuery, getProducts);
router.get('/:id', validateProductId, getProductById);

module.exports = router;
