CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  category TEXT NOT NULL,
  raw_ingredients TEXT NOT NULL,
  allergy_statement TEXT NOT NULL DEFAULT '',
  cross_contamination_text TEXT NOT NULL DEFAULT '',
  sugar_g REAL,
  trans_fat_g REAL,
  carbs_g REAL,
  fiber_g REAL,
  clean_alternative_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(clean_alternative_ids)),
  affiliate_url TEXT,
  source_note TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- barcode 조회 인덱스는 UNIQUE 제약이 자동으로 만든다.
CREATE INDEX IF NOT EXISTS idx_products_name ON products (name);

CREATE TABLE IF NOT EXISTS franchise_menus (
  id TEXT PRIMARY KEY,
  brand_name TEXT NOT NULL,
  menu_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('cafe', 'chicken', 'bunsik', 'bakery')),
  dairy_score INTEGER NOT NULL CHECK (dairy_score BETWEEN 0 AND 35),
  sugar_score INTEGER NOT NULL CHECK (sugar_score BETWEEN 0 AND 35),
  carb_score INTEGER NOT NULL CHECK (carb_score BETWEEN 0 AND 20),
  fat_score INTEGER NOT NULL CHECK (fat_score BETWEEN 0 AND 20),
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 100),
  dairy_status TEXT NOT NULL CHECK (dairy_status IN ('contains', 'unverified', 'none')),
  hidden_trap_note TEXT,
  safe_custom_tip TEXT,
  clean_swap_menu TEXT,
  official_source_note TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_menus_category ON franchise_menus (category);
