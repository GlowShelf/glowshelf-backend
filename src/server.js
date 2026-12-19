const app = require('./app');
const { port } = require('./config/env');
const { testConnection, closePool } = require('./config/database');

let server;

async function start() {
  const connected = await testConnection();
  if (!connected) {
    throw new Error('Koneksi database tidak mengembalikan hasil yang diharapkan');
  }

  server = app.listen(port, () => {
    console.log(`GlowShelf API berjalan di http://localhost:${port}`);
    console.log(`Health check: http://localhost:${port}/api/health`);
  });
}

async function shutdown(signal) {
  console.log(`Menerima ${signal}, menutup server...`);

  if (!server) {
    await closePool();
    process.exit(0);
    return;
  }

  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch((error) => {
  console.error('Gagal menjalankan server:', error.message);
  process.exit(1);
});
