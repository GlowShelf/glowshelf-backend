const jwt = require('jsonwebtoken');

const { jwt: jwtConfig } = require('../config/env');
const ApiError = require('../utils/ApiError');

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      npm: user.npm,
    },
    jwtConfig.secret,
    { expiresIn: jwtConfig.expiresIn }
  );
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const parts = header.split(' ');

  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return next(new ApiError(401, 'Header Authorization Bearer diperlukan'));
  }

  try {
    req.user = jwt.verify(parts[1], jwtConfig.secret);
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return next(new ApiError(401, 'Token kedaluwarsa, silakan login ulang'));
    }
    return next(new ApiError(401, 'Token tidak valid'));
  }
}

module.exports = { signToken, auth };
