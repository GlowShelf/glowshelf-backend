const router = require('express').Router();

const { login, me, logout } = require('../controllers/auth.controller');
const { validateLogin } = require('../validators/auth.validator');
const { auth } = require('../middleware/auth');
const loginLimiter = require('../middleware/rateLimiter');

router.post('/login', loginLimiter, validateLogin, login);
router.get('/me', auth, me);
router.post('/logout', auth, logout);

module.exports = router;
