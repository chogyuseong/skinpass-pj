-- 이미 시드를 적용한 D1에 한 번 실행한다. 시드는 날짜가 같으면 D1을 바꾸지 않기 때문에 따로 필요하다.
-- 특정 상품이 아닌 항목이 실제 상품처럼 보이지 않도록 이름과 안내를 바꾼다. 검수되어 날짜가 바뀐 행은 건드리지 않는다.
-- 문구는 src/shared/data/seedData.ts와 같아야 하며 tests/seedData.test.ts가 확인한다.
UPDATE products
SET brand = '제품 유형 예시',
    source_note = '특정 상품이 아닌 제품 유형의 예시입니다. 같은 종류라도 상품에 따라 우유가 들어 있을 수 있습니다. 포장지를 확인하세요.'
WHERE id IN ('p-almond', 'p-americano', 'p-baked-egg', 'p-chicken-sausage', 'p-consomme-popcorn', 'p-dark-choco')
  AND updated_at = '2026-11-30';
