#!/bin/sh
# 백업 SQL 확인: scripts/verify-backup.sh <SQL 파일>   예) scripts/verify-backup.sh backups/skinpass-staging-20261216-195411.sql
# 빈 SQLite DB에 복원해 본다. 복원 중 오류가 하나라도 나면 바로 멈추고(sqlite3 -bail과 같음),
# products·franchise_menus 행 수가 0보다 크고 PRAGMA integrity_check가 ok일 때만 성공으로 끝난다.
# 확인 수단: sqlite3 명령이 실행되면 그것을 쓰고, 없으면 Python의 sqlite3 모듈(python3, python 순)을 쓴다.
#   Windows에서는 sqlite3.exe를 스마트 앱 컨트롤이 막을 수 있어 Python으로 확인한다. 둘 다 없으면 실패한다.
# 원격에는 아무것도 하지 않는다. scripts/backup.sh가 내려받은 파일을 이것으로 확인한다.
set -eu
file=${1:?백업 SQL 파일이 필요합니다}
[ -f "$file" ] || { echo "백업 파일이 없습니다: $file" >&2; exit 1; }

# Python으로 확인할 때 쓰는 코드. 출력 세 줄: products 행 수, franchise_menus 행 수, integrity_check 결과.
# 파일은 경로로 직접 열어 UTF-8 바이트로 읽는다(Windows 기본 인코딩으로 읽으면 한글이 깨진다).
# executescript는 첫 오류에서 멈추고 예외를 낸다. 예외가 나면 종료 코드 1로 끝난다.
# 명령줄 인코딩 문제를 피하려고 이 코드에는 ASCII만 쓴다.
PY_CHECK='
import sqlite3, sys
for stream in (sys.stdout, sys.stderr):
    stream.reconfigure(encoding="utf-8")
with open(sys.argv[1], "rb") as f:
    sql = f.read().decode("utf-8")
db = sqlite3.connect(":memory:")
try:
    db.executescript(sql)
    for table in ("products", "franchise_menus"):
        print(db.execute("SELECT count(*) FROM " + table).fetchone()[0])
    print("; ".join(row[0] for row in db.execute("PRAGMA integrity_check")))
except sqlite3.Error as e:
    print("sqlite error: %s" % e, file=sys.stderr)
    sys.exit(1)
'

if sqlite3 -version >/dev/null 2>&1; then
  echo "확인 수단: sqlite3 $(sqlite3 -version | cut -d' ' -f1)"
  check=$(mktemp -d)
  trap 'rm -rf "$check"' EXIT
  sqlite3 -bail "$check/restore.db" < "$file"
  products=$(sqlite3 "$check/restore.db" "SELECT count(*) FROM products")
  menus=$(sqlite3 "$check/restore.db" "SELECT count(*) FROM franchise_menus")
  integrity=$(sqlite3 "$check/restore.db" 'PRAGMA integrity_check')
else
  py=''
  for candidate in python3 python; do
    # Windows의 python3는 설치 안내만 하는 가짜 실행 파일일 수 있어, 실제로 sqlite3 모듈을 불러 본다.
    if "$candidate" -c 'import sqlite3' >/dev/null 2>&1; then py=$candidate; break; fi
  done
  [ -n "$py" ] || { echo "sqlite3 명령도 Python(sqlite3 모듈)도 없어 백업을 확인할 수 없습니다. 둘 중 하나를 설치하세요." >&2; exit 1; }
  echo "확인 수단: $py sqlite3 모듈 (SQLite $("$py" -c 'import sqlite3; print(sqlite3.sqlite_version)'))"
  out=$("$py" -c "$PY_CHECK" "$file")
  products=$(printf '%s\n' "$out" | sed -n 1p)
  menus=$(printf '%s\n' "$out" | sed -n 2p)
  integrity=$(printf '%s\n' "$out" | sed -n 3p)
fi

for pair in "products:$products" "franchise_menus:$menus"; do
  table=${pair%%:*}
  count=${pair#*:}
  echo "$table: $count"
  [ "$count" -gt 0 ] 2>/dev/null || { echo "$table 이 비어 있습니다. 백업을 믿지 마세요." >&2; exit 1; }
done
[ "$integrity" = ok ] || { echo "integrity_check 실패: $integrity" >&2; exit 1; }
