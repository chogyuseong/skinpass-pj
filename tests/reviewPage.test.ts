// @vitest-environment jsdom
/**
 * 검수 입력 화면(scripts/foodsafety/review.html)을 실제로 실행해 확인한다.
 * 소스의 글자만 확인하던 테스트를 바꾼 것이다. 화면의 스크립트를 그대로 돌리고 서버 응답만 흉내 낸다.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom 환경에서는 import.meta.url이 파일 주소가 아니라서, 저장소 루트(테스트를 실행하는 위치) 기준 경로로 읽는다.
const html = readFileSync('scripts/foodsafety/review.html', 'utf8');
const entry = { labelIngredients: '감자, 소금', allergyStatement: '', crossContaminationText: '', milkOnLabel: false };
const item = (patch: object) => ({
  barcode: '8801000000005', name: '상품', brand: '', category: '', registeredIngredients: '', registeredChangedOn: '', warnings: [],
  sugarG: null, transFatG: null, carbsG: null, fiberG: null, ...entry, reviewedOn: null, confirmDairyRemoved: false, firstCheck: null, ...patch,
});

/** 화면을 열고 목록의 첫 상품을 고른 뒤, 안내 칸의 글과 확인란의 상태를 돌려준다. */
async function open(saved: object) {
  // 이 문서에는 <body> 태그가 없다. 스타일 뒤부터 스크립트 앞까지가 화면이다.
  const body = html.slice(html.indexOf('</style>') + 8, html.indexOf('<script>'));
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  document.body.innerHTML = body;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [saved], revision: 'r1' }), { status: 200 })));
  // 화면의 스크립트는 맨 위에서 const를 선언하므로, 테스트마다 새 범위에서 실행한다.
  new Function(script)();
  await new Promise((r) => setTimeout(r, 20));
  const pick = document.getElementById('pick') as HTMLSelectElement;
  pick.value = '8801000000005';
  pick.dispatchEvent(new Event('change'));
  const warn = document.getElementById('warn')!;
  return { note: warn.hidden ? '' : warn.textContent ?? '', checked: (document.getElementById('confirmDairyRemoved') as HTMLInputElement).checked };
}

describe('검수 입력 화면', () => {
  beforeEach(() => { sessionStorage.clear(); });
  it('유제품이 빠졌다고 체크해 둔 검수가 진행 중이면 그 사실을 알려 주고, 확인란은 미리 체크하지 않는다', async () => {
    const view = await open(item({ confirmDairyRemoved: true, reviewedOn: '2026-12-01', firstCheck: { on: '2026-12-01', ...entry } }));
    expect(view.note).toContain('유제품이 빠졌다고 체크해 둔');
    expect(view.note).toContain('2026-12-01에 처음 확인');
    expect(view.checked).toBe(false);
  });
  it('체크한 뒤 임시 저장만 한 검수(첫 확인 전)에도 그 사실을 알려 준다', async () =>
    expect((await open(item({ confirmDairyRemoved: true }))).note).toContain('체크해 둔'));
  it('체크하지 않은 검수에는 그 안내가 없다', async () =>
    expect((await open(item({ reviewedOn: '2026-12-01', firstCheck: { on: '2026-12-01', ...entry } }))).note).not.toContain('체크해 둔'));
  it('두 번 확인해 끝난 검수에는 그 안내가 없다(체크는 다음 검수로 이어지지 않는다)', async () =>
    expect((await open(item({ confirmDairyRemoved: true, reviewedOn: '2026-12-02', firstCheck: { on: '2026-12-01', ...entry } }))).note).not.toContain('체크해 둔'));
});
