-- ============================================================
-- GlowShelf - Migrasi Progress 2 (Upload Foto + Routine Planner + PAO Status)
-- Aman dijalankan pada database yang SUDAH berisi data.
-- Dapat dijalankan berulang kali tanpa error dan tanpa hapus data.
-- Kompatibel dengan MariaDB (XAMPP) maupun MySQL 8.
-- ============================================================

-- Pilih database yang aktif. Di lokal (tanpa DB dipilih) fallback ke 'glowshelf'.
-- Di Railway, jalankan dengan database yang sesuai DB_NAME, misalnya:
--   mysql -h "$MYSQLHOST" -u "$MYSQLUSER" -p"$MYSQLPASSWORD" "$MYSQLDATABASE" < database/migration_progress2.sql
SET @target_db = IFNULL(DATABASE(), 'glowshelf');
SET @use_sql = CONCAT('USE `', REPLACE(@target_db, '`', ''), '`');
PREPARE stmt_use FROM @use_sql;
EXECUTE stmt_use;
DEALLOCATE PREPARE stmt_use;

-- 1. Tambah kolom image_url ke skincare_products hanya jika belum ada.
SELECT IF(
  EXISTS (
    SELECT 1
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'skincare_products'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'skincare_products'
      AND COLUMN_NAME = 'image_url'
  ),
  'ALTER TABLE skincare_products ADD COLUMN image_url VARCHAR(255) NULL AFTER notes',
  'SELECT 1'
) INTO @migration_sql;

PREPARE stmt FROM @migration_sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. Buat tabel routines jika database belum memilikinya sama sekali.
CREATE TABLE IF NOT EXISTS routines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  time_of_day ENUM('AM', 'PM') NOT NULL,
  step_order INT UNSIGNED NOT NULL DEFAULT 1,
  notes VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_routines_user_time_step (user_id, time_of_day, step_order),
  KEY idx_routines_product (product_id),
  CONSTRAINT fk_routines_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_routines_product
    FOREIGN KEY (product_id) REFERENCES skincare_products (id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- 3. Pastikan kolom notes ada di tabel routines yang sudah terlanjur dibuat
--    tanpa kolom notes (sesuai struktur tabel lama di MySQL lokal).
SELECT IF(
  EXISTS (
    SELECT 1
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'routines'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'routines'
      AND COLUMN_NAME = 'notes'
  ),
  'ALTER TABLE routines ADD COLUMN notes VARCHAR(255) NULL AFTER step_order',
  'SELECT 1'
) INTO @migration_sql;

PREPARE stmt FROM @migration_sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 4. Tambah kolom pao_months (masa pakai setelah dibuka, opsional) ke skincare_products.
SELECT IF(
  EXISTS (
    SELECT 1
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'skincare_products'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'skincare_products'
      AND COLUMN_NAME = 'pao_months'
  ),
  'ALTER TABLE skincare_products ADD COLUMN pao_months INT NULL AFTER usage_status',
  'SELECT 1'
) INTO @migration_sql;

PREPARE stmt FROM @migration_sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 5. Ubah category dari ENUM menjadi VARCHAR(50) agar kategori custom ("Lainnya...")
--    bisa tersimpan tanpa mengubah kategori bawaan yang sudah ada.
SELECT IF(
  EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'skincare_products'
      AND COLUMN_NAME = 'category'
      AND DATA_TYPE = 'enum'
  ),
  'ALTER TABLE skincare_products MODIFY COLUMN category VARCHAR(50) NOT NULL',
  'SELECT 1'
) INTO @migration_sql;

PREPARE stmt FROM @migration_sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
