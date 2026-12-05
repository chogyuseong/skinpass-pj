-- 이미 시드를 적용한 D1에 한 번 실행한다. 근거 없이 추정한 브랜드 상품을 새 ID의 '제품 유형 예시'로 바꿨는데,
-- 시드는 옛 행을 지우지 않아 따로 필요하다. 새 시드(db/seed.sql)를 적용한 뒤 실행한다.
-- 사람이 손댄 행(바코드를 넣었거나, 검수했거나, 날짜가 바뀐 행)은 남긴다. 특히 '우유 있음'은 지우지 않는다.
DELETE FROM products
WHERE id IN ('p-banana-milk', 'p-coolpis-peach', 'p-cream-bread', 'p-hirice', 'p-ottogi-curry', 'p-strawberry-milk', 'p-vienna')
  AND barcode IS NULL
  AND milk_on_label IS NOT 1
  AND verified_on IS NULL
  AND updated_at = '2026-11-30';
