import { isKakaoLoginEnabled } from '@/app/_lib/kakaoLoginEnabled';

/**
 * 공용 PC 안내 — 두잉에서 로그아웃해도 브라우저의 카카오 로그인은 남아, 다음 사람이 카카오 버튼만 눌러 내 계정으로 들어올 수 있다.
 * 이 브라우저에서 카카오로 로그인했거나 연결한 회원이 로그아웃한 직후에만 한 번 알린다.
 */

// 다른 탭에서 로그아웃해도 알 수 있게 브라우저 전체에 둔다.
const KAKAO_USED_KEY = 'duing.kakao.used';
// 로그아웃한 탭만 읽게 탭마다 따로인 sessionStorage 에 둔다 — 다른 두잉 탭도 로그아웃을 알아채면 새로고침한다.
const PENDING_NOTICE_KEY = 'duing.kakao.logout-notice';

const KAKAO_ACCOUNT_URL = 'https://accounts.kakao.com/';

type AddToast = (
  message: string,
  options: { durationMs: number; action: { label: string; onClick: () => void } },
) => void;

/** 지금 로그인한 계정으로 카카오를 썼는지 적는다. 저장하지 못하면 안내가 뜨지 않을 뿐이다. */
export function recordKakaoUse(used: boolean): void {
  try {
    if (used) window.localStorage.setItem(KAKAO_USED_KEY, '1');
    else window.localStorage.removeItem(KAKAO_USED_KEY);
  } catch {
    // 저장소 차단 — 안내를 건너뛴다.
  }
}

function takeFlag(storage: () => Storage, key: string): boolean {
  try {
    const flagged = storage().getItem(key) !== null;
    storage().removeItem(key);
    return flagged && isKakaoLoginEnabled();
  } catch {
    return false;
  }
}

function showNotice(addToast: AddToast): void {
  // 읽기 전에 사라지지 않게 닫을 때까지 남긴다.
  addToast('공용 PC라면 카카오 계정에서도 로그아웃해 주세요. 남아 있으면 다음 사람이 내 계정으로 들어올 수 있어요.', {
    durationMs: 0,
    action: { label: '카카오계정 열기', onClick: () => window.open(KAKAO_ACCOUNT_URL, '_blank', 'noopener') },
  });
}

/** 로그아웃한 뒤 문서를 새로 열지 않는 화면(상단 사용자 메뉴)에서 바로 알린다. */
export function showKakaoLogoutNotice(addToast: AddToast): void {
  if (takeFlag(() => window.localStorage, KAKAO_USED_KEY)) showNotice(addToast);
}

/** 로그아웃한 뒤 문서를 새로 여는 화면에서, 이동하기 직전에 불러 다음 문서로 안내를 넘긴다. */
export function deferKakaoLogoutNotice(): void {
  if (!takeFlag(() => window.localStorage, KAKAO_USED_KEY)) return;
  try {
    window.sessionStorage.setItem(PENDING_NOTICE_KEY, '1');
  } catch {
    // 저장소 차단 — 안내를 건너뛴다.
  }
}

/** 새 문서에서, 넘겨받은 안내가 있으면 한 번 알린다. */
export function showDeferredKakaoLogoutNotice(addToast: AddToast): void {
  if (takeFlag(() => window.sessionStorage, PENDING_NOTICE_KEY)) showNotice(addToast);
}
