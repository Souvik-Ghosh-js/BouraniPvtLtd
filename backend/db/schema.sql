-- =====================================================================
-- Bourani Pvt. Ltd. — Warehouse Management & Franchise Billing (MySQL 8)
-- =====================================================================
-- All DATETIME values are stored in IST (session time_zone '+05:30').

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  `key`       VARCHAR(64)  NOT NULL PRIMARY KEY,
  `value`     TEXT         NULL,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sequence generator for barcodes and document numbers
CREATE TABLE IF NOT EXISTS counters (
  name   VARCHAR(64) NOT NULL PRIMARY KEY,
  value  BIGINT      NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS locations (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(20)  NOT NULL UNIQUE,
  name        VARCHAR(120) NOT NULL,
  type        ENUM('WAREHOUSE','COMPANY_STORE','FRANCHISE','WHOLESALE') NOT NULL,
  owner_name  VARCHAR(120) NULL,
  phone       VARCHAR(20)  NULL,
  email       VARCHAR(120) NULL,
  gstin       VARCHAR(20)  NULL,
  address     VARCHAR(255) NULL,
  city        VARCHAR(80)  NULL,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(120) NOT NULL,
  email          VARCHAR(120) NOT NULL UNIQUE,
  phone          VARCHAR(20)  NULL,
  password_hash  VARCHAR(100) NOT NULL,
  role           ENUM('ADMIN','WAREHOUSE','STORE') NOT NULL,
  location_id    INT NULL,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at  DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_location FOREIGN KEY (location_id) REFERENCES locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
  id    INT AUTO_INCREMENT PRIMARY KEY,
  code  CHAR(1)     NOT NULL UNIQUE,      -- S = Saree, C = Churidar
  name  VARCHAR(50) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS price_slabs (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  category_id   INT NOT NULL,
  price         DECIMAL(10,2) NOT NULL,
  is_highlight  TINYINT(1) NOT NULL DEFAULT 0,
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  sort_order    INT NOT NULL DEFAULT 0,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_slab (category_id, price),
  CONSTRAINT fk_slab_category FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vendors (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  code                  VARCHAR(20)  NOT NULL UNIQUE,
  name                  VARCHAR(150) NOT NULL,
  contact_person        VARCHAR(120) NULL,
  phone                 VARCHAR(20)  NULL,
  email                 VARCHAR(120) NULL,
  gstin                 VARCHAR(20)  NULL,
  address               VARCHAR(255) NULL,
  city                  VARCHAR(80)  NULL,
  exchange_window_days  INT NOT NULL DEFAULT 90,
  notes                 TEXT NULL,
  is_active             TINYINT(1) NOT NULL DEFAULT 1,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- Stock-in
CREATE TABLE IF NOT EXISTS purchases (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  purchase_no        VARCHAR(30) NOT NULL UNIQUE,
  vendor_id          INT NOT NULL,
  location_id        INT NOT NULL,              -- receiving warehouse
  vendor_invoice_no  VARCHAR(60) NULL,
  invoice_date       DATE NULL,
  total_qty          INT NOT NULL DEFAULT 0,
  total_cost         DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_mrp          DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes              TEXT NULL,
  created_by         INT NOT NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_purchase_vendor (vendor_id),
  CONSTRAINT fk_purchase_vendor   FOREIGN KEY (vendor_id)   REFERENCES vendors(id),
  CONSTRAINT fk_purchase_location FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_purchase_user     FOREIGN KEY (created_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS purchase_lines (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  purchase_id    INT NOT NULL,
  price_slab_id  INT NOT NULL,
  qty            INT NOT NULL,
  unit_cost      DECIMAL(10,2) NOT NULL DEFAULT 0,
  design_ref     VARCHAR(80)  NULL,
  color          VARCHAR(50)  NULL,
  description    VARCHAR(255) NULL,
  CONSTRAINT fk_pline_purchase FOREIGN KEY (purchase_id)   REFERENCES purchases(id) ON DELETE CASCADE,
  CONSTRAINT fk_pline_slab     FOREIGN KEY (price_slab_id) REFERENCES price_slabs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per physical piece. barcode = <cat><price 4+><serial 7>, serial = short manual tracking no.
CREATE TABLE IF NOT EXISTS items (
  id                BIGINT AUTO_INCREMENT PRIMARY KEY,
  serial            BIGINT NOT NULL UNIQUE,
  barcode           VARCHAR(32) NOT NULL UNIQUE,
  price_slab_id     INT NOT NULL,
  vendor_id         INT NOT NULL,
  purchase_id       INT NOT NULL,
  purchase_line_id  INT NOT NULL,
  unit_cost         DECIMAL(10,2) NOT NULL DEFAULT 0,
  mrp               DECIMAL(10,2) NOT NULL,
  location_id       INT NOT NULL,
  status            ENUM('IN_STOCK','SOLD','RETURNED_TO_VENDOR','DAMAGED','WHOLESALE_DISPATCHED') NOT NULL DEFAULT 'IN_STOCK',
  received_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- arrival at warehouse
  last_moved_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- arrival at current location
  sold_at           DATETIME NULL,
  label_printed     TINYINT(1) NOT NULL DEFAULT 0,
  KEY ix_items_stock (location_id, status, price_slab_id),
  KEY ix_items_vendor (vendor_id, status),
  KEY ix_items_age (status, received_at),
  KEY ix_items_purchase (purchase_id),
  CONSTRAINT fk_item_slab     FOREIGN KEY (price_slab_id)    REFERENCES price_slabs(id),
  CONSTRAINT fk_item_vendor   FOREIGN KEY (vendor_id)        REFERENCES vendors(id),
  CONSTRAINT fk_item_purchase FOREIGN KEY (purchase_id)      REFERENCES purchases(id),
  CONSTRAINT fk_item_pline    FOREIGN KEY (purchase_line_id) REFERENCES purchase_lines(id),
  CONSTRAINT fk_item_location FOREIGN KEY (location_id)      REFERENCES locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- Dispatch / transfer challans
CREATE TABLE IF NOT EXISTS transfers (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  challan_no        VARCHAR(30) NOT NULL UNIQUE,
  from_location_id  INT NOT NULL,
  to_location_id    INT NOT NULL,
  total_qty         INT NOT NULL DEFAULT 0,
  total_mrp         DECIMAL(12,2) NOT NULL DEFAULT 0,
  vehicle_no        VARCHAR(30) NULL,
  notes             TEXT NULL,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_transfer_to (to_location_id),
  KEY ix_transfer_from (from_location_id),
  CONSTRAINT fk_transfer_from FOREIGN KEY (from_location_id) REFERENCES locations(id),
  CONSTRAINT fk_transfer_to   FOREIGN KEY (to_location_id)   REFERENCES locations(id),
  CONSTRAINT fk_transfer_user FOREIGN KEY (created_by)       REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS transfer_items (
  transfer_id    INT NOT NULL,
  item_id        BIGINT NOT NULL,
  price_slab_id  INT NOT NULL,
  mrp            DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (transfer_id, item_id),
  KEY ix_ti_item (item_id),
  CONSTRAINT fk_ti_transfer FOREIGN KEY (transfer_id) REFERENCES transfers(id) ON DELETE CASCADE,
  CONSTRAINT fk_ti_item     FOREIGN KEY (item_id)     REFERENCES items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- Customers & POS
CREATE TABLE IF NOT EXISTS customers (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  phone       VARCHAR(20)  NOT NULL UNIQUE,
  name        VARCHAR(120) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sales (
  id                   INT AUTO_INCREMENT PRIMARY KEY,
  invoice_no           VARCHAR(40) NOT NULL UNIQUE,
  location_id          INT NOT NULL,
  customer_id          INT NULL,
  customer_name        VARCHAR(120) NULL,
  customer_phone       VARCHAR(20)  NULL,
  total_qty            INT NOT NULL,
  gross_amount         DECIMAL(12,2) NOT NULL,
  discount_amount      DECIMAL(12,2) NOT NULL DEFAULT 0,
  net_amount           DECIMAL(12,2) NOT NULL,
  status               ENUM('COMPLETED','CANCELLED') NOT NULL DEFAULT 'COMPLETED',
  notes                VARCHAR(255) NULL,
  whatsapp_sent_at     DATETIME NULL,
  created_by           INT NOT NULL,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at         DATETIME NULL,
  cancelled_by         INT NULL,
  KEY ix_sales_loc_date (location_id, created_at),
  KEY ix_sales_date (created_at),
  KEY ix_sales_phone (customer_phone),
  CONSTRAINT fk_sale_location FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_sale_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  CONSTRAINT fk_sale_user     FOREIGN KEY (created_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sale_items (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  sale_id        INT NOT NULL,
  item_id        BIGINT NOT NULL,
  price_slab_id  INT NOT NULL,
  price          DECIMAL(10,2) NOT NULL,
  returned       TINYINT(1) NOT NULL DEFAULT 0,
  KEY ix_si_item (item_id),
  CONSTRAINT fk_si_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  CONSTRAINT fk_si_item FOREIGN KEY (item_id) REFERENCES items(id),
  CONSTRAINT fk_si_slab FOREIGN KEY (price_slab_id) REFERENCES price_slabs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS credit_notes (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  code             VARCHAR(30) NOT NULL UNIQUE,
  customer_id      INT NULL,
  customer_name    VARCHAR(120) NULL,
  customer_phone   VARCHAR(20)  NULL,
  location_id      INT NOT NULL,              -- issuing location
  sale_return_id   INT NULL,
  amount           DECIMAL(12,2) NOT NULL,
  balance          DECIMAL(12,2) NOT NULL,
  status               ENUM('ACTIVE','REDEEMED','EXPIRED','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  expires_at           DATE NULL,
  redeemed_location_id INT NULL,
  redeemed_at          DATETIME NULL,
  created_by           INT NOT NULL,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_cn_phone (customer_phone),
  CONSTRAINT fk_cn_location FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_cn_redeemed_loc FOREIGN KEY (redeemed_location_id) REFERENCES locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS credit_note_redemptions (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  credit_note_id        INT NOT NULL,
  sale_id               INT NOT NULL,
  issued_location_id    INT NOT NULL,
  redeemed_location_id  INT NOT NULL,
  amount                DECIMAL(12,2) NOT NULL,
  status                ENUM('APPLIED','REVERSED') NOT NULL DEFAULT 'APPLIED',
  created_by            INT NOT NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reversed_at           DATETIME NULL,
  KEY ix_cnr_cn (credit_note_id),
  KEY ix_cnr_sale (sale_id),
  CONSTRAINT fk_cnr_cn FOREIGN KEY (credit_note_id) REFERENCES credit_notes(id),
  CONSTRAINT fk_cnr_sale FOREIGN KEY (sale_id) REFERENCES sales(id),
  CONSTRAINT fk_cnr_issued FOREIGN KEY (issued_location_id) REFERENCES locations(id),
  CONSTRAINT fk_cnr_redeemed FOREIGN KEY (redeemed_location_id) REFERENCES locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sale_payments (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  sale_id         INT NOT NULL,
  mode            ENUM('CASH','UPI','CARD','CREDIT_NOTE') NOT NULL,
  amount          DECIMAL(12,2) NOT NULL,
  reference       VARCHAR(80) NULL,
  credit_note_id  INT NULL,
  KEY ix_sp_sale (sale_id),
  CONSTRAINT fk_sp_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  CONSTRAINT fk_sp_cn   FOREIGN KEY (credit_note_id) REFERENCES credit_notes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sale_returns (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  return_no     VARCHAR(30) NOT NULL UNIQUE,
  sale_id       INT NOT NULL,
  location_id   INT NOT NULL,
  total_qty     INT NOT NULL,
  total_amount  DECIMAL(12,2) NOT NULL,
  reason        VARCHAR(255) NULL,
  created_by    INT NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sr_sale     FOREIGN KEY (sale_id)     REFERENCES sales(id),
  CONSTRAINT fk_sr_location FOREIGN KEY (location_id) REFERENCES locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sale_return_items (
  sale_return_id  INT NOT NULL,
  sale_item_id    INT NOT NULL,
  item_id         BIGINT NOT NULL,
  amount          DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (sale_return_id, sale_item_id),
  CONSTRAINT fk_sri_return FOREIGN KEY (sale_return_id) REFERENCES sale_returns(id) ON DELETE CASCADE,
  CONSTRAINT fk_sri_si     FOREIGN KEY (sale_item_id)   REFERENCES sale_items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- Vendor returns / exchanges
CREATE TABLE IF NOT EXISTS vendor_returns (
  id                      INT AUTO_INCREMENT PRIMARY KEY,
  return_no               VARCHAR(30) NOT NULL UNIQUE,
  vendor_id               INT NOT NULL,
  location_id             INT NOT NULL,
  type                    ENUM('RETURN','EXCHANGE') NOT NULL DEFAULT 'EXCHANGE',
  exchange_status         ENUM('NOT_APPLICABLE','PENDING','RECEIVED') NOT NULL DEFAULT 'NOT_APPLICABLE',
  replacement_purchase_id INT NULL,
  received_at             DATETIME NULL,
  received_by             INT NULL,
  total_qty               INT NOT NULL,
  total_cost              DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes                   TEXT NULL,
  created_by              INT NOT NULL,
  created_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_vr_vendor   FOREIGN KEY (vendor_id)   REFERENCES vendors(id),
  CONSTRAINT fk_vr_location FOREIGN KEY (location_id) REFERENCES locations(id),
  CONSTRAINT fk_vr_rp       FOREIGN KEY (replacement_purchase_id) REFERENCES purchases(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vendor_return_items (
  vendor_return_id  INT NOT NULL,
  item_id           BIGINT NOT NULL,
  price_slab_id     INT NOT NULL,
  unit_cost         DECIMAL(10,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (vendor_return_id, item_id),
  CONSTRAINT fk_vri_return FOREIGN KEY (vendor_return_id) REFERENCES vendor_returns(id) ON DELETE CASCADE,
  CONSTRAINT fk_vri_item   FOREIGN KEY (item_id)          REFERENCES items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- Stock ledger (+Plus / -Minus)
CREATE TABLE IF NOT EXISTS stock_ledger (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  location_id    INT NOT NULL,
  price_slab_id  INT NOT NULL,
  movement       ENUM('PURCHASE','TRANSFER_IN','TRANSFER_OUT','SALE','SALE_RETURN','SALE_CANCEL','VENDOR_RETURN','ADJUSTMENT') NOT NULL,
  qty            INT NOT NULL,              -- signed: + adds stock, - removes stock
  amount         DECIMAL(12,2) NOT NULL DEFAULT 0,  -- MRP value of the movement
  ref_type       VARCHAR(30) NOT NULL,
  ref_id         INT NOT NULL,
  ref_no         VARCHAR(40) NULL,
  counterparty   VARCHAR(150) NULL,
  created_by     INT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_ledger_loc (location_id, price_slab_id, movement),
  KEY ix_ledger_date (location_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS item_adjustments (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  item_id      BIGINT NOT NULL,
  location_id  INT NOT NULL,
  from_status  VARCHAR(30) NOT NULL,
  to_status    VARCHAR(30) NOT NULL,
  reason       VARCHAR(255) NULL,
  created_by   INT NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_adj_item FOREIGN KEY (item_id) REFERENCES items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- Auth sessions & shared rate limiting
CREATE TABLE IF NOT EXISTS user_sessions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  user_id     INT NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME NOT NULL,
  revoked_at  DATETIME NULL,
  ip          VARCHAR(64) NULL,
  user_agent  VARCHAR(255) NULL,
  KEY ix_sessions_user (user_id),
  KEY ix_sessions_exp (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  rate_key      VARCHAR(128) NOT NULL PRIMARY KEY,
  attempts      INT NOT NULL DEFAULT 0,
  window_start  DATETIME NOT NULL,
  blocked_until DATETIME NULL,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
