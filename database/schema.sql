-- ============================================================
-- GlowShelf - Skema MySQL
-- ============================================================
-- Import ke database yang sudah dibuat, misalnya:
--   mysql -u root -p glowshelf < database/schema.sql
--
-- Untuk deployment, pastikan nama database sesuai DB_NAME di .env.
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  npm VARCHAR(20) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skincare_products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  product_name VARCHAR(150) NOT NULL,
  brand VARCHAR(100) NOT NULL,
  -- VARCHAR agar kategori bawaan maupun kategori custom ("Lainnya...") bisa tersimpan.
  category VARCHAR(50) NOT NULL,
  opened_date DATE NULL,
  expiry_date DATE NOT NULL,
  usage_status ENUM('unopened', 'opened', 'finished') NOT NULL DEFAULT 'unopened',
  -- PAO (Period After Opening) dalam bulan; NULL memakai default kategori (1-60 bila diisi).
  pao_months INT NULL,
  notes TEXT NULL,
  image_url VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_products_user (user_id),
  KEY idx_products_user_expiry (user_id, expiry_date),
  KEY idx_products_user_name (user_id, product_name),
  CONSTRAINT fk_products_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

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