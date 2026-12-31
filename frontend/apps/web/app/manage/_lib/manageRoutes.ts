import type { ConsoleRoute } from '@/app/_lib/consoleRoutes';

const CLUB = '/manage/clubs/[clubId]';
const RECRUITMENT = `${CLUB}/recruitments/[recruitmentId]`;

/** 뒤로에 목록 필터를 이어 붙이는 한 화면 — ManageMobileHeader 가 주소의 쿼리를 읽는다. */
export const APPLICANT_DETAIL_PATH = `${RECRUITMENT}/applicants/[applicationId]`;

/** 헤더에 한 줄 요약을 다는 화면 — ManageMobileHeader 가 채운다. */
export const JOIN_REQUESTS_PATH = `${CLUB}/members/requests`;
export const FEES_PATH = `${CLUB}/fees`;
export const PHOTOS_PATH = `${CLUB}/photos`;
export const INTERVIEW_PATH = `${RECRUITMENT}/interview`;

/** 운영진 콘솔 화면 표 — 화면을 더하면 여기에도 한 줄을 넣는다(빠지면 console-routes 테스트가 알려 준다). */
export const MANAGE_ROUTES: readonly ConsoleRoute[] = [
  { path: CLUB, title: '대시보드' },

  { path: `${CLUB}/recruitments`, title: '모집 관리' },
  { path: `${CLUB}/recruitments/new`, title: '신규 모집 작성', back: `${CLUB}/recruitments` },
  { path: RECRUITMENT, title: '모집 상세', back: `${CLUB}/recruitments` },
  { path: `${RECRUITMENT}/edit`, title: '모집 수정', back: RECRUITMENT },
  // 아래 셋과 가입 요청은 메뉴로도 바로 가는 화면이라 큰 제목·탭을 두고, 한 단계 위가 분명해 뒤로도 둔다.
  { path: `${RECRUITMENT}/applicants`, title: '지원자 관리', back: RECRUITMENT, expanded: true },
  { path: APPLICANT_DETAIL_PATH, title: '지원자 상세', back: `${RECRUITMENT}/applicants` },
  { path: INTERVIEW_PATH, title: '면접 관리', back: RECRUITMENT, expanded: true },
  { path: `${INTERVIEW_PATH}/rounds/new`, title: '새 면접 라운드 만들기', back: INTERVIEW_PATH },
  { path: `${INTERVIEW_PATH}/rounds/[roundId]`, title: '면접 라운드 상세', back: INTERVIEW_PATH },
  { path: `${RECRUITMENT}/stats`, title: '통계', back: RECRUITMENT, expanded: true },
  { path: `${CLUB}/applicants`, title: '지원현황' },

  { path: `${CLUB}/members`, title: '부원 관리' },
  { path: JOIN_REQUESTS_PATH, title: '가입 요청', back: `${CLUB}/members`, expanded: true },
  { path: `${CLUB}/members/check`, title: '부원 명단 점검', back: CLUB },
  { path: FEES_PATH, title: '회비 관리' },
  { path: `${FEES_PATH}/[billId]/receipt`, title: '회비 납부 영수증', back: FEES_PATH },
  { path: `${CLUB}/facility-bookings`, title: '시설 예약 현황' },
  { path: PHOTOS_PATH, title: '활동 피드' },
  { path: `${CLUB}/info`, title: '동아리 정보' },
];
