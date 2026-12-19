const ApiError = require('../utils/ApiError');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLogin(req, res, next) {
  req.body = req.body || {};

  const { email, password } = req.body;
  const errors = [];

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    errors.push('Email harus berformat alamat email yang valid');
  }
  if (typeof password !== 'string' || password.length < 6) {
    errors.push('Password minimal 6 karakter');
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Validasi login gagal', errors));
  }

  req.body.email = email.trim().toLowerCase();
  return next();
}

module.exports = { validateLogin };
