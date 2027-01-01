import posthog from 'posthog-js';

import type { College, Grade } from '@duing/types';

/**
 * PostHog 제품 이벤트 레지스트리 — 이벤트명과 속성의 단일 출처.
 *
 * <p>전에는 9개 화면이 각자 `posthog.capture('...', { ... })` 문자열 리터럴을 들고 있어서,
 * 같은 뜻의 속성이 화면마다 다른 이름으로 나가도(또는 오타 하나로 이벤트가 통째로 새 이름이 돼도)
 * 대시보드에 도착하기 전에는 아무도 알 수 없었다. 여기 등재된 이름만 타입이 통과한다.
 *
 * <p><b>와이어 값 불변 계약.</b> 아래 키(이벤트명)와 속성 이름은 이미 대시보드의 인사이트·퍼널·
 * 코호트가 붙잡고 있는 값이다. 바꾸는 순간 과거 데이터와의 연속성이 끊기고 되돌릴 수 없으므로,
 * 리팩터링 편의로 개명하지 않는다. 새 이벤트는 추가만 한다.
 *
 * <p><b>알려진 접두 불일치 1건.</b> `club_application_submitted` 는 도메인 접두(`club_`)를 쓰고
 * `inquiry_submitted` 는 쓰지 않는다. 규칙상으로는 어긋나지만 위 불변 계약이 우선이라 그대로 둔다.
 *
 * <p><b>dev 이중 발화.</b> React StrictMode 가 개발 모드에서 effect 를 두 번 실행하므로, effect 안에서
 * 보내는 이벤트(화면 조회 계열)는 로컬에서 2배로 찍힌다 — 프로덕션 빌드에는 없는 현상이고, `$pageview` 는
 * effect 가 아니라 SDK 가 직접 보내므로 dev 에서도 1회다. 로컬 카운트를 근거로 배선을 고치지 않는다.
 *
 * <p>범위 밖: `identify`/`reset`(신원 수명주기)과 `$` 접두 SDK 내장 이벤트는 여기서 다루지 않는다.
 */
type AnalyticsEvents = {
  user_signed_up: { college: College; grade: Grade };
  /** method 는 카카오 로그인일 때만 붙는다(학번 로그인은 속성 없음 — 기존 와이어 값 그대로). */
  user_logged_in: { remember_me: boolean; method?: 'kakao' };
  /** 카카오 계정을 연결했다. 카카오 회원번호·닉네임은 보내지 않는다. */
  kakao_linked: { source: 'login' | 'settings' };
  /** 속성 없이 발화한다. */
  password_reset_completed: void;
  club_detail_viewed: { club_id: number };
  apply_page_viewed: { recruitment_id: number };
  club_application_submitted: {
    recruitment_id: number;
    club_name: string;
    application_id: number;
  };
  club_favorited: { club_id: number };
  club_unfavorited: { club_id: number };
  inquiry_submitted: { inquiry_id: number; has_attachments: boolean };
  recruitment_created: {
    club_id: number;
    recruitment_id: number;
    application_mode: 'SELF' | 'EXTERNAL';
    use_interview: boolean;
    cloned: boolean;
    /** AI 초안을 요청만 했는지, 적용한 채로 공개했는지. 메모와 초안 내용은 보내지 않는다. */
    ai_draft: 'none' | 'requested' | 'applied';
  };
  /** AI 동아리 추천을 받았거나 실패했다. 고른 답과 적은 문장은 보내지 않는다. */
  ai_recommendation_requested: {
    method: 'cards' | 'wish';
    /** 성공이면 추천한 수, 실패면 null. */
    result_count: number | null;
    /** 실패 종류(오류 코드). 성공이면 null. */
    failure: string | null;
  };
  /** AI 추천 결과에서 동아리를 눌렀다. top = "지금 지원한다면" 한 곳. */
  ai_recommendation_club_opened: { club_id: number; group: 'top' | 'recruiting' | 'not_recruiting' };
};

export type AnalyticsEventName = keyof AnalyticsEvents;

type EventWithoutProperties = {
  [EventName in AnalyticsEventName]: AnalyticsEvents[EventName] extends void ? EventName : never;
}[AnalyticsEventName];
type EventWithProperties = Exclude<AnalyticsEventName, EventWithoutProperties>;

/**
 * 런타임 검증용 이벤트명 집합 — `Record<AnalyticsEventName, true>` 를 거치므로 위 레지스트리에
 * 이벤트를 추가하고 여기 빠뜨리면 타입 검사에서 걸린다(집합만 따로 두면 조용히 어긋난다).
 */
const REGISTERED_EVENTS: Record<AnalyticsEventName, true> = {
  user_signed_up: true,
  user_logged_in: true,
  kakao_linked: true,
  password_reset_completed: true,
  club_detail_viewed: true,
  apply_page_viewed: true,
  club_application_submitted: true,
  club_favorited: true,
  club_unfavorited: true,
  inquiry_submitted: true,
  recruitment_created: true,
  ai_recommendation_requested: true,
  ai_recommendation_club_opened: true,
};

export const ANALYTICS_EVENT_NAMES: ReadonlySet<string> = new Set(Object.keys(REGISTERED_EVENTS));

/**
 * 등재된 이벤트를 PostHog 로 보낸다. 내부는 `posthog.capture` 그대로라 전송 경로·와이어 형태가
 * 직접 호출과 완전히 같다(테스트의 `posthog-js` 모듈 목킹도 그대로 유효하다).
 */
export function captureEvent<EventName extends EventWithProperties>(
  event: EventName,
  properties: AnalyticsEvents[EventName],
): void;
export function captureEvent(event: EventWithoutProperties): void;
export function captureEvent(event: AnalyticsEventName, properties?: Record<string, unknown>): void {
  posthog.capture(event, properties);
}
