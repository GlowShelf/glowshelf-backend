const ApiError = require('../utils/ApiError');
const { nodeEnv } = require('../config/env');

function notFound(req, res, next) {
  next(new ApiError(404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.isOperational ? err.message : 'Terjadi kesalahan pada server';

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Format JSON tidak valid';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Ukuran request terlalu besar';
  } else if (err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    message = 'Data sudah digunakan';
  } else if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
    statusCode = 400;
    message = 'Relasi data tidak valid';
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token tidak valid';
  }

  if (statusCode >= 500) {
    console.error('[GlowShelf ERROR]', err);
  }

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.details ? { errors: err.details } : {}),
    ...(nodeEnv === 'development' && statusCode >= 500 ? { stack: err.stack } : {}),
  });
}

module.exports = { notFound, errorHandler };
