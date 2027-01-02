import ky, { HTTPError, type KyInstance, type ResponsePromise } from 'ky';
import { notifyUnauthorized } from './unauthorized-context';
import type {
  InterviewRoundCandidate,
  InterviewRoundSummary,
  InterviewRoundDetail,
  CreateInterviewRoundPayload,
  CreateInterviewRoundResult,
  CreateRoundSlotsPayload,
  CreateRoundSlotsResult,
  UpdateInterviewRoundPayload,
  AvailabilityRequestResult,
  ApplicantInterviewView,
  RespondAvailabilityPayload,
  RoundAutoAssignResult,
  RoundConfirmResult,
  UpdateInterviewSlotPayload,
  InterviewRoundStatus,
} from '@duing/types';
import type {
  SubmitSuccessionRequestPayload,
  LatestLeaderSuccessionRequest,
  SubmitReportPayload,
  SubmitPromotionRequestPayload,
  LatestPromotionRequest,
  ClubRegistrationNameAvailability,
  MyClubRegistrationDetail,
  MyClubRegistrationSummary,
  SubmitClubRegistrationPayload,
  ApiResponse,
  PageResponse,
  ClubDetail,
  ClubMember,
  ClubMemberExportRow,
  ClubMemberPhone,
  JoinCodeSummary,
  JoinCodeCheck,
  CreateJoinCodePayload,
  CreateClubInviteCodePayload,
  JoinRequestStatus,
  JoinRequestSummary,
  JoinRequestDetail,
  JoinRequestPhone,
  DecideJoinRequestPayload,
  JoinRequestDecisionResponse,
  BulkApproveJoinRequestsPayload,
  BulkApproveResult,
  ClubPhoto,
  ClubRecommendation,
  ClubSearchParams,
  ClubStats,
  ClubSummary,
  RecordClubViewPayload,
  CreateClubPayload,
  CreateClubRecommendationPayload,
  CreateRecruitmentAiDraftPayload,
  CreateRecruitmentPayload,
  LoginPayload,
  LoginResult,
  WebLoginResult,
  KakaoLinkStatus,
  KakaoLinkTicket,
  KakaoLoginPayload,
  KakaoLoginResult,
  LinkKakaoPayload,
  ManagedClub,
  MyApplicationDetail,
  ApplicantDetail,
  ApplicantPhone,
  RecruitmentAiDraft,
  RecruitmentDetail,
  RecruitmentSummary,
  RecruitmentClosedViaItem,
  UpdateRecruitmentPayload,
  SignupPayload,
  UpdateProfilePayload,
  ProfileCheckStatus,
  ConfirmProfileCheckPayload,
  ChangePasswordPayload,
  StartPhoneVerificationPayload,
  PhoneVerificationSession,
  PhoneVerificationStatus,
  ChangePhonePayload,
  RequestPasswordResetPayload,
  PasswordResetSession,
  CompletePasswordResetPayload,
  SubmitApplicationPayload,
  UpdateApplicationStatusPayload,
  UpdateClubPayload,
  UpdateClubStatusPayload,
  UpdateClubCentralClubPayload,
  UpdateClubFacilitySecuredTimeTargetPayload,
  CloseClubPayload,
  Applicant,
  ApplicantsFilters,
  ApplicantNeighbors,
  UpsertApplicationEvaluationPayload,
  ApplicationScope,
  ApplicationSummary,
  MyClubSummary,
  MySession,
  BulkUpdateApplicationStatusPayload,
  BulkUpdateApplicationStatusResult,
  BulkUpdateClubMembersPayload,
  BulkUpdateClubMembersResult,
  User,
  StatsSummary,
  StatsDailyPoint,
  StatsFunnel,
  FavoriteClub,
  FavoriteIds,
  ApplicationDraft,
  UpsertDraftPayload,
  Notification,
  NoticeCardItem,
  NoticeDetail,
  NoticeCategory,
  NoticeSource,
  CreateClubPhotoPayload,
  UpdateClubPhotoPayload,
  ReorderClubPhotosPayload,
  ClubHeroActivity,
  CreateHeroActivityPayload,
  UpdateHeroActivityPayload,
  ReorderHeroActivitiesPayload,
  TransferLeaderResult,
  UpdateMemberRolePayload,
  FileUploadResult,
  FilePurpose,
  PromotionCard,
  MyClubMembership,
  CreateClubNoticePayload,
  UpdateClubNoticePayload,
  ClubNoticeDetail,
  AdminClubEventCard,
  ClubEventCard,
  ClubEventDetail,
  ClubEventListParams,
  CreateClubEventPayload,
  UpdateClubEventPayload,
  GlobalEventCard,
  GlobalEventDetail,
  GlobalEventListParams,
  FeePolicy,
  FeeBill,
  MyFee,
  GenerateBillsResult,
  CreateFeePolicyPayload,
  UpdateFeePolicyPayload,
  GenerateBillsPayload,
  BillSearchParams,
  MyFeeSearchParams,
  FeeAccount,
  FeeAccountPayload,
  Payment,
  RecordPaymentPayload,
  Receipt,
  FeeBillSummary,
  FeeSummaryParams,
  BankTransaction,
  BankTransactionSearchParams,
  BankMatchingStatus,
  SyncResult,
  SyncBankTransactionsPayload,
  CashbookEntry,
  CashbookSummary,
  CashbookSearchParams,
  CreateCashbookEntryPayload,
  UpdateCashbookEntryPayload,
  PublicActivityFeed,
  PublicActivityListParams,
  FacilitySummary,
  FacilityUsageResponse,
  FacilityDetailResponse,
  FacilityAvailabilityResponse,
  PurposePreset,
  CreateFacilityBookingPayload,
  CreateFacilityBookingResult,
  BookingStatus,
  FacilityBookingSummary,
  FacilityBookingDetail,
  FederationFaqCategory,
  FederationFaqItem,
  FederationFaqFeedbackPayload,
  FederationInquiryStatus,
  FederationInquirySummary,
  FederationInquiryDetail,
  CreateFederationInquiryPayload,
  UpdateFederationInquiryPayload,
} from '@duing/types';
import { clearToken, readToken, writeToken } from './token';
import { blockedRequestMessage, isKnownOffline } from './connectivity';
import { createRefreshCoordinator } from './refresh-coordinator';
import type { RefreshOutcome } from './refresh-coordinator';
import {
  ApiError,
  BLOB_BODY_READ_TIMEOUT_MS,
  JSON_BODY_READ_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  cleanParams,
  readBodyWithTimeout,
  toApiError,
  unwrap,
  unwrapNullable,
} from './http';
import { createAdminApi, type AdminApi } from './domains/admin';
import { createAssemblyApi, type AssemblyApi } from './domains/assembly';

// 공통 HTTP 원시값(ApiError·언래퍼·타임아웃 상수·cleanParams)은 http.ts 로 옮겼지만,
// 소비자와 테스트가 '../src/client' 경로로 잡아 온 표면은 재수출로 그대로 유지한다.
export * from './http';

export type DuingApiClient = {
  auth: {
    signup(payload: SignupPayload): Promise<number>;
    login(payload: LoginPayload): Promise<User>;
    /** 웹(쿠키) 전용. 연결된 회원이면 쿠키로 세션이 열린다. */
    kakaoLogin(payload: KakaoLoginPayload): Promise<KakaoLoginResult>;
    /** 세션을 만들지 않고 연결 증표만 받는다(설정 화면의 연결용). */
    issueKakaoLinkTicket(code: string): Promise<KakaoLinkTicket>;
    startPhoneVerification(
      payload: StartPhoneVerificationPayload,
      includeQr: boolean,
    ): Promise<PhoneVerificationSession>;
    getPhoneVerificationStatus(verificationToken: string): Promise<PhoneVerificationStatus>;
    requestPasswordReset(
      payload: RequestPasswordResetPayload,
      includeQr: boolean,
    ): Promise<PasswordResetSession>;
    completePasswordReset(payload: CompletePasswordResetPayload): Promise<void>;
    logout(): Promise<void>;
  };
  users: {
    me(): Promise<User>;
    myApplications(scope?: ApplicationScope): Promise<ApplicationSummary[]>;
    myClubs(): Promise<MyClubSummary[]>;
    updateProfile(payload: UpdateProfilePayload): Promise<void>;
    changePassword(payload: ChangePasswordPayload): Promise<void>;
    linkKakao(payload: LinkKakaoPayload): Promise<void>;
    kakaoLink(): Promise<KakaoLinkStatus>;
    unlinkKakao(): Promise<void>;
    startPhoneChangeVerification(
      payload: StartPhoneVerificationPayload,
      includeQr: boolean,
    ): Promise<PhoneVerificationSession>;
    changePhone(payload: ChangePhonePayload): Promise<void>;
    withdraw(): Promise<void>;
    sessions(): Promise<MySession[]>;
    revokeSession(sessionId: number): Promise<void>;
    logoutAllSessions(): Promise<void>;
    /** 학기별 정보 확인 팝업 상태 — 띄울 게 없어도 200 + { pending: false }. */
    profileCheck(): Promise<ProfileCheckStatus>;
    confirmProfileCheck(payload: ConfirmProfileCheckPayload): Promise<void>;
  };
  clubs: {
    list(params?: ClubSearchParams): Promise<PageResponse<ClubSummary>>;
    /** 공개 통계(총 수·모집중 수·카테고리별 수)를 한 번에. */
    stats(): Promise<ClubStats>;
    detail(clubId: number): Promise<ClubDetail>;
    /** 상세 조회 1건 기록(관심도 집계). 실패해도 화면에 영향을 주지 않는 fire-and-forget 용도다. */
    recordView(clubId: number, payload: RecordClubViewPayload): Promise<void>;
    /** AI 동아리 추천. 저장하지 않고, 부를 때마다 하루 횟수를 쓴다. */
    recommend(payload: CreateClubRecommendationPayload): Promise<ClubRecommendation>;
    create(payload: CreateClubPayload): Promise<number>;
    update(clubId: number, payload: UpdateClubPayload): Promise<ClubDetail>;
    updateStatus(clubId: number, payload: UpdateClubStatusPayload): Promise<void>;
    updateCentralClub(clubId: number, payload: UpdateClubCentralClubPayload): Promise<void>;
    updateFacilitySecuredTimeTarget(
      clubId: number,
      payload: UpdateClubFacilitySecuredTimeTargetPayload,
    ): Promise<void>;
    close(clubId: number, payload: CloseClubPayload): Promise<void>;
    photos(clubId: number): Promise<ClubPhoto[]>;
    createPhoto(clubId: number, payload: CreateClubPhotoPayload): Promise<ClubPhoto>;
    updatePhoto(clubId: number, photoId: number, payload: UpdateClubPhotoPayload): Promise<void>;
    reorderPhotos(clubId: number, payload: ReorderClubPhotosPayload): Promise<ClubPhoto[]>;
    deletePhoto(clubId: number, photoId: number): Promise<void>;
    heroActivities(clubId: number): Promise<ClubHeroActivity[]>;
    createHeroActivity(clubId: number, payload: CreateHeroActivityPayload): Promise<ClubHeroActivity>;
    updateHeroActivity(
      clubId: number,
      heroActivityId: number,
      payload: UpdateHeroActivityPayload,
    ): Promise<void>;
    reorderHeroActivities(
      clubId: number,
      payload: ReorderHeroActivitiesPayload,
    ): Promise<ClubHeroActivity[]>;
    deleteHeroActivity(clubId: number, heroActivityId: number): Promise<void>;
    members(clubId: number): Promise<ClubMember[]>;
    // memberIds 를 주면 그 멤버만 내려온다(화면 필터 결과 범위) — 생략하면 전체.
    membersExport(
      clubId: number,
      includePhone: boolean,
      memberIds?: number[],
    ): Promise<ClubMemberExportRow[]>;
    // 원본 연락처. 회장 전용이며 호출 자체가 백엔드 감사 로그로 남는다 — 화면에 필요할 때만 부른다.
    memberPhone(clubId: number, memberId: number): Promise<ClubMemberPhone>;
    updateMemberRole(clubId: number, memberId: number, payload: UpdateMemberRolePayload): Promise<void>;
    // generation=null 이면 기수를 비운다(클리어). LEADER 전용(OFFICER 403).
    updateMemberGeneration(
      clubId: number,
      memberId: number,
      payload: { generation: number | null },
    ): Promise<void>;
    removeMember(clubId: number, memberId: number): Promise<void>;
    // 부원 일괄 승급·강등·기수 변경·탈퇴 — 일부만 실패해도 200 이고 실패한 부원과 사유가 담겨 온다. 한 번에 최대 500명.
    bulkUpdateMembers(
      clubId: number,
      payload: BulkUpdateClubMembersPayload,
    ): Promise<BulkUpdateClubMembersResult>;
    leaveClub(clubId: number): Promise<void>;
    transferLeader(clubId: number, memberId: number): Promise<TransferLeaderResult>;
    recruitmentsByClub(clubId: number): Promise<RecruitmentSummary[]>;
    managedByMe(): Promise<ManagedClub[]>;
    // 동아리원 회비 입금 계좌 조회. 미등록 시 404 — 호출부(훅)가 ApiError 로 빈 상태를 판별한다.
    feeAccount(clubId: number): Promise<FeeAccount>;
  };
  joinCodes: {
    // 코드는 모집에 귀속된다 — 같은 동아리라도 모집마다 활성 코드가 따로 있다(스펙 v2 §4.3).
    // 기존 활성 코드가 있으면 폐기 후 새로 만드는 원자 재생성이고, 자체 폼 모집이거나
    // 모집이 실질 진행 중이 아니면 409 다(스펙 v2 §4.2).
    createForRecruitment(
      clubId: number,
      recruitmentId: number,
      payload: CreateJoinCodePayload,
    ): Promise<JoinCodeSummary>;
    // 활성 코드가 없으면 200 + data:null 이 정상 응답이라 null 을 그대로 돌려준다.
    // 만료된 코드도 폐기 전이면 활성으로 내려온다 — 사용 가능 판정은 호출부 몫이다.
    // 상태 카드용 누적/대기 수치(totalRequestCount·pendingCount)도 이 응답에 함께 담긴다.
    getActiveForRecruitment(
      clubId: number,
      recruitmentId: number,
    ): Promise<JoinCodeSummary | null>;
    revokeForRecruitment(
      clubId: number,
      recruitmentId: number,
      joinCodeId: number,
    ): Promise<void>;
    // 부원 초대 링크는 모집이 아니라 동아리에 귀속된다 — 동아리당 활성 링크 1개이고, 기존 활성
    // 링크가 있으면 폐기 후 새로 만드는 원자 재생성이다(동시 생성 경쟁만 409).
    createClubInvite(clubId: number, payload: CreateClubInviteCodePayload): Promise<JoinCodeSummary>;
    // 활성 초대 링크가 없으면 200 + data:null 이 정상 응답이라 null 을 그대로 돌려준다.
    // 만료된 링크도 폐기 전이면 활성으로 내려온다 — 사용 가능 판정은 호출부 몫이다.
    getActiveClubInvite(clubId: number): Promise<JoinCodeSummary | null>;
    // 이미 폐기된 링크도 204(멱등). 없는 링크·모집 링크·타 동아리 링크는 404(열거 차단).
    revokeClubInvite(clubId: number, joinCodeId: number): Promise<void>;
    listRequests(clubId: number, status: JoinRequestStatus): Promise<JoinRequestSummary[]>;
    // 전화번호는 마스킹(phoneMasked)으로만 담긴다 — 목록에는 아예 없고, 원본은 getRequestPhone 뿐이다.
    getRequestDetail(clubId: number, joinRequestId: number): Promise<JoinRequestDetail>;
    // 원본 번호 열람. 서버가 감사 행을 남기고 분당 열람 한도를 소모하므로 사용자가 요청한 순간에만 호출한다.
    getRequestPhone(clubId: number, joinRequestId: number): Promise<JoinRequestPhone>;
    // 승인 요청이라도 이미 가입된 회원이면 AUTO_REJECTED 로 돌아오므로 204 가 아닌 본문을 읽는다.
    decideRequest(
      clubId: number,
      joinRequestId: number,
      payload: DecideJoinRequestPayload,
    ): Promise<JoinRequestDecisionResponse>;
    bulkApproveRequests(
      clubId: number,
      payload: BulkApproveJoinRequestsPayload,
    ): Promise<BulkApproveResult>;
    // 학생용 코드 확인 — 비로그인도 호출할 수 있는 공개 조회다. 없는 코드는 404 로 떨어진다.
    check(code: string): Promise<JoinCodeCheck>;
    // 학생용 가입 요청 — 인증 필수(401). 사용 불가·이미 가입·대기 중은 모두 409 이고
    // 사유는 서버 message 로만 구분되므로 호출부가 그 문구를 그대로 보여준다.
    createRequest(code: string): Promise<void>;
  };
  files: {
    upload(file: File, purpose: FilePurpose): Promise<FileUploadResult>;
  };
  recruitments: {
    calendar(yearMonth: string): Promise<RecruitmentSummary[]>;
    detail(recruitmentId: number): Promise<RecruitmentDetail>;
    create(clubId: number, payload: CreateRecruitmentPayload): Promise<number>;
    // 저장하지 않는 초안(운영진 전용). 동아리마다 하루 3회 — 초과 429, 꺼짐·전체 소진 503, 생성 실패 502.
    createAiDraft(clubId: number, payload: CreateRecruitmentAiDraftPayload): Promise<RecruitmentAiDraft>;
    update(recruitmentId: number, payload: UpdateRecruitmentPayload): Promise<void>;
    close(recruitmentId: number): Promise<void>;
    // 상시모집 전용 접수 마감 — 종료일을 어제로 확정해 신규 지원만 차단한다(심사는 계속, status 는 OPEN 유지).
    // 상시모집이 아니거나 시작일이 지나지 않았으면 400, 이미 마감(CLOSED)이면 409.
    stopIntake(recruitmentId: number): Promise<void>;
    remove(recruitmentId: number): Promise<void>;
    // 운영진 전용 마감 경로(#1583) — 경로가 기록된 모집만, 마감한 사람은 없다. 운영진 아님·비 ACTIVE 동아리는 403.
    closedViaByClub(clubId: number): Promise<RecruitmentClosedViaItem[]>;
  };
  applications: {
    submit(recruitmentId: number, payload: SubmitApplicationPayload): Promise<number>;
    checkEligibility(recruitmentId: number): Promise<void>;
    applicants(recruitmentId: number, filters?: ApplicantsFilters): Promise<Applicant[]>;
    applicantNeighbors(
      recruitmentId: number,
      applicationId: number,
      filters?: ApplicantsFilters,
    ): Promise<ApplicantNeighbors>;
    updateStatus(
      applicationId: number,
      payload: UpdateApplicationStatusPayload,
    ): Promise<void>;
    bulkUpdateStatus(
      payload: BulkUpdateApplicationStatusPayload,
    ): Promise<BulkUpdateApplicationStatusResult>;
    myDetail(applicationId: number): Promise<MyApplicationDetail>;
    withdraw(applicationId: number): Promise<void>;
    detail(applicationId: number): Promise<ApplicantDetail>;
    // 원본 연락처. 운영진 전용이며 호출 자체가 백엔드 감사 행으로 남는다 — 화면에 필요할 때만 부른다.
    applicantPhone(applicationId: number): Promise<ApplicantPhone>;
    upsertMyApplicationEvaluation(
      applicationId: number,
      payload: UpsertApplicationEvaluationPayload,
    ): Promise<void>;
    deleteMyApplicationEvaluation(applicationId: number): Promise<void>;
  };
  stats: {
    summary(recruitmentId: number): Promise<StatsSummary>;
    daily(recruitmentId: number): Promise<StatsDailyPoint[]>;
    funnel(recruitmentId: number): Promise<StatsFunnel>;
  };
  favorites: {
    list(page: number, size: number): Promise<PageResponse<FavoriteClub>>;
    ids(): Promise<FavoriteIds>;
    add(clubId: number): Promise<number>;
    remove(clubId: number): Promise<void>;
  };
  drafts: {
    get(recruitmentId: number): Promise<ApplicationDraft>;
    upsert(recruitmentId: number, payload: UpsertDraftPayload): Promise<void>;
    remove(recruitmentId: number): Promise<void>;
  };
  notices: {
    list(params: {
      category?: NoticeCategory;
      tags?: string[];
      keyword?: string;
      source?: NoticeSource;
      page: number;
      size: number;
    }): Promise<PageResponse<NoticeCardItem>>;
    detail(noticeId: number): Promise<NoticeDetail>;
  };
  federationFaqs: {
    list(params: {
      categoryId?: number;
      keyword?: string;
      page: number;
      size: number;
    }): Promise<PageResponse<FederationFaqItem>>;
    detail(faqId: number): Promise<FederationFaqItem>;
    submitFeedback(faqId: number, payload: FederationFaqFeedbackPayload): Promise<void>;
  };
  federationFaqCategories: {
    list(): Promise<FederationFaqCategory[]>;
  };
  federationInquiries: {
    create(payload: CreateFederationInquiryPayload): Promise<number>;
    listMine(params: {
      status?: FederationInquiryStatus;
      page: number;
      size: number;
    }): Promise<PageResponse<FederationInquirySummary>>;
    detail(inquiryId: number): Promise<FederationInquiryDetail>;
    update(inquiryId: number, payload: UpdateFederationInquiryPayload): Promise<void>;
    remove(inquiryId: number): Promise<void>;
    // 원본 바이트 스트리밍 — ApiResponse 로 감싸지 않는다(작성자 본인 또는 ADMIN 만 접근, 그 외 404).
    downloadAttachment(inquiryId: number, attachmentId: number): Promise<Blob>;
  };
  promotions: {
    list(): Promise<PageResponse<PromotionCard>>;
  };
  publicActivities: {
    // GET /api/v1/public-activities — 공개·인증불요. 6도메인 최근 활동 집계(occurredAt DESC).
    list(params?: PublicActivityListParams): Promise<PublicActivityFeed>;
  };
  facilities: {
    // GET /api/v1/facilities — 공개·인증불요. 활성 시설 목록(가벼움).
    list(): Promise<FacilitySummary[]>;
    // GET /api/v1/facilities/usage?yearMonth=YYYY-MM — yearMonth 생략 시 현재월.
    usage(yearMonth?: string): Promise<FacilityUsageResponse>;
    // GET /api/v1/facilities/{facilityId}?yearMonth=YYYY-MM — 단일 시설 상세(타임라인용).
    get(facilityId: number, yearMonth?: string): Promise<FacilityDetailResponse>;
    // GET /api/v1/facilities/{facilityId}/availability?yearMonth= — 공개. 직전 월·당월·익월만 허용(400). 직전 월은 저장 스냅샷 열람.
    availability(facilityId: number, yearMonth?: string): Promise<FacilityAvailabilityResponse>;
    // GET /api/v1/facilities/booking-purpose-presets — 공개. 사용 목적 Preset(시드).
    purposePresets(): Promise<PurposePreset[]>;
  };
  facilityBookings: {
    // POST /api/v1/clubs/{clubId}/facility-bookings — 운영진 전용(쿠키 세션). 409=슬롯 불가/중복/상한.
    create(clubId: number, payload: CreateFacilityBookingPayload): Promise<CreateFacilityBookingResult>;
    // GET /api/v1/clubs/{clubId}/facility-bookings?status= — 운영진 전용, P1 미페이징(최신순)
    list(clubId: number, status?: BookingStatus): Promise<FacilityBookingSummary[]>;
    // GET /api/v1/clubs/{clubId}/facility-bookings/{bookingId} — 상태 이력(최신순) 포함
    get(clubId: number, bookingId: number): Promise<FacilityBookingDetail>;
    // POST /api/v1/clubs/{clubId}/facility-bookings/{bookingId}/cancel — PENDING 전용, 바디 없음(204)
    cancel(clubId: number, bookingId: number): Promise<void>;
  };
  notifications: {
    list(unreadOnly: boolean, page: number, size: number): Promise<PageResponse<Notification>>;
    unreadCount(): Promise<{ count: number }>;
    markRead(notificationId: number): Promise<void>;
    markAllRead(): Promise<void>;
    markBroadcastRead(broadcastId: number): Promise<void>;
  };
  leaderSuccession: {
    submitRequest(clubId: number, payload: SubmitSuccessionRequestPayload): Promise<number>;
    /** 현재 사용자가 이 동아리에서 한 가장 최근 승계 요청 1건. 요청한 적이 없으면 null (200 + data:null). */
    myLatest(clubId: number): Promise<LatestLeaderSuccessionRequest | null>;
  };
  promotionRequests: {
    submit(clubId: number, payload: SubmitPromotionRequestPayload): Promise<number>;
    /** 이 동아리의 가장 최근 홍보 요청 1건. 요청한 적이 없으면 null (200 + data:null). */
    latest(clubId: number): Promise<LatestPromotionRequest | null>;
  };
  clubRegistrations: {
    /** 제출과 같은 정규화(strip·100자)로 이름이 비어 있는지 본다. 왜 안 되는지는 알려 주지 않는다. */
    checkName(name: string): Promise<ClubRegistrationNameAvailability>;
    submit(payload: SubmitClubRegistrationPayload): Promise<{ clubId: number }>;
    /** 최근 신청 1건 요약. 신청이 없으면 null (200 + data:null). */
    getMine(): Promise<MyClubRegistrationSummary | null>;
    /** 같은 1건의 제출 내용(명단 복호화). 신청이 없으면 null (200 + data:null). */
    getMineDetails(): Promise<MyClubRegistrationDetail | null>;
    cancel(): Promise<void>;
  };
  clubMembership: {
    /** 해당 동아리의 멤버가 아니면 null (200 + data:null). 접근 거부(비 ACTIVE 동아리 등)만 ApiError. */
    get(clubId: number): Promise<MyClubMembership | null>;
  };
  clubNotices: {
    listForClub(
      clubId: number,
      params: { page?: number; size?: number },
    ): Promise<PageResponse<NoticeCardItem>>;
    get(clubId: number, noticeId: number): Promise<ClubNoticeDetail>;
    create(clubId: number, payload: CreateClubNoticePayload): Promise<number>;
    update(clubId: number, noticeId: number, payload: UpdateClubNoticePayload): Promise<void>;
    remove(clubId: number, noticeId: number): Promise<void>;
  };
  clubEvents: {
    list(clubId: number, params?: ClubEventListParams): Promise<ClubEventCard[]>;
    // GET /me/club-events — 회원인 ACTIVE 동아리 일정 묶음(출처 동아리 포함, 관리자 집계와 같은 모양)
    listMine(params: ClubEventListParams): Promise<AdminClubEventCard[]>;
    get(clubId: number, eventId: number): Promise<ClubEventDetail>;
    create(clubId: number, payload: CreateClubEventPayload): Promise<number>;
    update(clubId: number, eventId: number, payload: UpdateClubEventPayload): Promise<void>;
    remove(clubId: number, eventId: number): Promise<void>;
  };
  globalEvents: {
    list(params?: GlobalEventListParams): Promise<GlobalEventCard[]>;
    get(eventId: number): Promise<GlobalEventDetail>;
  };
  reports: {
    submit(payload: SubmitReportPayload): Promise<number>;
  };
  admin: AdminApi;
  assembly: AssemblyApi;
  interviewRounds: {
    // === 면접 라운드 후보 조회 (BE#2) ===
    // GET /leader/recruitments/{recruitmentId}/interview-round-candidates
    candidates(recruitmentId: number, includeUndecided: boolean): Promise<InterviewRoundCandidate[]>;
    // === 면접 라운드 목록 (BE#6) ===
    // GET /leader/recruitments/{recruitmentId}/interview-rounds
    list(recruitmentId: number): Promise<InterviewRoundSummary[]>;
    // === 면접 라운드 상세 (BE#6) ===
    // GET /leader/interview-rounds/{roundId}
    detail(roundId: number): Promise<InterviewRoundDetail>;
    // === 면접 라운드 생성 (BE#3) ===
    // POST /leader/recruitments/{recruitmentId}/interview-rounds
    create(recruitmentId: number, payload: CreateInterviewRoundPayload): Promise<CreateInterviewRoundResult>;
    // === 면접 라운드 수정 (BE#12) ===
    // PATCH /leader/interview-rounds/{roundId}
    update(roundId: number, payload: UpdateInterviewRoundPayload): Promise<void>;
    // === 면접 라운드 취소 ===
    // POST /leader/interview-rounds/{roundId}/cancel?expectedRoundStatus=
    // expectedRoundStatus = 화면이 본 라운드 단계(마법사의 폐기는 DRAFT) — 서버가 검증하면 다를 때 409(옛 서버는 무시한다)
    cancel(roundId: number, expectedRoundStatus?: InterviewRoundStatus): Promise<void>;
    // === 슬롯 일괄 생성 (BE#4) ===
    // POST /leader/interview-rounds/{roundId}/slots
    createSlots(roundId: number, payload: CreateRoundSlotsPayload): Promise<CreateRoundSlotsResult>;
    // === 슬롯 삭제 ===
    // DELETE /leader/interview-slots/{slotId}
    deleteSlot(slotId: number): Promise<void>;
    // === 가능시간 요청 발송 (BE#5) ===
    // POST /leader/interview-rounds/{roundId}/request-availability
    requestAvailability(roundId: number): Promise<AvailabilityRequestResult>;
    // === 자동배정 실행 (BE#11) ===
    // POST /leader/interview-rounds/{roundId}/auto-assign
    autoAssign(roundId: number): Promise<RoundAutoAssignResult>;
    // === 수동 배정 (BE#11) ===
    // PUT /leader/interview-rounds/{roundId}/members/{memberId}/schedule
    // expectedRoundStatus = [배정]을 누를 때 화면이 본 단계 — 서버가 검증하면 단계가 다를 때 409(옛 서버는 모르는 필드라 무시한다)
    assignMemberSchedule(
      roundId: number,
      memberId: number,
      payload: { slotId: number; expectedRoundStatus: InterviewRoundStatus },
    ): Promise<void>;
    // === 배정 해제 (BE#11) ===
    // DELETE /leader/interview-rounds/{roundId}/members/{memberId}/schedule
    unassignMemberSchedule(roundId: number, memberId: number): Promise<void>;
    // === 멤버 제외 (BE#11) ===
    // POST /leader/interview-rounds/{roundId}/members/{memberId}/exclude
    excludeMember(roundId: number, memberId: number): Promise<void>;
    // === 라운드 확정 (BE#11) — force=false 시 409 + UnresolvedMembersPayload ===
    // POST /leader/interview-rounds/{roundId}/confirm?force=
    confirm(roundId: number, force: boolean): Promise<RoundConfirmResult>;
    // === 재알림 발송 (BE#11) ===
    // POST /leader/interview-rounds/{roundId}/remind
    // 발송과 동일 응답 형태 (notifiedMemberCount)
    remind(roundId: number): Promise<AvailabilityRequestResult>;
    // === 슬롯 수정 (BE#11) ===
    // PATCH /leader/interview-slots/{slotId}
    updateSlot(slotId: number, payload: UpdateInterviewSlotPayload): Promise<void>;
  };
  applicantInterview: {
    // === 지원자 면접 진행 단계 조회 (BE#7) ===
    // GET /applications/{applicationId}/interview
    view(applicationId: number): Promise<ApplicantInterviewView>;
    // === 면접 가능 시간 응답 (BE#8 — XOR payload) ===
    // PUT /applications/{applicationId}/interview-availability
    respond(applicationId: number, payload: RespondAvailabilityPayload): Promise<void>;
  };
  leader: {
    // === 회비(fee) 정책·청구 (운영진 LEADER/OFFICER) ===
    fees: {
      listPolicies(clubId: number): Promise<FeePolicy[]>;
      createPolicy(clubId: number, payload: CreateFeePolicyPayload): Promise<number>;
      updatePolicy(clubId: number, policyId: number, payload: UpdateFeePolicyPayload): Promise<void>;
      deletePolicy(clubId: number, policyId: number): Promise<void>;
      generateBills(
        clubId: number,
        policyId: number,
        payload: GenerateBillsPayload,
      ): Promise<GenerateBillsResult>;
      listBills(clubId: number, params: BillSearchParams): Promise<PageResponse<FeeBill>>;
      cancelBill(clubId: number, billId: number): Promise<void>;
      payments: {
        record(clubId: number, billId: number, payload: RecordPaymentPayload): Promise<number>;
        list(clubId: number, billId: number): Promise<Payment[]>;
        void(clubId: number, billId: number, paymentId: number, reason?: string): Promise<void>;
      };
      summary(clubId: number, params: FeeSummaryParams): Promise<FeeBillSummary>;
      // 청구 영수증(ACTIVE 납부 없거나 취소 청구면 404).
      receipt(clubId: number, billId: number): Promise<Receipt>;
      // 회비 계좌 (동아리당 1건 — upsert 는 생성된/갱신된 계좌 id 반환).
      // get 은 계좌 미등록 시 404 — 호출부(훅)가 ApiError(status 404)로 빈 상태를 판별한다(null 로 삼키지 않는다).
      account: {
        get(clubId: number): Promise<FeeAccount>;
        upsert(clubId: number, payload: FeeAccountPayload): Promise<number>;
        remove(clubId: number): Promise<void>;
      };
      // === BANK 매칭 (Sprint 3) ===
      // 민감 인증정보(계좌 비번·주민번호)는 sync 페이로드로만 전달하고 어디에도 영속화/로깅하지 않는다.
      bank: {
        // GET /leader/clubs/{clubId}/bank-matching — 자동매칭 사용 가능 여부(거래 동기화 사전 게이팅용).
        status(clubId: number): Promise<BankMatchingStatus>;
        // POST /leader/clubs/{clubId}/bank-transactions/sync — 거래 동기화(적재 건수 반환).
        sync(clubId: number, payload: SyncBankTransactionsPayload): Promise<SyncResult>;
        // GET /leader/clubs/{clubId}/bank-transactions — 검토 큐 조회(status 미지정 시 백엔드 PENDING).
        list(clubId: number, params: BankTransactionSearchParams): Promise<PageResponse<BankTransaction>>;
        // POST /leader/clubs/{clubId}/bank-transactions/{txId}/approve — 후보 청구로 매칭 승인.
        approve(clubId: number, txId: number, feeBillId: number): Promise<void>;
        // POST /leader/clubs/{clubId}/bank-transactions/{txId}/ignore — 거래 무시 처리.
        ignore(clubId: number, txId: number): Promise<void>;
        // POST /leader/clubs/{clubId}/bank-transactions/{txId}/unmatch — 매칭 해제(납부 무효화).
        unmatch(clubId: number, txId: number): Promise<void>;
      };
    };
    // === 금전출납부(cashbook) — 동아리 회계 장부(수입·지출) ===
    cashbook: {
      list(clubId: number, params: CashbookSearchParams): Promise<PageResponse<CashbookEntry>>;
      summary(clubId: number, params: CashbookSearchParams): Promise<CashbookSummary>;
      create(clubId: number, payload: CreateCashbookEntryPayload): Promise<number>;
      update(clubId: number, entryId: number, payload: UpdateCashbookEntryPayload): Promise<void>;
      remove(clubId: number, entryId: number): Promise<void>;
      setExclusion(clubId: number, entryId: number, excluded: boolean): Promise<void>;
    };
  };
  my: {
    // === 회원 본인 회비 조회 ===
    fees(params: MyFeeSearchParams): Promise<MyFee[]>;
    // 회원 본인 청구 영수증(ACTIVE 납부 없거나 취소·타인 청구면 404).
    feeReceipt(billId: number): Promise<Receipt>;
  };
  raw: KyInstance;
};

export type AuthTransport = 'bearer' | 'cookie';

export type CreateApiClientOptions = {
  baseUrl: string;
  authTransport?: AuthTransport;
};

// 로그인 계열 경로 — 학번 로그인, 카카오 로그인, 카카오 연결 증표 발급. 셋 다 세션 없이 부르고 401 이 "세션 만료"를 뜻하지 않는다.
const WEB_LOGIN_PATHS = ['/auth/web/login', '/auth/web/kakao/login', '/auth/kakao/link-ticket'];

// 웹 로그인 요청인가(POST 이고, 쿼리스트링이 없어 URL 끝으로 본다) — 401 분기와 웹 연결 어댑터(요청 시점 막기에서 로그인만 뺀다)가 같이 쓴다.
export function isWebLoginRequest(request: Request): boolean {
  return request.method === 'POST' && WEB_LOGIN_PATHS.some((loginPath) => request.url.endsWith(loginPath));
}

// 브라우저는 keepalive 요청의 본문 합이 64KiB(65,536바이트)를 넘으면 거부한다 — 여유를 두고 이보다 크면 keepalive 없이 보낸다.
// 한도는 문서가 띄운 keepalive 요청 전체(분석 전송 포함)가 나눠 써, 이 검사를 통과하고도 드물게 곧바로 실패할 수 있다 — 호출처가 다시 보낸다.
const KEEPALIVE_BODY_MAX_BYTES = 60_000;
const fitsKeepaliveBody = (payload: unknown): boolean =>
  new TextEncoder().encode(JSON.stringify(payload)).length <= KEEPALIVE_BODY_MAX_BYTES;

export function createApiClient(options: CreateApiClientOptions): DuingApiClient {
  const { baseUrl } = options;
  const authTransport = options.authTransport ?? 'bearer';
  const normalizedBaseUrl = baseUrl.replace(/\/$/, '');
  // refresh 호출은 bare ky — http 인스턴스의 훅(401→갱신)을 태우면 자기재귀가 되므로 분리한다.
  // throwHttpErrors:false 로 상태코드를 직접 분기: 401/404=세션 종료(404 는 BE 롤백 호환 §19.2),
  // 그 외 실패(5xx·네트워크·타임아웃)=일시 장애로 보고 세션을 유지한다(§17).
  // notifyUnauthorized 는 이 실행기(single-flight 로 사이클당 1회만 실행)에서 발화한다 —
  // 대기자마다 부르면 동시 401 N건이 알림을 N번 쏜다(하류 핸들러가 멱등이어도 계약은 1회가 명확).
  const refreshCoordinator =
    authTransport === 'cookie'
      ? createRefreshCoordinator(async (): Promise<RefreshOutcome> => {
          // 401 이 막기 가드를 지난 뒤 탭 사이 잠금·저장소 읽기를 기다리는 사이 막혔을 수 있다 — 훅 없는 갱신 요청이
          // 바뀐 계정 쿠키로 나가지 않게 한다. 진짜 오프라인이면 원래도 'unavailable' 이라 동작이 같다.
          if (isKnownOffline()) return 'unavailable';
          try {
            // 결과를 가르는 건 refresh 가 전송된 시점의 쿠키라 원 요청 시각이 아니라 이 시각을 싣는다.
            // 벽시계 역행에 흔들리지 않게 문서 단조 시각을 쓴다(세션 개시 시각과 같은 축).
            const refreshStartedAt = performance.now();
            const refreshResponse = await ky.post(`${normalizedBaseUrl}/auth/web/refresh`, {
              credentials: 'include',
              retry: 0,
              timeout: REQUEST_TIMEOUT_MS.authFlow,
              throwHttpErrors: false,
            });
            if (refreshResponse.status === 204) return 'refreshed';
            if (refreshResponse.status === 401 || refreshResponse.status === 404) {
              // 막히기 전에 나간 갱신이 막힌 뒤 돌아왔다 — 막힌 문서에서 만료 안내·로그인 이동을 띄우지 않는다.
              if (isKnownOffline()) return 'unavailable';
              notifyUnauthorized(refreshStartedAt);
              return 'session-expired';
            }
            return 'unavailable';
          } catch {
            return 'unavailable';
          }
        })
      : null;
  const http = ky.create({
    prefixUrl: normalizedBaseUrl,
    credentials: authTransport === 'cookie' ? 'include' : 'same-origin',
    timeout: REQUEST_TIMEOUT_MS.default,
    // 재시도의 단일 진실원은 React Query 정책(shouldRetryQuery) — 스펙 §3.4 일원화.
    // ky 레벨 재시도(GET 계열 기본 2회)를 켜두면 5xx·네트워크 실패를 RQ 와 이중으로 재시도하고,
    // 오프라인 fail-fast(beforeRequest 즉시 실패)마저 3회 평가돼 "즉시"가 아니게 되므로 끈다.
    retry: 0,
    hooks: {
      beforeRequest: [
        async (request) => {
          // 확실한 오프라인이면 타임아웃까지 기다리지 않고 즉시 실패시킨다(스펙 §3.3). 막힘이면 어댑터가 준 원인 문구로 — 코드는 같은 NETWORK.
          const blockedMessage = blockedRequestMessage(request);
          if (blockedMessage !== null) {
            throw new ApiError(0, blockedMessage, undefined, 'NETWORK');
          }
          if (authTransport === 'bearer') {
            const token = await readToken();
            if (token) {
              request.headers.set('Authorization', `Bearer ${token}`);
            }
          }
        },
      ],
      afterResponse: [
        async (request, options, response) => {
          if (response.status !== 401) {
            return;
          }
          if (authTransport === 'cookie') {
            // 막힌 뒤 도착한 401 — 갱신·재시도는 훅 없는 ky 라 막기를 비켜 바뀐 쿠키로 나간다. 원 401 을 그대로 올린다.
            // 진짜 오프라인에서도 결과가 같다(원 401 이 그대로 올라감).
            if (isKnownOffline()) {
              return;
            }
            // authTransport==='cookie' 면 refreshCoordinator 는 구조상 항상 존재하지만,
            // 타입 내로잉으로 non-null 단언(!)을 피한다(레포 규약). 도달 불가 가드.
            if (refreshCoordinator === null) {
              return;
            }
            // 로그인(자격 오류)·로그아웃(의도적)·refresh 자신(조율기가 전담)의 401 은 갱신 대상이 아니다.
            const isAuthPath =
              isWebLoginRequest(request) ||
              request.url.endsWith('/auth/web/logout') ||
              request.url.endsWith('/auth/web/refresh');
            if (isAuthPath) {
              return;
            }
            // ky 공식 재시도 패턴 — bare ky 는 이 훅을 다시 타지 않아 루프가 없다.
            // retry:0 명시 — bare ky 기본값은 GET 계열 5xx 에 2회 자동 재시도라, 비워두면
            // "재시도 단일 진실원=RQ(retry:0)" 정책(전역 http 훅 주석 참조)이 이 경로에서만 깨진다.
            // 원 요청의 per-request timeout(업로드 60s·facilityOnDemand 18s 등)을 물려준다 —
            // 훅 2번째 인자 options 는 런타임엔 정규화된 timeout(number | false, 기본 10s)을 담지만
            // ky 타입엔 빠져 있어 Reflect.get + 런타임 가드로 as 없이 추출한다.
            // 매 호출 request.clone() — new Request(사용된 Request) 는 바디 소비 TypeError 라, 두 번째
            // 재시도(skip→401→강제 갱신)에서 바디 있는 요청이 네트워크 오류로 둔갑한다.
            const retryOriginalRequest = () => {
              // 갱신을 기다리는 사이(공유 잠금·저장소·갱신 요청) 막혔을 수 있다 — 세 재시도 자리가 모두 여기를 지난다.
              if (isKnownOffline()) return;
              const preservedTimeout = Reflect.get(options, 'timeout');
              if (typeof preservedTimeout === 'number' || preservedTimeout === false) {
                return ky(request.clone(), { retry: 0, timeout: preservedTimeout });
              }
              return ky(request.clone(), { retry: 0 });
            };
            const outcome = await refreshCoordinator.ensureFreshSession();
            if (outcome === 'refreshed') {
              // 방금 갱신했는데도 재시도가 401 이면 그대로 표면화된다(다음 요청이 새 갱신 사이클을 연다).
              return retryOriginalRequest();
            }
            if (outcome === 'skipped') {
              // 10초 생략 창 안에 서버측 세션이 폐기되면(강제 로그아웃·전체 로그아웃·재사용 탐지)
              // 재시도가 다시 401 이다 — 생략 기록을 무시하고 갱신을 요청당 1회만 강제해(#844)
              // 진짜 만료(세션 종료 알림)와 일시 장애를 다시 가른다. 강제 갱신 뒤에는 루프가 없다.
              try {
                return await retryOriginalRequest();
              } catch (retryError) {
                if (!(retryError instanceof HTTPError) || retryError.response.status !== 401) {
                  throw retryError;
                }
                const forcedOutcome = await refreshCoordinator.ensureFreshSession({ force: true });
                if (forcedOutcome === 'refreshed') {
                  return retryOriginalRequest();
                }
                // 'skipped' 는 조율기 ponytail 주석의 공유 창(진행 중 non-force 실행 공유) — 다음 요청이 치유한다.
                throw retryError;
              }
            }
            // 'session-expired'(알림은 실행기가 1회 발화) · 'unavailable' — 원 401 표면화 (§17)
            return;
          }
          // Bearer(모바일) 모드는 기존 동작 유지 — refresh 연동은 RN(PR-4)에서.
          // 단, 로그아웃 요청의 401 은 세션 만료 신호가 아니다 — 이미 만료/무효화된 토큰으로도
          // 폐기를 시도하므로 401 이 정상이다. 전역 만료 핸들러를 깨우면 의도적 로그아웃에 오탐이 뜬다.
          const isBearerLogoutRequest = request.url.endsWith('/auth/logout');
          if (request.headers.has('Authorization') && !isBearerLogoutRequest) {
            notifyUnauthorized();
          }
        },
      ],
    },
  });

  async function jsonOk<T>(promise: ResponsePromise): Promise<T> {
    try {
      const res = await promise;
      const body = (await readBodyWithTimeout(res.json(), JSON_BODY_READ_TIMEOUT_MS)) as ApiResponse<T>;
      return unwrap(body);
    } catch (error) {
      return toApiError(error);
    }
  }

  // 200 + data:null 이 정상 결과인 조회 전용 — jsonOk 는 null 을 오류로 바꾼다.
  async function jsonOkNullable<T>(promise: ResponsePromise): Promise<T | null> {
    try {
      const res = await promise;
      const body = (await readBodyWithTimeout(
        res.json(),
        JSON_BODY_READ_TIMEOUT_MS,
      )) as ApiResponse<T | null>;
      return unwrapNullable(body);
    } catch (error) {
      return toApiError(error);
    }
  }

  async function jsonVoid(promise: ResponsePromise): Promise<void> {
    try {
      await promise;
    } catch (error) {
      return toApiError(error);
    }
  }

  // 원본 바이트 응답(ApiResponse 미래핑) 전용 — 성공 시 body 를 blob 으로 읽는다.
  // 실패(HTTPError)는 GlobalExceptionHandler 가 이 엔드포인트에서도 ApiResponse JSON 을 그대로
  // 내려주므로 jsonOk/jsonVoid 와 동일하게 toApiError 로 위임한다.
  async function blobOk(promise: ResponsePromise): Promise<Blob> {
    try {
      const res = await promise;
      return await readBodyWithTimeout(res.blob(), BLOB_BODY_READ_TIMEOUT_MS);
    } catch (error) {
      return toApiError(error);
    }
  }

  return {
    auth: {
      signup: (payload) =>
        jsonOk<number>(http.post('auth/signup', { json: payload, timeout: REQUEST_TIMEOUT_MS.authFlow })),
      login: async (payload) => {
        if (authTransport === 'cookie') {
          const result = await jsonOk<WebLoginResult>(
            http.post('auth/web/login', { json: payload, timeout: REQUEST_TIMEOUT_MS.login }),
          );
          return result.user;
        }
        const result = await jsonOk<LoginResult>(
          http.post('auth/login', { json: payload, timeout: REQUEST_TIMEOUT_MS.login }),
        );
        await writeToken(result.accessToken);
        return result.user;
      },
      // 서버가 카카오를 두 번 다녀온다(토큰 → 회원 정보) — 학번 로그인의 5초보다 긴 한도를 쓴다.
      // 서버 쪽 최악(호출마다 연결 3초 + 응답 3초)보다는 짧다. 그 전에 끊기면 사용자는 카카오 버튼부터 다시 시작한다.
      kakaoLogin: (payload) =>
        jsonOk<KakaoLoginResult>(
          http.post('auth/web/kakao/login', { json: payload, timeout: REQUEST_TIMEOUT_MS.authFlow }),
        ),
      issueKakaoLinkTicket: (code) =>
        jsonOk<KakaoLinkTicket>(
          http.post('auth/kakao/link-ticket', { json: { code }, timeout: REQUEST_TIMEOUT_MS.authFlow }),
        ),
      startPhoneVerification: (payload, includeQr) =>
        jsonOk<PhoneVerificationSession>(
          http.post('auth/phone-verifications', {
            json: payload,
            searchParams: includeQr ? { qr: 'true' } : undefined,
            timeout: REQUEST_TIMEOUT_MS.authFlow,
          }),
        ),
      getPhoneVerificationStatus: (verificationToken) =>
        jsonOk<PhoneVerificationStatus>(
          http.post('auth/phone-verifications/status', {
            json: { verificationToken },
            timeout: REQUEST_TIMEOUT_MS.authFlow,
          }),
        ),
      requestPasswordReset: (payload, includeQr) =>
        jsonOk<PasswordResetSession>(
          http.post('auth/password-resets', {
            json: payload,
            searchParams: includeQr ? { qr: 'true' } : undefined,
            timeout: REQUEST_TIMEOUT_MS.authFlow,
          }),
        ),
      completePasswordReset: (payload) =>
        jsonVoid(
          http.post('auth/password-resets/complete', {
            json: payload,
            timeout: REQUEST_TIMEOUT_MS.authFlow,
          }),
        ),
      logout: async () => {
        if (authTransport === 'cookie') {
          return jsonVoid(
            http.post('auth/web/logout', { timeout: REQUEST_TIMEOUT_MS.logoutRevoke }),
          );
        }
        try {
          await jsonVoid(http.post('auth/logout', { timeout: REQUEST_TIMEOUT_MS.logoutRevoke }));
        } catch {
          // Bearer 로그아웃의 서버 토큰 폐기는 best-effort이다.
        } finally {
          await clearToken();
        }
      },
    },
    users: {
      me: () => jsonOk<User>(http.get('users/me')),
      myApplications: (scope) =>
        jsonOk<ApplicationSummary[]>(
          http.get('users/me/applications', {
            searchParams: scope ? { scope } : undefined,
          }),
        ),
      myClubs: () => jsonOk<MyClubSummary[]>(http.get('me/clubs')),
      updateProfile: (payload) => jsonVoid(http.patch('users/me', { json: payload })),
      changePassword: (payload) => jsonVoid(http.patch('users/me/password', { json: payload })),
      linkKakao: (payload) => jsonVoid(http.post('users/me/kakao-link', { json: payload })),
      kakaoLink: () => jsonOk<KakaoLinkStatus>(http.get('users/me/kakao-link')),
      unlinkKakao: () => jsonVoid(http.delete('users/me/kakao-link')),
      startPhoneChangeVerification: (payload, includeQr) =>
        jsonOk<PhoneVerificationSession>(
          http.post('users/me/phone-verifications', {
            json: payload,
            searchParams: includeQr ? { qr: 'true' } : undefined,
            timeout: REQUEST_TIMEOUT_MS.authFlow,
          }),
        ),
      changePhone: (payload) =>
        jsonVoid(
          http.patch('users/me/phone', { json: payload, timeout: REQUEST_TIMEOUT_MS.authFlow }),
        ),
      withdraw: () => jsonVoid(http.delete('users/me')),
      sessions: () => jsonOk<MySession[]>(http.get('users/me/sessions')),
      revokeSession: (sessionId) => jsonVoid(http.delete(`users/me/sessions/${sessionId}`)),
      logoutAllSessions: () =>
        jsonVoid(http.delete('users/me/sessions', { timeout: REQUEST_TIMEOUT_MS.logoutRevoke })),
      profileCheck: () => jsonOk<ProfileCheckStatus>(http.get('users/me/profile-check')),
      confirmProfileCheck: (payload) => jsonVoid(http.put('users/me/profile-check', { json: payload })),
    },
    clubs: {
      list: (params) =>
        jsonOk<PageResponse<ClubSummary>>(
          http.get('clubs', {
            searchParams: cleanParams(params),
            timeout: REQUEST_TIMEOUT_MS.search,
          }),
        ),
      stats: () => jsonOk<ClubStats>(http.get('clubs/stats')),
      detail: (clubId) => jsonOk<ClubDetail>(http.get(`clubs/${clubId}`)),
      recordView: (clubId, payload) =>
        jsonVoid(http.post(`clubs/${clubId}/views`, { json: payload })),
      recommend: (payload) =>
        jsonOk<ClubRecommendation>(
          http.post('clubs/ai-recommendations', {
            json: payload,
            timeout: REQUEST_TIMEOUT_MS.aiRecommendation,
          }),
        ),
      create: (payload) =>
        jsonOk<number>(http.post('admin/clubs', { json: payload })),
      update: (clubId, payload) =>
        jsonOk<ClubDetail>(http.patch(`clubs/${clubId}`, { json: payload })),
      updateStatus: (clubId, payload) =>
        jsonVoid(http.patch(`admin/clubs/${clubId}/status`, { json: payload })),
      updateCentralClub: (clubId, payload) =>
        jsonVoid(http.patch(`admin/clubs/${clubId}/central-club`, { json: payload })),
      updateFacilitySecuredTimeTarget: (clubId, payload) =>
        jsonVoid(http.patch(`admin/clubs/${clubId}/facility-secured-time-target`, { json: payload })),
      close: (clubId, payload) =>
        jsonVoid(http.post(`admin/clubs/${clubId}/close`, { json: payload })),
      photos: (clubId) => jsonOk<ClubPhoto[]>(http.get(`clubs/${clubId}/photos`)),
      createPhoto: (clubId, payload) =>
        jsonOk<ClubPhoto>(http.post(`clubs/${clubId}/photos`, { json: payload })),
      updatePhoto: (clubId, photoId, payload) =>
        jsonVoid(http.patch(`clubs/${clubId}/photos/${photoId}`, { json: payload })),
      reorderPhotos: (clubId, payload) =>
        jsonOk<ClubPhoto[]>(http.put(`clubs/${clubId}/photos/order`, { json: payload })),
      deletePhoto: (clubId, photoId) =>
        jsonVoid(http.delete(`clubs/${clubId}/photos/${photoId}`)),
      heroActivities: (clubId) =>
        jsonOk<ClubHeroActivity[]>(http.get(`clubs/${clubId}/hero-activities`)),
      createHeroActivity: (clubId, payload) =>
        jsonOk<ClubHeroActivity>(http.post(`clubs/${clubId}/hero-activities`, { json: payload })),
      updateHeroActivity: (clubId, heroActivityId, payload) =>
        jsonVoid(http.patch(`clubs/${clubId}/hero-activities/${heroActivityId}`, { json: payload })),
      reorderHeroActivities: (clubId, payload) =>
        jsonOk<ClubHeroActivity[]>(http.put(`clubs/${clubId}/hero-activities/order`, { json: payload })),
      deleteHeroActivity: (clubId, heroActivityId) =>
        jsonVoid(http.delete(`clubs/${clubId}/hero-activities/${heroActivityId}`)),
      members: (clubId) =>
        jsonOk<ClubMember[]>(http.get(`clubs/${clubId}/members`)),
      membersExport: (clubId, includePhone, memberIds) => {
        // memberIds 는 반복 파라미터(memberIds=1&memberIds=2)로 보낸다 — Spring List<Long> 바인딩 형식.
        const searchParams = new URLSearchParams({ includePhone: String(includePhone) });
        memberIds?.forEach((memberId) => searchParams.append('memberIds', String(memberId)));
        return jsonOk<ClubMemberExportRow[]>(
          http.get(`clubs/${clubId}/members/export`, { searchParams }),
        );
      },
      memberPhone: (clubId, memberId) =>
        jsonOk<ClubMemberPhone>(http.get(`clubs/${clubId}/members/${memberId}/phone`)),
      updateMemberRole: (clubId, memberId, payload) =>
        jsonVoid(http.patch(`clubs/${clubId}/members/${memberId}/role`, { json: payload })),
      updateMemberGeneration: (clubId, memberId, payload) =>
        jsonVoid(http.patch(`clubs/${clubId}/members/${memberId}/generation`, { json: payload })),
      removeMember: (clubId, memberId) =>
        jsonVoid(http.delete(`clubs/${clubId}/members/${memberId}`)),
      bulkUpdateMembers: (clubId, payload) =>
        jsonOk<BulkUpdateClubMembersResult>(
          http.patch(`clubs/${clubId}/members/bulk`, { json: payload }),
        ),
      leaveClub: (clubId) =>
        jsonVoid(http.delete(`clubs/${clubId}/members/me`)),
      transferLeader: (clubId, memberId) =>
        jsonOk<TransferLeaderResult>(http.post(`clubs/${clubId}/members/${memberId}/transfer-leader`)),
      recruitmentsByClub: (clubId) =>
        jsonOk<RecruitmentSummary[]>(http.get(`clubs/${clubId}/recruitments`)),
      managedByMe: () =>
        jsonOk<ManagedClub[]>(http.get('leader/clubs/me/managed')),
      feeAccount: (clubId) =>
        jsonOk<FeeAccount>(http.get(`clubs/${clubId}/fee-account`)),
    },
    joinCodes: {
      createForRecruitment: (clubId, recruitmentId, payload) =>
        jsonOk<JoinCodeSummary>(
          http.post(`clubs/${clubId}/recruitments/${recruitmentId}/join-codes`, { json: payload }),
        ),
      getActiveForRecruitment: (clubId, recruitmentId) =>
        jsonOkNullable<JoinCodeSummary>(
          http.get(`clubs/${clubId}/recruitments/${recruitmentId}/join-codes/active`),
        ),
      revokeForRecruitment: (clubId, recruitmentId, joinCodeId) =>
        jsonVoid(
          http.delete(`clubs/${clubId}/recruitments/${recruitmentId}/join-codes/${joinCodeId}`),
        ),
      createClubInvite: (clubId, payload) =>
        jsonOk<JoinCodeSummary>(http.post(`clubs/${clubId}/join-codes`, { json: payload })),
      getActiveClubInvite: (clubId) =>
        jsonOkNullable<JoinCodeSummary>(http.get(`clubs/${clubId}/join-codes/active`)),
      revokeClubInvite: (clubId, joinCodeId) =>
        jsonVoid(http.delete(`clubs/${clubId}/join-codes/${joinCodeId}`)),
      listRequests: (clubId, status) =>
        jsonOk<JoinRequestSummary[]>(
          http.get(`clubs/${clubId}/join-requests`, { searchParams: { status } }),
        ),
      getRequestDetail: (clubId, joinRequestId) =>
        jsonOk<JoinRequestDetail>(http.get(`clubs/${clubId}/join-requests/${joinRequestId}`)),
      getRequestPhone: (clubId, joinRequestId) =>
        jsonOk<JoinRequestPhone>(
          http.get(`clubs/${clubId}/join-requests/${joinRequestId}/phone`),
        ),
      decideRequest: (clubId, joinRequestId, payload) =>
        jsonOk<JoinRequestDecisionResponse>(
          http.patch(`clubs/${clubId}/join-requests/${joinRequestId}`, { json: payload }),
        ),
      bulkApproveRequests: (clubId, payload) =>
        jsonOk<BulkApproveResult>(
          http.patch(`clubs/${clubId}/join-requests/bulk-approve`, { json: payload }),
        ),
      check: (code) => jsonOk<JoinCodeCheck>(http.get(`join-codes/${encodeURIComponent(code)}`)),
      createRequest: (code) =>
        jsonVoid(http.post(`join-codes/${encodeURIComponent(code)}/requests`)),
    },
    files: {
      upload: (file, purpose) => {
        const body = new FormData();
        body.append('file', file);
        // ky 는 FormData 를 자동으로 multipart/form-data 로 처리한다.
        return jsonOk<FileUploadResult>(
          http.post('files', { body, searchParams: { purpose }, timeout: REQUEST_TIMEOUT_MS.upload }),
        );
      },
    },
    recruitments: {
      calendar: (yearMonth) =>
        jsonOk<RecruitmentSummary[]>(
          http.get('recruitments', { searchParams: { yearMonth } }),
        ),
      detail: (recruitmentId) =>
        jsonOk<RecruitmentDetail>(http.get(`recruitments/${recruitmentId}`)),
      create: (clubId, payload) =>
        jsonOk<number>(
          http.post(`leader/clubs/${clubId}/recruitments`, { json: payload }),
        ),
      createAiDraft: (clubId, payload) =>
        jsonOk<RecruitmentAiDraft>(
          http.post(`leader/clubs/${clubId}/recruitments/ai-draft`, {
            json: payload,
            timeout: REQUEST_TIMEOUT_MS.aiDraft,
          }),
        ),
      update: (recruitmentId, payload) =>
        jsonVoid(
          http.patch(`leader/recruitments/${recruitmentId}`, { json: payload }),
        ),
      close: (recruitmentId) =>
        jsonVoid(http.patch(`leader/recruitments/${recruitmentId}/close`)),
      stopIntake: (recruitmentId) =>
        jsonVoid(http.patch(`leader/recruitments/${recruitmentId}/stop-intake`)),
      remove: (recruitmentId) =>
        jsonVoid(http.delete(`leader/recruitments/${recruitmentId}`)),
      closedViaByClub: (clubId) =>
        jsonOk<RecruitmentClosedViaItem[]>(http.get(`leader/clubs/${clubId}/recruitments/closed-via`)),
    },
    applications: {
      submit: (recruitmentId, payload) =>
        jsonOk<number>(
          http.post(`recruitments/${recruitmentId}/applications`, { json: payload }),
        ),
      checkEligibility: (recruitmentId) =>
        jsonVoid(http.get(`recruitments/${recruitmentId}/applications/eligibility`)),
      // 지원자 필터 5개는 전부 문자열이라 cleanParams 의 빈값 제거 규칙(undefined·null·'')이
      // 필드별 수기 falsy 검사와 같은 결과를 낸다. 목록과 이웃 탐색은 같은 조건을 보내야 하므로 한 벌로 둔다.
      applicants: (recruitmentId, filters) =>
        jsonOk<Applicant[]>(
          http.get(`leader/recruitments/${recruitmentId}/applications`, {
            searchParams: cleanParams(filters),
            timeout: REQUEST_TIMEOUT_MS.search,
          }),
        ),
      applicantNeighbors: (recruitmentId, applicationId, filters) =>
        jsonOk<ApplicantNeighbors>(
          http.get(`leader/recruitments/${recruitmentId}/applications/${applicationId}/neighbors`, {
            searchParams: cleanParams(filters),
          }),
        ),
      updateStatus: (applicationId, payload) =>
        jsonVoid(
          http.patch(`leader/applications/${applicationId}/status`, { json: payload }),
        ),
      bulkUpdateStatus: (payload) =>
        jsonOk<BulkUpdateApplicationStatusResult>(
          http.patch('leader/applications/bulk-status', { json: payload }),
        ),
      myDetail: (applicationId) =>
        jsonOk<MyApplicationDetail>(http.get(`users/me/applications/${applicationId}`)),
      withdraw: (applicationId) =>
        jsonVoid(http.delete(`users/me/applications/${applicationId}`)),
      detail: (applicationId) =>
        jsonOk<ApplicantDetail>(http.get(`leader/applications/${applicationId}`)),
      applicantPhone: (applicationId) =>
        jsonOk<ApplicantPhone>(http.get(`leader/applications/${applicationId}/phone`)),
      upsertMyApplicationEvaluation: (applicationId, payload) =>
        jsonVoid(
          http.put(`leader/applications/${applicationId}/evaluations/me`, { json: payload }),
        ),
      deleteMyApplicationEvaluation: (applicationId) =>
        jsonVoid(
          http.delete(`leader/applications/${applicationId}/evaluations/me`),
        ),
    },
    stats: {
      summary: (recruitmentId) =>
        jsonOk<StatsSummary>(
          http.get(`leader/recruitments/${recruitmentId}/stats/summary`),
        ),
      daily: (recruitmentId) =>
        jsonOk<StatsDailyPoint[]>(
          http.get(`leader/recruitments/${recruitmentId}/stats/daily`),
        ),
      funnel: (recruitmentId) =>
        jsonOk<StatsFunnel>(
          http.get(`leader/recruitments/${recruitmentId}/stats/funnel`),
        ),
    },
    favorites: {
      list: (page, size) =>
        jsonOk<PageResponse<FavoriteClub>>(
          http.get('me/favorites', { searchParams: { page, size } }),
        ),
      ids: () => jsonOk<FavoriteIds>(http.get('me/favorites/ids')),
      add: (clubId) => jsonOk<number>(http.post(`me/favorites/${clubId}`)),
      remove: (clubId) => jsonVoid(http.delete(`me/favorites/${clubId}`)),
    },
    drafts: {
      get: (recruitmentId) =>
        jsonOk<ApplicationDraft>(http.get(`recruitments/${recruitmentId}/draft`)),
      // keepalive — 저장이 떠 있는 동안 새로고침·탭 닫기로 문서가 내려가도 요청이 끝나게 한다.
      upsert: (recruitmentId, payload) =>
        jsonVoid(
          http.put(`recruitments/${recruitmentId}/draft`, { json: payload, keepalive: fitsKeepaliveBody(payload) }),
        ),
      remove: (recruitmentId) =>
        jsonVoid(http.delete(`recruitments/${recruitmentId}/draft`)),
    },
    notices: {
      list: ({ category, tags, keyword, source, page, size }) => {
        const searchParams = new URLSearchParams();
        searchParams.append('page', String(page));
        searchParams.append('size', String(size));
        if (category) searchParams.append('category', category);
        if (keyword) searchParams.append('keyword', keyword);
        if (source) searchParams.append('source', source);
        (tags ?? []).forEach((tag) => searchParams.append('tags', tag));
        return jsonOk<PageResponse<NoticeCardItem>>(
          http.get(`notices?${searchParams.toString()}`),
        );
      },
      detail: (noticeId) =>
        jsonOk<NoticeDetail>(http.get(`notices/${noticeId}`)),
    },
    federationFaqs: {
      list: (params) =>
        jsonOk<PageResponse<FederationFaqItem>>(
          http.get('federation/faqs', { searchParams: cleanParams(params) }),
        ),
      detail: (faqId) => jsonOk<FederationFaqItem>(http.get(`federation/faqs/${faqId}`)),
      // 비로그인도 호출 가능한 공개 경로(permitAll) — http 인스턴스는 토큰이 없으면
      // Authorization 헤더 자체를 붙이지 않으므로(beforeRequest 훅) 별도 분기 불필요.
      submitFeedback: (faqId, payload) =>
        jsonVoid(http.post(`federation/faqs/${faqId}/feedback`, { json: payload })),
    },
    federationFaqCategories: {
      list: () => jsonOk<FederationFaqCategory[]>(http.get('federation/faq-categories')),
    },
    federationInquiries: {
      create: (payload) =>
        jsonOk<number>(http.post('federation/inquiries', { json: payload })),
      listMine: (params) =>
        jsonOk<PageResponse<FederationInquirySummary>>(
          http.get('me/federation-inquiries', { searchParams: cleanParams(params) }),
        ),
      detail: (inquiryId) =>
        jsonOk<FederationInquiryDetail>(http.get(`federation/inquiries/${inquiryId}`)),
      update: (inquiryId, payload) =>
        jsonVoid(http.patch(`federation/inquiries/${inquiryId}`, { json: payload })),
      remove: (inquiryId) =>
        jsonVoid(http.delete(`federation/inquiries/${inquiryId}`)),
      downloadAttachment: (inquiryId, attachmentId) =>
        blobOk(http.get(`federation/inquiries/${inquiryId}/attachments/${attachmentId}`)),
    },
    promotions: {
      list: () => jsonOk<PageResponse<PromotionCard>>(http.get('promotions')),
    },
    publicActivities: {
      list: (params) =>
        jsonOk<PublicActivityFeed>(
          http.get('public-activities', { searchParams: cleanParams(params) }),
        ),
    },
    facilities: {
      list: () => jsonOk<FacilitySummary[]>(http.get('facilities')),
      // usage/get/availability 는 온디맨드 재크롤을 경유할 수 있는 경로 — facilityOnDemand 타임아웃 적용
      usage: (yearMonth) =>
        jsonOk<FacilityUsageResponse>(
          http.get('facilities/usage', {
            searchParams: yearMonth ? { yearMonth } : undefined,
            timeout: REQUEST_TIMEOUT_MS.facilityOnDemand,
          }),
        ),
      get: (facilityId, yearMonth) =>
        jsonOk<FacilityDetailResponse>(
          http.get(`facilities/${facilityId}`, {
            searchParams: yearMonth ? { yearMonth } : undefined,
            timeout: REQUEST_TIMEOUT_MS.facilityOnDemand,
          }),
        ),
      availability: (facilityId, yearMonth) =>
        jsonOk<FacilityAvailabilityResponse>(
          http.get(`facilities/${facilityId}/availability`, {
            searchParams: yearMonth ? { yearMonth } : undefined,
            timeout: REQUEST_TIMEOUT_MS.facilityOnDemand,
          }),
        ),
      purposePresets: () => jsonOk<PurposePreset[]>(http.get('facilities/booking-purpose-presets')),
    },
    facilityBookings: {
      create: (clubId, payload) =>
        jsonOk<CreateFacilityBookingResult>(
          http.post(`clubs/${clubId}/facility-bookings`, { json: payload }),
        ),
      list: (clubId, status) =>
        jsonOk<FacilityBookingSummary[]>(
          http.get(`clubs/${clubId}/facility-bookings`, {
            searchParams: status ? { status } : undefined,
          }),
        ),
      get: (clubId, bookingId) =>
        jsonOk<FacilityBookingDetail>(http.get(`clubs/${clubId}/facility-bookings/${bookingId}`)),
      cancel: (clubId, bookingId) =>
        jsonVoid(http.post(`clubs/${clubId}/facility-bookings/${bookingId}/cancel`)),
    },
    notifications: {
      list: (unreadOnly, page, size) =>
        jsonOk<PageResponse<Notification>>(
          http.get('me/notifications', { searchParams: { unreadOnly, page, size } }),
        ),
      unreadCount: () =>
        jsonOk<{ count: number }>(http.get('me/notifications/unread-count')),
      markRead: (notificationId) =>
        jsonVoid(http.patch(`me/notifications/${notificationId}/read`)),
      markAllRead: () => jsonVoid(http.patch('me/notifications/read-all')),
      markBroadcastRead: (broadcastId) =>
        jsonVoid(http.patch(`me/notifications/broadcasts/${broadcastId}/read`)),
    },
    leaderSuccession: {
      submitRequest: (clubId, payload) =>
        jsonOk<number>(
          http.post(`clubs/${clubId}/leader-succession-requests`, { json: payload }),
        ),
      myLatest: (clubId) =>
        jsonOkNullable<LatestLeaderSuccessionRequest>(
          http.get(`clubs/${clubId}/leader-succession-requests/me/latest`),
        ),
    },
    promotionRequests: {
      submit: (clubId, payload) =>
        jsonOk<number>(
          http.post(`clubs/${clubId}/promotion-requests`, { json: payload }),
        ),
      latest: (clubId) =>
        jsonOkNullable<LatestPromotionRequest>(http.get(`clubs/${clubId}/promotion-requests/latest`)),
    },
    clubRegistrations: {
      checkName: (name) =>
        jsonOk<ClubRegistrationNameAvailability>(
          http.get('club-registrations/name-availability', { searchParams: { name } }),
        ),
      submit: (payload) => jsonOk<{ clubId: number }>(http.post('club-registrations', { json: payload })),
      getMine: () => jsonOkNullable<MyClubRegistrationSummary>(http.get('me/club-registration')),
      getMineDetails: () => jsonOkNullable<MyClubRegistrationDetail>(http.get('me/club-registration/details')),
      cancel: () => jsonVoid(http.delete('me/club-registration')),
    },
    clubMembership: {
      get: (clubId) =>
        jsonOkNullable<MyClubMembership>(http.get(`clubs/${clubId}/membership`)),
    },
    clubNotices: {
      listForClub: (clubId, params) =>
        jsonOk<PageResponse<NoticeCardItem>>(
          http.get(`clubs/${clubId}/notices`, { searchParams: cleanParams(params) }),
        ),
      get: (clubId, noticeId) =>
        jsonOk<ClubNoticeDetail>(http.get(`clubs/${clubId}/notices/${noticeId}`)),
      create: (clubId, payload) =>
        jsonOk<number>(http.post(`clubs/${clubId}/notices`, { json: payload })),
      update: (clubId, noticeId, payload) =>
        jsonVoid(http.patch(`clubs/${clubId}/notices/${noticeId}`, { json: payload })),
      remove: (clubId, noticeId) =>
        jsonVoid(http.delete(`clubs/${clubId}/notices/${noticeId}`)),
    },
    clubEvents: {
      list: (clubId, params) =>
        jsonOk<ClubEventCard[]>(
          http.get(`clubs/${clubId}/events`, { searchParams: cleanParams(params ?? {}) }),
        ),
      listMine: (params) =>
        jsonOk<AdminClubEventCard[]>(
          http.get('me/club-events', { searchParams: cleanParams(params) }),
        ),
      get: (clubId, eventId) =>
        jsonOk<ClubEventDetail>(http.get(`clubs/${clubId}/events/${eventId}`)),
      create: (clubId, payload) =>
        jsonOk<number>(http.post(`clubs/${clubId}/events`, { json: payload })),
      update: (clubId, eventId, payload) =>
        jsonVoid(http.patch(`clubs/${clubId}/events/${eventId}`, { json: payload })),
      remove: (clubId, eventId) =>
        jsonVoid(http.delete(`clubs/${clubId}/events/${eventId}`)),
    },
    globalEvents: {
      list: (params) =>
        jsonOk<GlobalEventCard[]>(
          http.get('global-events', { searchParams: cleanParams(params ?? {}) }),
        ),
      get: (eventId) =>
        jsonOk<GlobalEventDetail>(http.get(`global-events/${eventId}`)),
    },
    reports: {
      submit: (payload) =>
        jsonOk<number>(http.post('reports', { json: payload })),
    },
    admin: createAdminApi({ http, jsonOk, jsonOkNullable, jsonVoid, blobOk }),
    assembly: createAssemblyApi({ http, jsonOk, jsonVoid }),
    applicantInterview: {
      view: (applicationId) =>
        jsonOk<ApplicantInterviewView>(http.get(`applications/${applicationId}/interview`)),
      respond: (applicationId, payload) =>
        jsonVoid(http.put(`applications/${applicationId}/interview-availability`, { json: payload })),
    },
    leader: {
      fees: {
        listPolicies: (clubId) =>
          jsonOk<FeePolicy[]>(http.get(`leader/clubs/${clubId}/fee-policies`)),
        createPolicy: (clubId, payload) =>
          jsonOk<number>(http.post(`leader/clubs/${clubId}/fee-policies`, { json: payload })),
        updatePolicy: (clubId, policyId, payload) =>
          jsonVoid(http.patch(`leader/clubs/${clubId}/fee-policies/${policyId}`, { json: payload })),
        deletePolicy: (clubId, policyId) =>
          jsonVoid(http.delete(`leader/clubs/${clubId}/fee-policies/${policyId}`)),
        generateBills: (clubId, policyId, payload) =>
          jsonOk<GenerateBillsResult>(
            http.post(`leader/clubs/${clubId}/fee-policies/${policyId}/bills`, { json: payload }),
          ),
        listBills: (clubId, params) =>
          jsonOk<PageResponse<FeeBill>>(
            http.get(`leader/clubs/${clubId}/fee-bills`, { searchParams: cleanParams(params) }),
          ),
        cancelBill: (clubId, billId) =>
          jsonVoid(http.delete(`leader/clubs/${clubId}/fee-bills/${billId}`)),
        payments: {
          record: (clubId, billId, payload) =>
            jsonOk<number>(http.post(`leader/clubs/${clubId}/fee-bills/${billId}/payments`, { json: payload })),
          list: (clubId, billId) =>
            jsonOk<Payment[]>(http.get(`leader/clubs/${clubId}/fee-bills/${billId}/payments`)),
          void: (clubId, billId, paymentId, reason) =>
            jsonVoid(http.post(`leader/clubs/${clubId}/fee-bills/${billId}/payments/${paymentId}/void`, { json: { reason } })),
        },
        summary: (clubId, params) =>
          jsonOk<FeeBillSummary>(http.get(`leader/clubs/${clubId}/fee-bills/summary`, { searchParams: cleanParams(params) })),
        receipt: (clubId, billId) =>
          jsonOk<Receipt>(http.get(`leader/clubs/${clubId}/fee-bills/${billId}/receipt`)),
        account: {
          get: (clubId) =>
            jsonOk<FeeAccount>(http.get(`leader/clubs/${clubId}/fee-account`)),
          upsert: (clubId, payload) =>
            jsonOk<number>(http.put(`leader/clubs/${clubId}/fee-account`, { json: payload })),
          remove: (clubId) =>
            jsonVoid(http.delete(`leader/clubs/${clubId}/fee-account`)),
        },
        bank: {
          status: (clubId) =>
            jsonOk<BankMatchingStatus>(http.get(`leader/clubs/${clubId}/bank-matching`)),
          // 보안: payload(계좌 비번·주민번호)는 절대 로깅/영속화하지 않는다 — 요청 본문으로만 전달한다.
          sync: (clubId, payload) =>
            jsonOk<SyncResult>(
              http.post(`leader/clubs/${clubId}/bank-transactions/sync`, {
                json: payload,
                timeout: REQUEST_TIMEOUT_MS.bankSync,
              }),
            ),
          list: (clubId, params) =>
            jsonOk<PageResponse<BankTransaction>>(
              http.get(`leader/clubs/${clubId}/bank-transactions`, { searchParams: cleanParams(params) }),
            ),
          approve: (clubId, txId, feeBillId) =>
            jsonVoid(
              http.post(`leader/clubs/${clubId}/bank-transactions/${txId}/approve`, {
                json: { feeBillId },
              }),
            ),
          ignore: (clubId, txId) =>
            jsonVoid(http.post(`leader/clubs/${clubId}/bank-transactions/${txId}/ignore`)),
          unmatch: (clubId, txId) =>
            jsonVoid(http.post(`leader/clubs/${clubId}/bank-transactions/${txId}/unmatch`)),
        },
      },
      cashbook: {
        list: (clubId, params) =>
          jsonOk<PageResponse<CashbookEntry>>(
            http.get(`leader/clubs/${clubId}/cashbook`, { searchParams: cleanParams(params) }),
          ),
        summary: (clubId, params) =>
          jsonOk<CashbookSummary>(
            http.get(`leader/clubs/${clubId}/cashbook/summary`, { searchParams: cleanParams(params) }),
          ),
        create: (clubId, payload) =>
          jsonOk<number>(http.post(`leader/clubs/${clubId}/cashbook`, { json: payload })),
        update: (clubId, entryId, payload) =>
          jsonVoid(http.patch(`leader/clubs/${clubId}/cashbook/${entryId}`, { json: payload })),
        remove: (clubId, entryId) =>
          jsonVoid(http.delete(`leader/clubs/${clubId}/cashbook/${entryId}`)),
        setExclusion: (clubId, entryId, excluded) =>
          jsonVoid(http.patch(`leader/clubs/${clubId}/cashbook/${entryId}/exclusion`, { json: { excluded } })),
      },
    },
    my: {
      fees: (params) =>
        jsonOk<MyFee[]>(http.get('my/fees', { searchParams: cleanParams(params) })),
      feeReceipt: (billId) =>
        jsonOk<Receipt>(http.get(`my/fees/${billId}/receipt`)),
    },
    interviewRounds: {
      candidates: (recruitmentId, includeUndecided) =>
        jsonOk<InterviewRoundCandidate[]>(
          http.get(`leader/recruitments/${recruitmentId}/interview-round-candidates`, {
            searchParams: { includeUndecided },
          }),
        ),
      list: (recruitmentId) =>
        jsonOk<InterviewRoundSummary[]>(
          http.get(`leader/recruitments/${recruitmentId}/interview-rounds`),
        ),
      detail: (roundId) =>
        jsonOk<InterviewRoundDetail>(
          http.get(`leader/interview-rounds/${roundId}`),
        ),
      create: (recruitmentId, payload) =>
        jsonOk<CreateInterviewRoundResult>(
          http.post(`leader/recruitments/${recruitmentId}/interview-rounds`, { json: payload }),
        ),
      update: (roundId, payload) =>
        jsonVoid(http.patch(`leader/interview-rounds/${roundId}`, { json: payload })),
      // 값이 없으면 searchParams 를 넘기지 않는다 — 빈 값(?expectedRoundStatus=)은 서버 검사를 끄고, ky 는 빈 searchParams 에도 '?' 를 붙인다.
      cancel: (roundId, expectedRoundStatus) =>
        jsonVoid(
          http.post(
            `leader/interview-rounds/${roundId}/cancel`,
            expectedRoundStatus === undefined ? undefined : { searchParams: { expectedRoundStatus } },
          ),
        ),
      createSlots: (roundId, payload) =>
        jsonOk<CreateRoundSlotsResult>(
          http.post(`leader/interview-rounds/${roundId}/slots`, { json: payload }),
        ),
      deleteSlot: (slotId) =>
        jsonVoid(http.delete(`leader/interview-slots/${slotId}`)),
      requestAvailability: (roundId) =>
        jsonOk<AvailabilityRequestResult>(
          http.post(`leader/interview-rounds/${roundId}/request-availability`),
        ),
      autoAssign: (roundId) =>
        jsonOk<RoundAutoAssignResult>(
          http.post(`leader/interview-rounds/${roundId}/auto-assign`),
        ),
      assignMemberSchedule: (roundId, memberId, payload) =>
        jsonVoid(
          http.put(`leader/interview-rounds/${roundId}/members/${memberId}/schedule`, { json: payload }),
        ),
      unassignMemberSchedule: (roundId, memberId) =>
        jsonVoid(
          http.delete(`leader/interview-rounds/${roundId}/members/${memberId}/schedule`),
        ),
      excludeMember: (roundId, memberId) =>
        jsonVoid(
          http.post(`leader/interview-rounds/${roundId}/members/${memberId}/exclude`),
        ),
      confirm: (roundId, force) =>
        jsonOk<RoundConfirmResult>(
          http.post(`leader/interview-rounds/${roundId}/confirm`, {
            searchParams: { force },
          }),
        ),
      remind: (roundId) =>
        jsonOk<AvailabilityRequestResult>(
          http.post(`leader/interview-rounds/${roundId}/remind`),
        ),
      updateSlot: (slotId, payload) =>
        jsonVoid(
          http.patch(`leader/interview-slots/${slotId}`, { json: payload }),
        ),
    },
    raw: http,
  };
}
