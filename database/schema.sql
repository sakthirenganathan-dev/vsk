-- VKS Catering Database Schema (MySQL 8.0+)
-- Charset: utf8mb4 for full Unicode support

CREATE DATABASE IF NOT EXISTS vks_catering
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE vks_catering;

-- 1. Admins
CREATE TABLE IF NOT EXISTS admins (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('superadmin', 'admin') NOT NULL DEFAULT 'admin',
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admins_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Customers
CREATE TABLE IF NOT EXISTS customers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  email VARCHAR(190) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customers_phone (phone),
  INDEX idx_customers_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Categories
CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL,
  name_ta VARCHAR(160) NULL DEFAULT NULL,
  slug VARCHAR(90) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_slug (slug),
  INDEX idx_categories_status_sort (status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Menu Items (soft-deleted via status = 'archived' when referenced)
CREATE TABLE IF NOT EXISTS menu_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(140) NOT NULL,
  name_ta VARCHAR(200) NULL DEFAULT NULL,
  description VARCHAR(320) NOT NULL,
  description_ta VARCHAR(600) NULL DEFAULT NULL,
  price DECIMAL(10, 2) NULL DEFAULT NULL,
  image VARCHAR(255) NULL,
  is_veg TINYINT(1) NOT NULL DEFAULT 1,
  meal_type ENUM('breakfast', 'lunch', 'starters', 'sweets', 'all_day') NOT NULL DEFAULT 'lunch',
  status ENUM('active', 'inactive', 'archived') NOT NULL DEFAULT 'active',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_menu_cat_status_veg (category_id, status, is_veg),
  INDEX idx_menu_status_sort (status, sort_order),
  CONSTRAINT fk_menu_items_category
    FOREIGN KEY (category_id) REFERENCES categories (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Enquiries
CREATE TABLE IF NOT EXISTS enquiries (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id INT UNSIGNED NOT NULL,
  package_id INT UNSIGNED NULL,
  event_type VARCHAR(80) NOT NULL,
  event_date DATE NULL,
  location VARCHAR(180) NOT NULL,
  guests INT UNSIGNED NOT NULL DEFAULT 50,
  message TEXT NULL,
  notes TEXT NULL,
  estimated_total DECIMAL(12, 2) NULL DEFAULT NULL,
  status ENUM('new', 'contacted', 'pending', 'confirmed', 'lost') NOT NULL DEFAULT 'new',
  source VARCHAR(40) NOT NULL DEFAULT 'menu',
  lang VARCHAR(5) NOT NULL DEFAULT 'en',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_enquiries_status_date (status, event_date),
  INDEX idx_enquiries_created (created_at),
  INDEX idx_enquiries_package (package_id),
  CONSTRAINT fk_enquiries_customer
    FOREIGN KEY (customer_id) REFERENCES customers (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_enquiries_package
    FOREIGN KEY (package_id) REFERENCES packages (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Enquiry Items
CREATE TABLE IF NOT EXISTS enquiry_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  enquiry_id INT UNSIGNED NOT NULL,
  menu_item_id INT UNSIGNED NOT NULL,
  item_name VARCHAR(140) NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  unit_price DECIMAL(10, 2) NULL DEFAULT NULL,
  PRIMARY KEY (id),
  INDEX idx_ei_enquiry (enquiry_id),
  INDEX idx_ei_menu_item (menu_item_id),
  CONSTRAINT fk_ei_enquiry
    FOREIGN KEY (enquiry_id) REFERENCES enquiries (id)
    ON UPDATE CASCADE
    ON DELETE CASCADE,
  CONSTRAINT fk_ei_menu_item
    FOREIGN KEY (menu_item_id) REFERENCES menu_items (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Bookings
CREATE TABLE IF NOT EXISTS bookings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  enquiry_id INT UNSIGNED NULL,
  customer_id INT UNSIGNED NOT NULL,
  event_date DATE NOT NULL,
  location VARCHAR(180) NOT NULL,
  guests INT UNSIGNED NOT NULL DEFAULT 50,
  total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  advance_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  balance_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  status ENUM('confirmed', 'completed', 'cancelled') NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_bookings_date_status (event_date, status),
  CONSTRAINT fk_bookings_enquiry
    FOREIGN KEY (enquiry_id) REFERENCES enquiries (id)
    ON UPDATE CASCADE
    ON DELETE SET NULL,
  CONSTRAINT fk_bookings_customer
    FOREIGN KEY (customer_id) REFERENCES customers (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Packages
CREATE TABLE IF NOT EXISTS packages (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  name_ta VARCHAR(200) NULL DEFAULT NULL,
  description VARCHAR(400) NOT NULL,
  description_ta VARCHAR(600) NULL DEFAULT NULL,
  price_per_head DECIMAL(10, 2) NULL DEFAULT NULL,
  min_guests INT UNSIGNED NOT NULL DEFAULT 50,
  inclusions TEXT NOT NULL,
  inclusions_ta TEXT NULL DEFAULT NULL,
  image VARCHAR(255) NULL,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  INDEX idx_packages_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Gallery Images
CREATE TABLE IF NOT EXISTS gallery_images (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  image VARCHAR(255) NOT NULL,
  caption VARCHAR(200) NULL,
  caption_ta VARCHAR(300) NULL DEFAULT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'Events',
  sort_order INT NOT NULL DEFAULT 0,
  status ENUM('active', 'hidden') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  INDEX idx_gallery_status_sort (status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Reviews
CREATE TABLE IF NOT EXISTS reviews (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_name VARCHAR(100) NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  review TEXT NOT NULL,
  status ENUM('pending', 'approved', 'hidden') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_reviews_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. FAQs
CREATE TABLE IF NOT EXISTS faqs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  question VARCHAR(255) NOT NULL,
  question_ta VARCHAR(400) NULL DEFAULT NULL,
  answer TEXT NOT NULL,
  answer_ta TEXT NULL DEFAULT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status ENUM('active', 'hidden') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  INDEX idx_faqs_status_sort (status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Settings (key-value store)
CREATE TABLE IF NOT EXISTS settings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `key` VARCHAR(80) NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_settings_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Social Links
CREATE TABLE IF NOT EXISTS social_links (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  youtube VARCHAR(255) NULL,
  facebook VARCHAR(255) NULL,
  whatsapp VARCHAR(255) NULL,
  instagram VARCHAR(255) NULL,
  google_map VARCHAR(500) NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
