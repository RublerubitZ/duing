import type { ConsoleRoute } from '@/app/_lib/consoleRoutes';

/** 뒤로가 제출 상태에 따라 달라지는 한 화면 — AdminMobileBar 가 배치 상세를 읽어 정한다. */
export const SUBMISSION_BATCH_PATH = '/admin/facility-bookings/submission/[batchId]';

/** 뒤로가 고른 기간을 물고 가는 화면 — AdminMobileBar 가 주소를 읽어 정한다. */
export const FEE_DETAIL_PATH = '/admin/fees/[clubId]';

/** 헤더에 '새 동아리' 버튼을 두는 화면 — AdminMobileBar 가 채운다. */
export const CLUBS_PATH = '/admin/clubs';

/** 총동연 콘솔 화면 표 — 화면을 더하면 여기에도 한 줄을 넣는다(빠지면 console-routes 테스트가 알려 준다). */
export const ADMIN_ROUTES: readonly ConsoleRoute[] = [
  { path: '/admin', title: '대시보드' },
  { path: '/admin/weekly-briefing', title: '주간 브리핑' },

  { path: CLUBS_PATH, title: '동아리 관리' },
  { path: '/admin/clubs/new', title: '새 동아리 등록', back: '/admin/clubs' },
  { path: '/admin/clubs/[clubId]', title: '동아리 상세', back: '/admin/clubs' },
  { path: '/admin/clubs/[clubId]/activity-log', title: '동아리 활동 이력', back: '/admin/clubs/[clubId]' },
  { path: '/admin/clubs/[clubId]/join-codes', title: '가입 링크', back: '/admin/clubs/[clubId]' },
  { path: '/admin/clubs/[clubId]/member-history', title: '동아리 권한 변경 이력', back: '/admin/clubs/[clubId]' },

  { path: '/admin/facility-bookings', title: '시설 예약 관리' },
  { path: SUBMISSION_BATCH_PATH, title: '제출 목록 상세', back: '/admin/facility-bookings?tab=archive' },
  {
    path: '/admin/facility-bookings/submission/[batchId]/transcribe',
    title: '제출 정보 보기',
    back: '/admin/facility-bookings?tab=ready',
  },

  { path: '/admin/recruitments', title: '모집 관리' },
  { path: '/admin/recruitments/[recruitmentId]', title: '모집 상세', back: '/admin/recruitments' },
  { path: '/admin/fees', title: '회비 감사' },
  { path: FEE_DETAIL_PATH, title: '회비 감사 상세', back: '/admin/fees' },
  { path: '/admin/leader-succession', title: '회장 승계 관리' },
  { path: '/admin/leader-succession/[requestId]', title: '승계 요청 상세', back: '/admin/leader-succession' },
  { path: '/admin/bank-matching', title: 'BANK 자동매칭 등록' },

  { path: '/admin/assembly', title: '학생총회' },
  { path: '/admin/notices', title: '공지 관리' },
  { path: '/admin/notices/new', title: '새 공지 작성', back: '/admin/notices' },
  { path: '/admin/notices/[noticeId]/edit', title: '공지 수정', back: '/admin/notices' },
  { path: '/admin/faqs', title: 'FAQ 관리' },
  { path: '/admin/faqs/new', title: '새 FAQ 작성', back: '/admin/faqs' },
  { path: '/admin/faqs/[faqId]/edit', title: 'FAQ 수정', back: '/admin/faqs' },
  { path: '/admin/inquiries', title: '1:1 문의' },
  { path: '/admin/inquiries/[inquiryId]', title: '1:1 문의 상세', back: '/admin/inquiries' },
  { path: '/admin/global-events', title: '글로벌 이벤트 관리' },
  { path: '/admin/global-events/new', title: '새 글로벌 이벤트', back: '/admin/global-events' },
  { path: '/admin/global-events/[eventId]/edit', title: '글로벌 이벤트 수정', back: '/admin/global-events' },
  { path: '/admin/reports', title: '신고 관리' },
  { path: '/admin/reports/[reportId]', title: '신고 상세', back: '/admin/reports' },
  { path: '/admin/users', title: '회원 관리' },
  { path: '/admin/profile-check', title: '정보 확인 팝업' },
  { path: '/admin/promotion-requests', title: '홍보 요청 관리' },
  { path: '/admin/promotion-requests/[requestId]', title: '홍보 요청 상세', back: '/admin/promotion-requests' },
  { path: '/admin/promotions', title: '홍보 배너 관리' },
  { path: '/admin/promotions/new', title: '배너 등록', back: '/admin/promotions' },
  { path: '/admin/promotions/[promotionId]/edit', title: '배너 수정', back: '/admin/promotions' },
];
