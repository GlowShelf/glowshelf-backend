const ApiError = require('../utils/ApiError');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map();

function loginLimiter(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  let record = attempts.get(key);
  if (!record || now >= record.resetAt) {
    record = { count: 0, resetAt: now + WINDOW_MS };
  }

  record.count += 1;
  attempts.set(key, record);

  // Bersihkan sesekali agar Map tidak tumbuh terus.
  if (attempts.size > 500) {
    for (const [ip, value] of attempts) {
      if (now >= value.resetAt) attempts.delete(ip);
    }
  }

  res.setHeader('X-RateLimit-Limit', MAX_ATTEMPTS);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, MAX_ATTEMPTS - record.count));
  res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

  if (record.count > MAX_ATTEMPTS) {
    return next(new ApiError(429, 'Terlalu banyak percobaan login. Coba lagi beberapa saat.'));
  }

  return next();
}

module.exports = loginLimiter;
