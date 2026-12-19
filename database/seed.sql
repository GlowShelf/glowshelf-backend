-- ============================================================
-- GlowShelf - Akun demo untuk development
-- ============================================================
-- Password demo (HANYA untuk lokal):
--   anggota1@glowshelf.test -> password123
--   anggota2@glowshelf.test -> password456
--
-- JANGAN import seed ini ke production.
-- ============================================================

INSERT INTO users (name, npm, email, password_hash)
VALUES
  (
    'Anggota Satu',
    '10203001',
    'anggota1@glowshelf.test',
    '$2b$10$UQfdGGiqZWTJEF6rl4RqxO070NT3VlSgmH3XaxlRIV1Lk6EUrjxTy'
  ),
  (
    'Anggota Dua',
    '10203002',
    'anggota2@glowshelf.test',
    '$2b$10$lrDwFdJu0KyPckdOzd0f1.HE70tT12Q93BvqTvtmJ.SJWx3NEOMZW'
  )
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  npm = VALUES(npm),
  password_hash = VALUES(password_hash);
