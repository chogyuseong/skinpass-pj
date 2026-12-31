-- 외식 메뉴의 분류에 burger(버거·샌드위치), pizza(피자), meal(식사)을 더한다.
-- SQLite는 CHECK 제약을 고칠 수 없어 표를 새로 만들고 옮긴다. seed.sql보다 먼저 적용한다(먼저 넣으면 새 분류가 CHECK에 걸린다).
-- 두 번 실행해도 같은 결과다. 메뉴는 검수한 값이 없고 모두 seed.sql에서 다시 만들 수 있다.
DROP TABLE IF EXISTS franchise_menus_new;
CREATE TABLE franchise_menus_new (
  id TEXT PRIMARY KEY,
  brand_name TEXT NOT NULL,
  menu_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('cafe', 'chicken', 'bunsik', 'bakery', 'burger', 'pizza', 'meal')),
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
INSERT INTO franchise_menus_new SELECT id, brand_name, menu_name, category, dairy_score, sugar_score, carb_score, fat_score, total_score, dairy_status, hidden_trap_note, safe_custom_tip, clean_swap_menu, official_source_note FROM franchise_menus;
DROP TABLE franchise_menus;
ALTER TABLE franchise_menus_new RENAME TO franchise_menus;
CREATE INDEX IF NOT EXISTS idx_menus_category ON franchise_menus (category);
