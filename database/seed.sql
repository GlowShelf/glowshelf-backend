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

INSERT INTO skincare_products (
  user_id,
  product_name,
  brand,
  category,
  opened_date,
  expiry_date,
  usage_status,
  notes
)
SELECT
  u.id,
  p.product_name,
  p.brand,
  p.category,
  p.opened_date,
  p.expiry_date,
  p.usage_status,
  p.notes
FROM users u
JOIN (
  SELECT
    'anggota1@glowshelf.test' AS email,
    'Low pH Good Morning Gel Cleanser' AS product_name,
    'COSRX' AS brand,
    'Cleanser' AS category,
    DATE_SUB(CURDATE(), INTERVAL 45 DAY) AS opened_date,
    DATE_ADD(CURDATE(), INTERVAL 180 DAY) AS expiry_date,
    'opened' AS usage_status,
    'Dipakai pagi dan malam, cocok untuk kulit sensitif.' AS notes
  UNION ALL
  SELECT
    'anggota1@glowshelf.test',
    'Niacinamide 10% + Zinc 1%',
    'The Ordinary',
    'Serum',
    DATE_SUB(CURDATE(), INTERVAL 60 DAY),
    DATE_ADD(CURDATE(), INTERVAL 15 DAY),
    'opened',
    'Mendekati tanggal kedaluwarsa, prioritaskan pemakaian.'
  UNION ALL
  SELECT
    'anggota1@glowshelf.test',
    'UV Aqua Rich Watery Essence',
    'Biore',
    'Sunscreen',
    DATE_SUB(CURDATE(), INTERVAL 200 DAY),
    DATE_SUB(CURDATE(), INTERVAL 10 DAY),
    'opened',
    'Sudah melewati tanggal kedaluwarsa, jangan dipakai lagi.'
  UNION ALL
  SELECT
    'anggota1@glowshelf.test',
    '5X Ceramide Barrier Repair Gel',
    'Skintific',
    'Moisturizer',
    NULL,
    DATE_ADD(CURDATE(), INTERVAL 240 DAY),
    'unopened',
    'Stok cadangan masih tersegel.'
  UNION ALL
  SELECT
    'anggota2@glowshelf.test',
    'Hydrating Toner Hyaluronic',
    'Hada Labo',
    'Toner',
    DATE_SUB(CURDATE(), INTERVAL 20 DAY),
    DATE_ADD(CURDATE(), INTERVAL 120 DAY),
    'opened',
    'Melembapkan sebelum serum.'
  UNION ALL
  SELECT
    'anggota2@glowshelf.test',
    'Mugwort Pore Clarifying Wash Off Pack',
    'AXIS-Y',
    'Mask',
    DATE_SUB(CURDATE(), INTERVAL 30 DAY),
    DATE_ADD(CURDATE(), INTERVAL 20 DAY),
    'opened',
    'Dipakai 2 kali seminggu.'
) p ON p.email = u.email
WHERE NOT EXISTS (
  SELECT 1
  FROM skincare_products sp
  WHERE sp.user_id = u.id
    AND sp.product_name = p.product_name
);
