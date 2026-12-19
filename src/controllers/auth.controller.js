const bcrypt = require('bcrypt');

const { pool } = require('../config/database');
const { signToken } = require('../middleware/auth');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// Dipakai saat email tidak ditemukan agar waktu respons mirip dengan email yang ada.
const DUMMY_HASH = bcrypt.hashSync('glowshelf-dummy-password', 10);

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const [rows] = await pool.execute(
    `SELECT id, name, npm, email, password_hash
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email]
  );

  const user = rows[0];
  const hashToCompare = user ? user.password_hash : DUMMY_HASH;
  const isPasswordValid = await bcrypt.compare(password, hashToCompare);

  if (!user || !isPasswordValid) {
    throw new ApiError(401, 'Email atau password salah');
  }

  const token = signToken(user);

  return res.status(200).json({
    success: true,
    message: 'Login berhasil',
    data: {
      token,
      user: {
        id: user.id,
        name: user.name,
        npm: user.npm,
        email: user.email,
      },
    },
  });
});

const me = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT id, name, npm, email, created_at
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [req.user.id]
  );

  const user = rows[0];
  if (!user) {
    throw new ApiError(401, 'Akun tidak ditemukan atau sudah dihapus');
  }

  return res.json({
    success: true,
    data: { user },
  });
});

const logout = (req, res) => {
  // JWT bersifat stateless: pencabutan token dilakukan di klien
  // dengan menghapus token dari SharedPreferences.
  return res.status(204).end();
};

module.exports = { login, me, logout };
