const mysql = require('mysql2/promise');

const { db } = require('./env');

const pool = mysql.createPool({
  host: db.host,
  port: db.port,
  user: db.user,
  password: db.password,
  database: db.name,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  ...(db.ssl ? { ssl: db.ssl } : {}),
});

async function testConnection() {
  const [rows] = await pool.execute('SELECT 1 AS ok');
  return rows[0]?.ok === 1;
}

async function closePool() {
  await pool.end();
}

module.exports = { pool, testConnection, closePool };
