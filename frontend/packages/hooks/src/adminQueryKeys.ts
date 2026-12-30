import type {
  AdminApplicantSearchParams,
  AdminAssemblyPhotoKind,
  AdminAssemblyTaxiPotListParams,
  AdminAssemblyVerificationListParams,
  AdminClubActivityEventsParams,
  AdminClubMemberHistoryParams,
  AdminClubSearchParams,
  AdminRecruitmentSearchParams,
  AdminReportSearchParams,
  AdminSuccessionSearchParams,
  AdminUserSearchParams,
  AdminPromotionRequestSearchParams,
  AdminPromotionSearchParams,
  AdminBookingQueueParams,
  ClubEventListParams,
  SubmissionCandidatesParams,
  SubmissionBatchListParams,
  AdminFeeClubSearchParams,
  AdminFeePeriodParams,
  AdminFeeBillSearchParams,
  AdminFeePaymentSearchParams,
  AdminFeeAuditLogSearchParams,
  FeeAuditCommentKind,
  AdminCrawlReservationParams,
} from '@duing/types';

export const adminQueryKeys = {
  all: ['admin'] as const,
  // 사이드바 뱃지 — 각 도메인 처리 뮤테이션이 성공하면 이 키만 무효화해 뱃지를 즉시 줄인다.
  pendingCounts: () => ['admin', 'pending-counts'] as const,
  // 총동연 홈 처리 대기 추이 — pendingCounts 접두 아래라, 처리 뮤테이션의 pendingCounts 무효화가 추이(접수·처리 숫자)도 다시 불러온다.
  pendingTrend: () => ['admin', 'pending-counts', 'trend'] as const,
  // 총동연 홈 자동 작업 상태 — pending-counts 접두에 두지 않는다(처리 동작과 무관해 무효화 대상이 아니다).
  jobStatuses: () => ['admin', 'job-statuses'] as const,
  // 총동연 주간 브리핑 '한 주 돌아보기' — 주마다 따로 캐시한다. 끝난 주 기록이라 처리 뮤테이션과 무관해 pending-counts 접두에 두지 않는다.
  weeklyBriefing: (weekStart: string) => [...adminQueryKeys.all, 'weekly-briefing', weekStart] as const,
  // 학기별 사용자 정보 확인 팝업 — 설정·현황이 한 응답이라 파라미터 축이 없다. 저장 성공 시 이 키만 무효화한다.
  profileCheck: () => [...adminQueryKeys.all, 'profile-check'] as const,
  clubsAll: ['admin', 'clubs'] as const,
  // 시설 예약 오픈일(총동연) — 오픈일 변경 성공 시 이 접두사 전체를 무효화한다.
  facilitiesAll: ['admin', 'facilities'] as const,
  facilities: () => [...adminQueryKeys.facilitiesAll, 'list'] as const,
  // 크롤 예약 현황(전면 차단 설계 §3.6) — 플래그 토글 성공 시 전체 무효화(facilityCrawlAll)
  facilityCrawlAll: ['admin', 'facility-crawl'] as const,
  facilityCrawlReservations: (params: AdminCrawlReservationParams) =>
    [...adminQueryKeys.facilityCrawlAll, 'reservations', params] as const,
  clubsList: (params: AdminClubSearchParams) =>
    [...adminQueryKeys.clubsAll, 'list', params] as const,
  // 공지 '특정 동아리' 선택용 운영 중 동아리 전부(배열) — clubsList 의 페이지 객체와 모양이 달라 키를 나눈다. clubsAll 아래라 동아리 변경 무효화가 닿는다.
  clubsActiveAll: () => [...adminQueryKeys.clubsAll, 'active-all'] as const,
  clubsDetail: (clubId: number) =>
    [...adminQueryKeys.clubsAll, 'detail', clubId] as const,
  clubMembers: (clubId: number) =>
    [...adminQueryKeys.clubsAll, 'members', clubId] as const,
  // 총동연 상세 '신청 자료' — clubsAll 아래라 승인·거절(useUpdateClubStatusMutation 의 clubsAll 무효화)이 이 쿼리도 다시 받는다(스펙 §8-4).
  clubRegistration: (clubId: number) =>
    [...adminQueryKeys.clubsAll, 'registration', clubId] as const,
  // 총동연 홈 동아리 현황 — clubsAll 아래라 동아리 상태 변경·폐쇄·생성 등의 clubsAll 무효화가 카드도 다시 부른다
  // (정보 수정처럼 신호와 무관한 무효화도 덮지만 165행 규모라 받아들인다 — 동아리 신호 스펙 §8-1).
  clubSignals: () => [...adminQueryKeys.clubsAll, 'signals'] as const,
  // 캘린더용 전 동아리 일정. 'admin' 접두사가 있어 동아리별 키(clubEventKeys)와 겹치지 않는다.
  clubEventsAll: ['admin', 'club-events'] as const,
  clubEventsList: (params: ClubEventListParams) =>
    [...adminQueryKeys.clubEventsAll, 'list', params] as const,
  usersAll: ['admin', 'users'] as const,
  usersSearch: (params: AdminUserSearchParams) =>
    [...adminQueryKeys.usersAll, 'search', params] as const,
  usersDetail: (userId: number) =>
    [...adminQueryKeys.usersAll, 'detail', userId] as const,
  reportsAll: ['admin', 'reports'] as const,
  reportsList: (params: AdminReportSearchParams) =>
    [...adminQueryKeys.reportsAll, 'list', params] as const,
  reportsDetail: (reportId: number) =>
    [...adminQueryKeys.reportsAll, 'detail', reportId] as const,
  recruitmentsAll: ['admin', 'recruitments'] as const,
  recruitmentsList: (params: AdminRecruitmentSearchParams) =>
    [...adminQueryKeys.recruitmentsAll, 'list', params] as const,
  recruitmentsDetail: (recruitmentId: number) =>
    [...adminQueryKeys.recruitmentsAll, 'detail', recruitmentId] as const,
  recruitmentsApplications: (recruitmentId: number, params: AdminApplicantSearchParams) =>
    [...adminQueryKeys.recruitmentsAll, 'applications', recruitmentId, params] as const,
  // 지원서 상세도 모집 접두사 아래에 둔다 — 강제 마감 뒤 한 번의 무효화로 함께 되살아난다.
  applicationsDetail: (applicationId: number) =>
    [...adminQueryKeys.recruitmentsAll, 'application-detail', applicationId] as const,
  // 이번 주 기간 끝나는 모집 — 모집 접두 아래라 강제 마감 뒤 recruitmentsAll 무효화가 이 줄도 다시 불러온다.
  closingRecruitments: () => [...adminQueryKeys.recruitmentsAll, 'closing-this-week'] as const,
  leaderSuccessionAll: ['admin', 'leader-succession'] as const,
  leaderSuccessionList: (params: AdminSuccessionSearchParams) =>
    [...adminQueryKeys.leaderSuccessionAll, 'list', params] as const,
  leaderSuccessionDetail: (requestId: number) =>
    [...adminQueryKeys.leaderSuccessionAll, 'detail', requestId] as const,
  clubMemberHistory: (clubId: number, params: AdminClubMemberHistoryParams) =>
    ['admin', 'club-member-history', clubId, params] as const,
  // 동아리 한 곳의 활동 이력 전체 — 상태 변경·폐쇄 뮤테이션이 이 접두사로 무효화한다.
  clubActivityEventsAll: (clubId: number) => ['admin', 'club-activity-events', clubId] as const,
  clubActivityEvents: (clubId: number, params: AdminClubActivityEventsParams) =>
    [...adminQueryKeys.clubActivityEventsAll(clubId), params] as const,
  // 동아리 한 곳의 가입 링크 목록 — 페이지네이션·필터가 없어 파라미터 축이 없다.
  clubJoinCodes: (clubId: number) => ['admin', 'club-join-codes', clubId] as const,
  promotionRequestsAll: ['admin', 'promotion-requests'] as const,
  promotionRequestsList: (params: AdminPromotionRequestSearchParams) =>
    [...adminQueryKeys.promotionRequestsAll, 'list', params] as const,
  promotionRequestsDetail: (requestId: number) =>
    [...adminQueryKeys.promotionRequestsAll, 'detail', requestId] as const,
  promotionsAll: ['admin', 'promotions'] as const,
  promotionsList: (params: AdminPromotionSearchParams) =>
    [...adminQueryKeys.promotionsAll, 'list', params] as const,
  promotionsDetail: (promotionId: number) =>
    [...adminQueryKeys.promotionsAll, 'detail', promotionId] as const,
  facilityBookingsAll: ['admin', 'facility-bookings'] as const,
  facilityBookingQueue: (params: AdminBookingQueueParams) =>
    [...adminQueryKeys.facilityBookingsAll, 'queue', params] as const,
  facilityBookingDetail: (bookingId: number) =>
    [...adminQueryKeys.facilityBookingsAll, 'detail', bookingId] as const,
  facilityBookingSummary: () => [...adminQueryKeys.facilityBookingsAll, 'summary'] as const,
  // 주간 브리핑 시설 히트맵 — 시설 예약 접두 아래라 승인·반려·취소 뮤테이션의 facilityBookingsAll 무효화가 이번 주 칸도 다시 불러온다.
  weeklyFacilityHeatmap: (weekStart: string) =>
    [...adminQueryKeys.facilityBookingsAll, 'weekly-heatmap', weekStart] as const,
  facilitySubmissionAll: ['admin', 'facility-submission'] as const,
  facilitySubmissionCandidates: (params: SubmissionCandidatesParams) =>
    [...adminQueryKeys.facilitySubmissionAll, 'candidates', params] as const,
  facilitySubmissionBatches: (params: SubmissionBatchListParams) =>
    [...adminQueryKeys.facilitySubmissionAll, 'batches', params] as const,
  facilitySubmissionBatchDetail: (batchId: number) =>
    [...adminQueryKeys.facilitySubmissionAll, 'batch-detail', batchId] as const,
  // 회비 감사. 상세(detail) 조회는 호출마다 열람 감사 이벤트를 남기므로 feesAll 통째 무효화는 하지 않는다 —
  // 의견 작성 후에는 comments·dashboard 접두사만 골라 무효화한다.
  feesAll: ['admin', 'fees'] as const,
  feesList: (params: AdminFeeClubSearchParams) =>
    [...adminQueryKeys.feesAll, 'list', params] as const,
  feesDashboard: (params: AdminFeePeriodParams) =>
    [...adminQueryKeys.feesAll, 'dashboard', params] as const,
  feesDetail: (clubId: number, params: AdminFeePeriodParams) =>
    [...adminQueryKeys.feesAll, 'detail', clubId, params] as const,
  feesPolicies: (clubId: number, params: AdminFeePeriodParams) =>
    [...adminQueryKeys.feesAll, 'policies', clubId, params] as const,
  feesBills: (clubId: number, params: AdminFeeBillSearchParams) =>
    [...adminQueryKeys.feesAll, 'bills', clubId, params] as const,
  feesPayments: (clubId: number, params: AdminFeePaymentSearchParams) =>
    [...adminQueryKeys.feesAll, 'payments', clubId, params] as const,
  feesAccount: (clubId: number) => [...adminQueryKeys.feesAll, 'account', clubId] as const,
  feesAuditLogs: (clubId: number, params: AdminFeeAuditLogSearchParams) =>
    [...adminQueryKeys.feesAll, 'audit-logs', clubId, params] as const,
  feesAnomalies: (clubId: number, params: AdminFeePeriodParams) =>
    [...adminQueryKeys.feesAll, 'anomalies', clubId, params] as const,
  // kind 별 목록이 따로 캐시되므로 무효화는 kind 자리 앞까지(clubId)를 접두사로 잡는다.
  feesComments: (clubId: number, kind?: FeeAuditCommentKind) =>
    [...adminQueryKeys.feesAll, 'comments', clubId, kind ?? 'ALL'] as const,
  // 학생총회 — 안내·정족수·선결제·공지가 한 응답이다. 인증·택시팟은 저장과 무관해 이 키의 접두를 쓰지 않는다.
  assembly: () => ['admin', 'assembly'] as const,
  assemblyVerificationsAll: ['admin', 'assembly-verifications'] as const,
  assemblyVerifications: (params: AdminAssemblyVerificationListParams) =>
    [...adminQueryKeys.assemblyVerificationsAll, params] as const,
  // 사진은 목록 접두 밖에 둔다 — 승인·거절 뒤 목록 무효화가 방금 지워진 사진을 다시 부르지 않게.
  assemblyVerificationPhoto: (verificationId: number, kind: AdminAssemblyPhotoKind) =>
    ['admin', 'assembly-verification-photo', verificationId, kind] as const,
  assemblyTaxiPotsAll: ['admin', 'assembly-taxi-pots'] as const,
  assemblyTaxiPots: (params: AdminAssemblyTaxiPotListParams) =>
    [...adminQueryKeys.assemblyTaxiPotsAll, params] as const,
};
