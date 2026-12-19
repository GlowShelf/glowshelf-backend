require('dotenv').config({ quiet: true });

const required = ['DB_HOST', 'DB_NAME', 'DB_USER', 'JWT_SECRET'];
const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  throw new Error(
    `Environment variable wajib belum diisi: ${missing.join(', ')}. ` +
      'Salin glowshelf_backend/.env.example menjadi .env lalu isi nilainya.'
  );
}

function parsePort(value, fallback) {
  const port = Number(value || fallback);
  return Number.isInteger(port) && port > 0 ? port : fallback;
}

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePort(process.env.PORT, 3000),
  db: {
    host: process.env.DB_HOST,
    port: parsePort(process.env.DB_PORT, 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  },
  corsOrigin: process.env.CORS_ORIGIN || '*',
};
