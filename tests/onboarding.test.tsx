// @vitest-environment jsdom
// 확인할 테스트: 시작 안내, 처음 카메라 켜기(버튼으로 켬, 한 번 켠 기기는 자동).
// 홈의 설치 권유: 식단 기록이 2번 쌓인 뒤 한 번(components/home/HomeView.tsx, lib/install.ts).
// 처음 여는 사람을 위한 시작 안내(components/onboarding/WelcomeSheet.tsx)와 그 저장(store/useSkinPassStore.ts의 onboarded).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { ProfileView } from '../src/client/components/profile/ProfileView.tsx';
import { dayKey } from '../src/client/lib/format.ts';
import { readCameraStarted, readInstallHintDismissed, readOnboarded, readOnboardedOn, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  store().setTab('scan');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'mediaDevices'); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const welcome = () => screen.getByRole('dialog', { name: '스킨패스 시작하기' });
// 2026-12-28부터 소개의 버튼은 하나다(2026-12-31부터 이름은 "다음")(전에는 "예시 상품으로 체험하기"와 "바로 시작하기").
const skipIntro = () => fireEvent.click(within(welcome()).getByRole('button', { name: '다음' }));

describe('시작 안내 저장', () => {
  it('새로 설치한 기기는 시작 안내가 필요하다', () => expect(readOnboarded(undefined)).toBe(false));
  it('이전 버전을 쓰던 기기는 다시 묻지 않는다', () => expect(readOnboarded({ profile: { strictDairyFree: true }, logs: [] })).toBe(true));
  it('저장된 값을 그대로 읽는다', () => {
    expect(readOnboarded({ onboarded: false, profile: {} })).toBe(false);
    expect(readOnboarded({ onboarded: true })).toBe(true);
  });
  it('마친 것을 기기에 저장한다', () => {
    store().finishOnboarding({ strictDairyFree: true });
    expect(JSON.parse(localStorage.getItem('skinpass') ?? '{}').state.onboarded).toBe(true);
  });
  it('모든 기록을 지우면 다시 묻는다(차단 설정도 처음으로 돌아가기 때문)', () => {
    store().finishOnboarding({});
    store().resetAll();
    expect(store().onboarded).toBe(false);
  });
  it('카메라를 켰는지 읽는다: 새 기기는 false, 이전 버전 기기는 true', () => {
    expect(readCameraStarted(undefined)).toBe(false);
    expect(readCameraStarted({ onboarded: true, profile: {} })).toBe(true);
    expect(readCameraStarted({ cameraStarted: false })).toBe(false);
  });
  it('시작 안내를 마친 날을 저장하고, 모든 기록을 지우면 지운다', () => {
    store().finishOnboarding({});
    expect(store().onboardedOn).toBe(dayKey(new Date()));
    expect(JSON.parse(localStorage.getItem('skinpass') ?? '{}').state.onboardedOn).toBe(dayKey(new Date()));
    store().startCamera();
    expect(JSON.parse(localStorage.getItem('skinpass') ?? '{}').state.cameraStarted).toBe(true);
    store().resetAll();
    expect(store().onboardedOn).toBeNull();
    expect(store().cameraStarted).toBe(false);
  });
  it('마친 날은 날짜 형식만 읽는다', () => {
    expect(readOnboardedOn({ onboardedOn: '2026-12-07' })).toBe('2026-12-07');
    expect(readOnboardedOn({ onboardedOn: 'x' })).toBeNull();
  });
});

describe('시작 안내 화면', () => {
  it('처음 열면 소개를 보여 준다', () => {
    mount();
    expect(within(welcome()).getByRole('heading', { name: '스킨패스' })).toBeTruthy();
    // 2026-12-28: 유제품 쉬기 8주를 들였고, 같은 날 음식 사진에서 먹는 것과 피부를 함께 보는 것을 먼저 말하게 바꿨다(쉬기는 원하면). 진단하는 앱이 아니라는 것을 처음부터 말한다.
    expect(within(welcome()).getByText('먹는 것과 내 피부를 함께 봅니다')).toBeTruthy();
    expect(within(welcome()).getByText('원하면 유제품을 8주 쉬며 피부 기록을 비교해 볼 수 있습니다')).toBeTruthy();
    expect(within(welcome()).getByText(/피부 문제의 이유를 진단하는 앱이 아닙니다/)).toBeTruthy();
    expect(within(welcome()).getByText(/등록된 상품이 아직 적습니다/)).toBeTruthy();
    expect(within(welcome()).queryByText('우유 알레르기가 있거나 우유를 꼭 피해야 하나요?')).toBeNull();
  });

  // 2026-12-28: 예시 상품 체험을 뺐다. 스캔이 더는 앱의 중심이 아니다.
  it('소개에는 예시 체험이 없다', () => {
    mount();
    expect(within(welcome()).queryByRole('button', { name: '예시 상품으로 체험하기' })).toBeNull();
    expect(within(welcome()).getAllByRole('button').map((b) => b.textContent)).toEqual(['다음']);
  });

  // 2026-12-28 검토: "유제품을 8주 쉬어 보고"를 읽은 사람이 "네"를 고르면 차단 모드가 켜져 쉬기 카드가 사라졌다.
  // 그래서 꼭 피해야 하는 사람만 묻고, 쉬어 보려는 사람은 "아니요"를 고르라고 늘 적어 둔다.
  it('시작하면 꼭 피해야 하는지 묻고, 쉬어 보려면 아니요를 고르라고 알린다', () => {
    mount();
    skipIntro();
    const legend = within(welcome()).getByText('우유 알레르기가 있거나 우유를 꼭 피해야 하나요?');
    expect(legend.tagName).toBe('LEGEND');
    const hint = within(welcome()).getByText('유제품을 쉬어 보려는 것이라면 "아니요"를 고르세요.');
    const fieldset = within(welcome()).getByRole('group');
    expect(fieldset.getAttribute('aria-describedby')).toBe(hint.id);
    expect(hint.id).not.toBe('');
    expect(within(fieldset).getAllByRole('button').map((x) => x.textContent)).toEqual(['네, 꼭 피해야 해요', '아니요']);
  });

  it('소개에서 창을 닫아도 다시 묻지 않는다', () => {
    mount();
    fireEvent(welcome(), new Event('cancel', { cancelable: true }));
    expect(store().onboarded).toBe(true);
  });

  it('처음 열면 시작 안내가 뜨고, 닫기 전에는 카메라를 켜지 않는다', async () => {
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }) as unknown as MediaStream);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    // jsdom의 play()는 Promise를 돌려주지 않는다. 카메라가 켜진 뒤 useCamera가 play().catch를 부르므로 바꿔 둔다.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    mount();
    // 카메라를 켠 적 있는 기기로 둔다. 그래야 시작 안내 때문에 멈춘 것만 getUserMedia를 막는다(새 기기는 안내와 상관없이 안 켜진다).
    useSkinPassStore.setState({ cameraStarted: true });
    skipIntro();
    expect(welcome()).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(within(welcome()).getByRole('button', { name: '아니요' }));
    fireEvent.click(within(welcome()).getByRole('button', { name: '시작하기' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  });

  // 예시 체험을 뺀 뒤에도, 소개 단계에서 카메라를 켜지 않는다(전에는 예시 결과가 열려 있는 동안을 확인했다).
  it('소개 단계에서도 카메라를 켜지 않는다', async () => {
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }) as unknown as MediaStream);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    mount();
    useSkinPassStore.setState({ cameraStarted: true });
    expect(welcome()).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('다음을 눌러 창이 다시 만들어져도 시작 안내를 마친 것이 아니다', () => {
    mount();
    skipIntro();
    expect(store().onboarded).toBe(false);
    expect(within(welcome()).getByText('우유 알레르기가 있거나 우유를 꼭 피해야 하나요?')).toBeTruthy();
    expect(screen.getAllByRole('dialog', { name: '스킨패스 시작하기' })).toHaveLength(1);
  });

  it('우유를 피한다고 고르면 유제품 완전 차단을 켜고, 홈에 쉬기를 권하지 않는다', () => {
    store().setTab('home');
    mount();
    skipIntro();
    fireEvent.click(within(welcome()).getByRole('button', { name: '네, 꼭 피해야 해요' }));
    expect(within(welcome()).getByText('우유가 확인된 상품은 차단하고, 확인하지 못한 상품은 "확인되지 않음"으로 알려 드립니다. 알레르기 안전을 보장하지 않으니 먹기 전에 포장지의 알레르기 표시를 꼭 확인하세요.')).toBeTruthy();
    fireEvent.click(within(welcome()).getByRole('button', { name: '시작하기' }));
    expect(store().profile.strictDairyFree).toBe(true);
    expect(store().onboarded).toBe(true);
    expect(screen.queryByRole('dialog', { name: '스킨패스 시작하기' })).toBeNull();
    expect(screen.queryByRole('region', { name: '유제품 쉬기 8주' })).toBeNull();
  });

  it('아니요로 마치면 홈에 유제품 쉬기 카드가 보인다', () => {
    store().setTab('home');
    mount();
    skipIntro();
    fireEvent.click(within(welcome()).getByRole('button', { name: '아니요' }));
    fireEvent.click(within(welcome()).getByRole('button', { name: '시작하기' }));
    expect(store().profile.strictDairyFree).toBe(false);
    expect(screen.getByRole('region', { name: '유제품 쉬기 8주' })).toBeTruthy();
    // 시작은 홈의 카드에서 따로 고른다.
    expect(store().dairyBreak).toBeNull();
  });

  it('우유를 피해야 하는지 답하지 않으면 시작하지 않고 묻는다', () => {
    mount();
    skipIntro();
    fireEvent.click(within(welcome()).getByRole('button', { name: '시작하기' }));
    expect(within(welcome()).getByRole('alert').textContent).toBe('우유를 꼭 피해야 하는지 골라 주세요.');
    expect(store().onboarded).toBe(false);
  });

  it('창을 닫으면 설정은 그대로 두고 다시 묻지 않는다', () => {
    mount();
    fireEvent(welcome(), new Event('cancel', { cancelable: true }));
    expect(store().onboarded).toBe(true);
    expect(store().profile.strictDairyFree).toBe(false);
  });

  // 2026-12-28: 점수에 쓰지 않는 피부 타입 질문을 뺐다(프로필에는 남는다). 질문은 하나다.
  it('피부 타입을 묻지 않고, 저장된 피부 타입은 바뀌지 않는다', () => {
    store().updateProfile({ skinType: 'DRY_SENSITIVE' });
    mount();
    skipIntro();
    expect(within(welcome()).queryByText('피부 타입')).toBeNull();
    expect(within(welcome()).queryByRole('button', { name: '지성·여드름' })).toBeNull();
    // 질문(fieldset)은 하나다.
    expect(within(welcome()).getAllByRole('group')).toHaveLength(1);
    fireEvent.click(within(welcome()).getByRole('button', { name: '아니요' }));
    fireEvent.click(within(welcome()).getByRole('button', { name: '시작하기' }));
    expect(store().profile.skinType).toBe('DRY_SENSITIVE');
  });

  it('시작 안내에서는 설치를 권하지 않는다(기록이 쌓인 뒤 홈에서 권한다)', () => {
    mount();
    expect(within(welcome()).queryByText('홈 화면에 추가해 두세요')).toBeNull();
    skipIntro();
    expect(within(welcome()).queryByText('홈 화면에 추가해 두세요')).toBeNull();
  });

  it('마친 뒤에는 다시 열어도 뜨지 않는다', () => {
    store().finishOnboarding({});
    mount();
    expect(screen.queryByRole('dialog', { name: '스킨패스 시작하기' })).toBeNull();
  });
});

describe('처음 카메라 켜기', () => {
  let getUserMedia: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getUserMedia = vi.fn(async () => ({ getTracks: () => [] }) as unknown as MediaStream);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    // jsdom의 play()는 Promise를 돌려주지 않는다. 카메라가 켜진 뒤 useCamera가 play().catch를 부르므로 바꿔 둔다.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  });

  it('새 기기는 카메라를 자동으로 켜지 않고 버튼을 보여 준다', async () => {
    useSkinPassStore.setState({ onboarded: true });
    mount();
    await new Promise((r) => setTimeout(r, 50));
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.queryByText('카메라를 켜고 있습니다')).toBeNull();
    expect(screen.getByText('바코드를 비추면 상품을 찾아 드립니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '카메라 켜기' })).toBeTruthy();
    expect(screen.queryByText(/비춰 주세요|원재료명은 촬영하세요/)).toBeNull();
  });

  it('누르면 켜고 기억한다', async () => {
    useSkinPassStore.setState({ onboarded: true });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '카메라 켜기' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    expect(store().cameraStarted).toBe(true);
  });

  it('한 번 켠 기기는 자동으로 켠다', async () => {
    useSkinPassStore.setState({ onboarded: true, cameraStarted: true });
    mount();
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    expect(screen.getByText(/비춰 주세요|원재료명은 촬영하세요/)).toBeTruthy();
  });
});

describe('프로필의 설치 안내', () => {
  it('홈 화면 앱이 아니면 프로필에도 설치 안내가 있다', () => {
    render(<ProfileView />);
    expect(screen.getByText('홈 화면에 추가해 두세요')).toBeTruthy();
  });
});

describe('홈의 설치 권유', () => {
  const log = (n: number) => ({ id: `l${n}`, name: '시험 상품', consumedAt: new Date().toISOString(), totalScore: 5, axes: { dairy: 0, sugar: 5, carb: 0, fat: 0 } });
  const onHome = (logs: number) => useSkinPassStore.setState({ onboarded: true, tab: 'home', logs: Array.from({ length: logs }, (_, i) => log(i)) });
  const standalone = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)', addEventListener() {}, removeEventListener() {} }));

  it('기록이 1번뿐이면 권하지 않는다', () => {
    onHome(1);
    mount();
    expect(screen.queryByText('홈 화면에 추가해 두세요')).toBeNull();
  });

  it('기록이 2번 쌓이면 홈에서 권하고, 기록이 이 기기에만 있다는 이유를 말한다', () => {
    onHome(2);
    mount();
    const hint = screen.getByRole('region', { name: '홈 화면 설치 안내' });
    expect(within(hint).getByText('홈 화면에 추가해 두세요')).toBeTruthy();
    expect(within(hint).getByText(/이 기기에만 저장/)).toBeTruthy();
  });

  it('닫으면 다시 띄우지 않고, 기기에 저장한다', () => {
    onHome(3);
    const view = mount();
    fireEvent.click(screen.getByRole('button', { name: '설치 안내 닫기' }));
    expect(screen.queryByText('홈 화면에 추가해 두세요')).toBeNull();
    expect(JSON.parse(localStorage.getItem('skinpass') ?? '{}').state.installHintDismissed).toBe(true);
    view.unmount();
    mount();
    expect(screen.queryByText('홈 화면에 추가해 두세요')).toBeNull();
  });

  it('이미 홈 화면 앱으로 열었으면 권하지 않는다', () => {
    standalone();
    onHome(5);
    mount();
    expect(screen.queryByRole('region', { name: '홈 화면 설치 안내' })).toBeNull();
  });

  it('닫았는지는 저장된 true만 믿는다(이전 버전 기기도 한 번은 본다)', () => {
    expect(readInstallHintDismissed(undefined)).toBe(false);
    expect(readInstallHintDismissed({ onboarded: true })).toBe(false);
    expect(readInstallHintDismissed({ installHintDismissed: true })).toBe(true);
    expect(readInstallHintDismissed({ installHintDismissed: 'yes' })).toBe(false);
  });

  it('모든 기록을 지우면 다시 권할 수 있다', () => {
    store().dismissInstallHint();
    store().resetAll();
    expect(store().installHintDismissed).toBe(false);
  });
});
