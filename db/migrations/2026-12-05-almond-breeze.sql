-- 이미 시드를 적용한 D1에 한 번 실행한다. 원재료와 영양 수치를 추정한 '아몬드브리즈 언스위트'를 새 ID의
-- '제품 유형 예시'(무가당 아몬드 음료)로 바꿨는데, 시드는 옛 행을 지우지 않아 따로 필요하다. 새 시드(db/seed.sql)를 적용한 뒤 실행한다.
-- 2026-12-05-brand-estimates.sql과 같은 규칙이다. 사람이 손댄 행(바코드, 검수, 우유 있음, 날짜가 바뀐 행)은 남긴다.
-- 옛 ID를 대체품으로 가리키는 다른 행이 있어도 서버는 없는 ID를 건너뛴다.
DELETE FROM products
WHERE id = 'p-almond-breeze'
  AND barcode IS NULL
  AND milk_on_label IS NOT 1
  AND verified_on IS NULL
  AND updated_at = '2026-11-30';
