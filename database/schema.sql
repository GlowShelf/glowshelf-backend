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
  category ENUM(
    'Cleanser',
    'Toner',
    'Serum',
    'Moisturizer',
    'Sunscreen',
    'Mask'
  ) NOT NULL,
  opened_date DATE NULL,
  expiry_date DATE NOT NULL,
  usage_status ENUM('unopened', 'opened', 'finished') NOT NULL DEFAULT 'unopened',
  notes TEXT NULL,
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
