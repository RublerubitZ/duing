# Du-ing 요구사항 정의서

대구대학교 동아리 통합 플랫폼 **Du-ing(두잉)** 의 백엔드 기능 요구사항.
본 문서는 MVP 범위를 정의하며, 변경이 필요한 경우 PR 로 함께 갱신한다.

> 마지막 갱신: 2026-05-14 — MVP 4도메인(User / Club / Recruitment / Application) 정의.

---

## 1. 시스템 개요

### 1.1 목적
대구대학교 동아리의 모집·지원·관리 과정을 통합 플랫폼으로 제공해, 학생은 동아리를 쉽게 탐색·지원하고 동아리장과 총동연은 효율적으로 운영·관리한다.

### 1.2 사용자 역할 (RBAC — Global vs Club-scoped)

권한은 **시스템 전역(Global)** 과 **동아리 단위(Club-scoped)** 두 축으로 분리된다.

**Global role** — `users.role`:

| 역할 | Enum | 권한 요약 |
|---|---|---|
| 일반 재학생 | `STUDENT` | 동아리 탐색·지원, 본인 지원 현황 확인 |
| 총동연(관리자) | `ADMIN` | 동아리 등록·승인·운영 상태 관리 |

**Club-scoped role** — `club_members.role` (특정 동아리에 대한 역할):

| 역할 | Enum | 권한 요약 |
|---|---|---|
| 회원 | `MEMBER` | 해당 동아리 소속. 운영 권한 없음 |
| 운영진 | `OFFICER` | 해당 동아리의 모집 공고 작성·지원자 관리 보조 |
| 회장 | `LEADER` | 해당 동아리의 모든 운영 권한 (OFFICER 포함) |

권한 검증 흐름:
- "총동연 동아리 등록" → `users.role == ADMIN`
- "모집 공고 생성/지원자 관리" → `club_members.role ∈ {LEADER, OFFICER}` (`canManageClub()`)
- 가입 시 기본 Global role 은 `STUDENT`. ADMIN 승격은 별도 admin API (현재 미구현, 운영자 DB 수동).
- 동아리 생성 시 designated leader → `ClubMember(LEADER)` 자동 등록.
- 지원 합격(`ACCEPTED`) 시 지원자 → `ClubMember(MEMBER)` 자동 등록 (멱등).

### 1.3 MVP 범위

- User: 회원가입 · 로그인 · 내 정보 조회
- Club: 목록 · 상세 · 생성(총동연) · 운영 상태 변경
- ClubMember: 동아리 멤버십(생성 시 자동 LEADER, 지원 합격 시 자동 MEMBER)
- Recruitment: 달력 조회 · 상세 · 생성(LEADER/OFFICER)
- Application: 지원 제출 · 내 지원 목록 · 지원자 관리(LEADER/OFFICER)

활동 피드(Feed), 파일/이미지 업로드, 푸시 알림은 MVP 이후 확장.
ClubMember 운영(승급/강등·추방·탈퇴·정상 인계)은 이미 제공. 잠수 LEADER 대상 OFFICER 승계 요청·승인 + ADMIN 강제 LEADER 지정 + 권한 변경 감사 로그는 §2.6 참조.

---

## 2. 도메인 요구사항

### 2.1 User (사용자)

**엔티티 필드**: `id`, `studentId`, `name`, `passwordHash`, `role`, `grade`, `college`, `major`, `phone`, `phoneVerifiedAt`

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| U-1 | 회원가입 | `studentId`(8자리 숫자), `name`(≤50), `password`(8~20자·2종 조합), `grade`, `college`, `major`, `verificationToken`(MO 인증 세션), 약관 동의 2종 | 생성된 `userId` (201) | 미인증·만료·용도 불일치 토큰 403(`PHONE_NOT_VERIFIED`), 중복 학번·전화번호 409, 입력 검증 실패 400 |
| U-2 | 로그인 | `studentId`(8자리 숫자), `password` | `accessToken`, `tokenType="Bearer"`, `refreshToken`, `user` (200) | 자격 증명 실패 401 |
| U-3 | 내 정보 조회 | (JWT) | `id`, `studentId`, `name`, `phone`, `role`, `grade` (200) | 미인증 401 |
| U-4 | 휴대폰 MO 인증 시작 | `phone`, `?qr=true` | `verificationToken`, `code`, `moNumber`, `qrCode?`, 만료 정보 (201) | 가입된 번호 409, 쿨다운·IP 한도·번호+IP당 시간당 한도(5회) 429 |
| U-5 | 휴대폰 MO 인증 상태 조회 | `verificationToken` (body — `POST /auth/phone-verifications/status`, 토큰이 URL에 남지 않도록 조회용 POST) | `status`(PENDING/VERIFIED/EXPIRED), `expiresInSeconds`, `maskedPhone` (200) | 빈 토큰 400, 미존재 토큰 404, 세션 토큰 폴링 한도(주 원인)·IP 백스톱 429, 일일 쿼터 초과 503(`SMS_POLL_QUOTA_EXCEEDED`), 같은 네트워크의 하루 몫 초과 503(`SMS_POLL_NETWORK_QUOTA_EXCEEDED`), Octomo 자체 한도 초과 503(`SMS_VENDOR_QUOTA_EXCEEDED`) |
| U-6 | 카카오 로그인(웹) | `code`(카카오 인가 코드), `rememberMe?` | 연결된 회원: 쿠키 3종 + `{linked: true, user}` / 아니면 `{linked: false, linkTicket, kakaoNickname}` (200) | 코드 오류 400(`KAKAO_AUTH_FAILED`), 정지 403, 요청 과다 429, 비밀번호 오입력 잠금 429, 카카오 장애 502, 꺼짐 503 |
| U-7 | 카카오 연결 증표 발급 | `code` | `linkTicket`, `kakaoNickname` (200) — 세션을 만들지 않는다 | 코드 오류 400(`KAKAO_AUTH_FAILED`), 요청 과다 429, 카카오 장애 502, 꺼짐 503 |
| U-8 | 카카오 연결 | (JWT) `linkTicket`, `currentPassword` | 201 | 증표 만료·변조 400(`KAKAO_LINK_TICKET_INVALID`), 비밀번호 틀림 400(`INVALID_CURRENT_PASSWORD`), 이미 연결 409, 시도 과다 429 |
| U-9 | 카카오 연결 조회 | (JWT) | `linked`, `linkedAt` (200) | 미인증 401 |
| U-10 | 카카오 연결 해제 | (JWT) | 204 (연결이 없어도 204) | 미인증 401 |

**비기능 요구사항**
- 비밀번호는 `BCryptPasswordEncoder` 로 해싱 후 저장 (평문 저장 금지).
- JWT 는 `HS256`. Access Token 수명은 30분(코드 상수, 설정 없음)이고 Refresh Token(30일, 갱신마다 연장)으로 갱신한다.
- 가입 시 기본 role 은 `STUDENT`. `LEADER` / `ADMIN` 승격은 별도 admin API 로만 가능(현재 미구현).
- 가입 진위 확인은 휴대폰 MO 인증(Octomo, 대표번호 1666-3538)으로만 수행한다 — 전화번호는 인증 세션에서 확정된 값이 저장되고, 사용된 세션은 즉시 소비된다. 이메일 필드·이메일 인증은 제거됨(물리 컬럼 drop 은 안정화 후). 상세는 docs/superpowers/specs/2026-07-09-student-id-login-mo-auth-design.md
- 카카오 로그인은 가입한 회원이 계정에 덧붙이는 두 번째 로그인 수단이다 — 카카오로 가입할 수 없고 모든 회원은 비밀번호를 가진다. 연결에는 현재 비밀번호가 필요하고, 비밀번호 변경·재설정·탈퇴·관리자 지정 때 연결이 해제된다. 상세는 docs/superpowers/specs/2026-12-18-kakao-login-link-design.md
- 비밀번호 오입력으로 잠긴 계정은 카카오 로그인도 할 수 없다.

---

### 2.2 Club (동아리)

**엔티티 필드**: `id`, `name`, `category`(enum), `division`, `description`, `logoUrl`, `coverUrl`, `tags`(text[]), `snsLinks`(jsonb), `faqs`(jsonb), `status`(enum), `centralClub`, `rejectionReason`, `statusChangedBy`, `statusChangedAt`. 활동사진은 별도 `club_photo` 테이블.
> 회장 정보는 `club_members` 테이블의 `role = LEADER` 행에서 도출 (Club 자체 컬럼 아님).

**`ClubCategory`**: `ACADEMIC` / `CULTURE` / `ART` / `SPORTS` / `VOLUNTEER` / `RELIGION` / `HOBBY` / `OTHER`
**`ClubStatus`**: `PENDING_APPROVAL`(승인 대기) / `ACTIVE`(운영 중) / `INACTIVE`(중단) / `REJECTED`(거절)

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| C-1 | 동아리 목록 조회 | `category?`, `division?`, `keyword?`, `Pageable` | `PageResponse<ClubSummaryResponse>` (200) | — |
| C-2 | 동아리 상세 조회 | `clubId` | `ClubDetailResponse` (200) | 동아리 없음 404 |
| C-3 | 동아리 생성 (ADMIN) | `name`, `category`, `division?`, `description?`, `logoUrl?`, `leaderId` | 생성된 `clubId` (201) | 중복 이름 409, leader User 없음 404, 권한 없음 403 |
| C-4 | 동아리 상태 변경 (ADMIN) | `clubId`, `status`, `rejectionReason?` (REJECTED 전이 시 필수) | 204 | 동아리 없음 404, 권한 없음 403, 잘못된 전이 400, 거절 사유 누락 400 |
| C-5 | 중앙동아리 토글 (ADMIN) | `clubId`, `centralClub`(boolean) | 204 | 동아리 없음 404, 권한 없음 403 |

**비기능 요구사항**
- 목록 검색 `keyword` 는 `name`/`description` 부분 일치 (대소문자 무시).
- 페이지네이션 기본: `page=0, size=20, sort=name,asc`.
- 추후 `recruitmentStatus` 필터(모집 중인 동아리만) 추가 예정 — Recruitment 와 join.
- 상태 전이는 다음 매트릭스만 허용 — `PENDING_APPROVAL → ACTIVE | REJECTED` / `ACTIVE → INACTIVE` / `INACTIVE → ACTIVE` / `REJECTED → PENDING_APPROVAL` (재심사). 그 외 전이는 400.
- REJECTED 전이 시 `rejectionReason` 은 필수(공백만 제출 시 400). 다른 상태로 전환 시 기존 `rejectionReason` 은 자동 null 정리.
- 상태 변경자(`statusChangedBy`)와 변경 시각(`statusChangedAt`)은 ADMIN 콘솔에 노출 (감사 목적). 공개 API 응답에서는 미노출.
- `centralClub` 은 boolean 플래그. `division` 과 직교 — 공개 카드/상세에서 두 정보를 병행 노출(중앙동아리이면서 학과명도 표기 가능).
- 거절 사유(`rejectionReason`)는 공개 API 미노출 (어드민 응답에서만).

---

### 2.3 Recruitment (모집 공고)

**엔티티 필드**: `id`, `clubId`(FK), `title`, `content`, `startDate`, `endDate`, `capacity`, `applicationMode`(SELF|EXTERNAL), `externalFormUrl`, `useInterview`, `targetRole`(MEMBER|OFFICER), `status`(enum)
**연관 엔티티**: `RecruitmentForm` (`recruitmentId` 1:1, `questions` JSONB)

**`RecruitmentStatus`**: `OPEN` / `CLOSED`
**실효 상태(`effectivelyOpen`)**: `status == OPEN && today <= endDate` — 조회 시점 계산.

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| R-1 | 모집 달력 조회 | `yearMonth`(yyyy-MM) | `List<RecruitmentSummaryResponse>` — 해당 월과 기간이 겹치는 공고를 `startDate` 오름차순 (200) | 입력 형식 오류 400 |
| R-2 | 모집 상세 조회 | `recruitmentId` | `RecruitmentDetailResponse` (질문 목록 포함) (200) | 공고 없음 404 |
| R-3 | 모집 공고 생성 (LEADER/OFFICER) | `clubId`, `title`, `content?`, `startDate`, `endDate`, `capacity`(≥1), `questions[]?` | 생성된 `recruitmentId` (201) | 동아리 없음 404, 운영진 아님 403, 정원/기간 검증 실패 400 |

**비기능 요구사항**
- 모집 기간 검증: `endDate >= startDate` (DB CHECK + 엔티티 생성 시 검증).
- `capacity > 0` (DB CHECK + 엔티티 생성 시 검증).
- `capacity` 는 안내값이다 — 지원 접수 상한이 아니며 제출 시 정원 검사를 하지 않는다(심사형 모집). 화면 문구는 "모집 인원".
- 동아리장 권한: `currentUser.id == club.leader_id` 매칭으로만 통과.
- 모집 자동 마감은 조회 시점 계산 (스케줄러 미사용, MVP).

---

### 2.4 Application (지원)

**엔티티 필드**: `id`, `recruitmentId`(FK), `userId`(FK), `answers` JSONB, `status`(enum), `interviewAt`, `interviewLocation`
**`ApplicationStatus`**: `SUBMITTED` → `UNDER_REVIEW` → (`INTERVIEW_PENDING` if recruitment.useInterview) → `ACCEPTED` / `REJECTED`

> Application 도메인은 아직 미구현. 아래는 합의된 명세.

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| A-1 | 지원 제출 (STUDENT) | `recruitmentId`, `answers[]` | 생성된 `applicationId` (201) | 공고 없음 404, 마감 상태 400, 중복 지원 409 |
| A-2 | 내 지원 목록 조회 (STUDENT) | (JWT) | `List<ApplicationSummaryResponse>` (200) | — |
| A-3 | 지원자 목록 조회 (LEADER/OFFICER) | `recruitmentId` | `List<ApplicantResponse>` (200) | 운영진 아님 403 |
| A-4 | 지원자 상태 변경 (LEADER/OFFICER) | `applicationId`, `status`(ACCEPTED/REJECTED) | 204 | 지원 없음 404, 운영진 아님 403, 잘못된 상태 전이 400. 합격 시 `ClubMember(MEMBER)` 자동 등록 |

**비기능 요구사항**
- `(recruitmentId, user_id)` 부분 유니크 인덱스(deleted_at IS NULL) — 활성 지원은 1건만.
- 지원 답변 개수 = `RecruitmentForm.questions` 길이와 동일해야 함.

---

### 2.5 Report (신고)

**엔티티 필드**: `id`, `reporterId`(FK users), `targetType`(enum), `targetId`, `reasonCode`(enum), `detail`, `status`(enum), `actionNote`, `handledBy`(FK users), `handledAt`. 다형 대상(Club/Recruitment)을 `(targetType, targetId)` 단일 테이블로 저장(애플리케이션 레벨 FK 보장).

**`ReportTargetType`**: `CLUB` / `RECRUITMENT`
**`ReportReasonCode`**: `SPAM` / `FRAUD` / `INAPPROPRIATE` / `IMPERSONATION` / `OTHER`
**`ReportStatus`**: `PENDING` → `RESOLVED` / `DISMISSED` (종결 상태 재변경 불가)

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| RP-1 | 신고 제출 (로그인 사용자) | `targetType`, `targetId`, `reasonCode`, `detail?`(≤1000) | 생성된 `reportId` (201) | 미인증 401, 셀프신고(LEADER/OFFICER) 400, 대상 없음 404, PENDING 중복 409 |
| RP-2 | 신고 목록 조회 (ADMIN) | `status?`, `targetType?`, `Pageable` | `PageResponse<ReportSummaryResponse>` (200) | 401 / 403 |
| RP-3 | 신고 상세 조회 (ADMIN) | `reportId` | `ReportDetailResponse` (200) | 401 / 403 / 404 |
| RP-4 | 신고 처리 (ADMIN) | `reportId`, `status`(RESOLVED/DISMISSED), `actionNote?`(≤1000) | 204 | 401 / 403 / 404 / 잘못된 전이 400 |

**비기능 요구사항**
- 조건부 유니크 인덱스: `(reporter_id, target_type, target_id) WHERE status='PENDING' AND deleted_at IS NULL` — 동일 신고자×대상 PENDING 1건 제한.
- 셀프신고 차단: 신고자가 대상 동아리/공고의 `LEADER` 또는 `OFFICER`이면 400.
- 처리 결과(`RESOLVED`/`DISMISSED`)는 PENDING 에서만 전이 가능. 종결 후 재처리·되돌리기 불가.
- 공개 API 미노출. 모든 조회/처리는 `/api/v1/admin/reports/**` (ADMIN 전용).
- 실제 제재(예: Club 상태 변경)는 본 도메인이 아닌 기존 ADMIN API 를 ADMIN 이 수동 호출 — `Report` 는 기록·상태만 관리.

---

### 2.6 Leader Succession (회장 승계 / 권한 복구)

**엔티티 필드 (LeaderSuccessionRequest)**: `id`, `clubId`(FK), `requesterUserId`(FK users), `reason`(≤1000), `status`(PENDING/APPROVED/REJECTED), `actionNote`, `handledBy`, `handledAt`.

**감사 로그 (ClubMemberHistory)**: 모든 권한 변경(`ROLE_CHANGED`, `LEADER_TRANSFERRED`, `LEFT`, `REMOVED`, `ADMIN_LEADER_ASSIGNED`, `SUCCESSION_APPROVED`)을 `(club_id, target_user_id, actor_user_id, event_type, from_role, to_role, reason)` 으로 기록.

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| LS-1 | 승계 요청 제출 (OFFICER) | `clubId`, `reason` | `requestId` (201) | 401 / 400 OFFICER 아님 / 404 club 없음 / 409 PENDING 중복 |
| LS-2 | 승계 목록 (ADMIN) | `status?`, `clubId?`, Pageable | `PageResponse<SuccessionRequestSummaryResponse>` (200) | 401/403 |
| LS-3 | 승계 상세 (ADMIN) | `requestId` | `SuccessionRequestDetailResponse` (200) | 401/403/404 |
| LS-4 | 승계 처리 (ADMIN) | `requestId`, `status`(APPROVED/REJECTED), `actionNote?` | 204 | 400 잘못된 전이 / LEADER 부재 / 요청자 OFFICER 아님 |
| LH-1 | ADMIN 강제 LEADER 지정 | `clubId`, `newLeaderUserId`, `reason` | 204 | 400 LEADER 존재 / 404 club·후보 없음 |
| LH-2 | 동아리 권한 이력 (ADMIN) | `clubId`, Pageable | `PageResponse<ClubMemberHistoryResponse>` (200) | 401/403/404 |

**비기능 요구사항**
- 조건부 유니크: `(club_id) WHERE status='PENDING' AND deleted_at IS NULL` — 동아리당 PENDING 1건.
- APPROVED 시 단일 트랜잭션 + PESSIMISTIC_WRITE 로 두 ClubMember 행 교환.
- ADMIN 강제 지정은 LEADER 존재 시 400 — 정상 인계 경로 사용.
- 모든 권한 변경은 ClubMemberHistory 에 자동 기록.

---

### 2.7 Central Club Recertification (중앙동아리 연간 재인증)

**엔티티 필드 (RecertificationRound)**: `id`, `year`, `label`, `status`(OPEN/CLOSED), `openedBy`, `openedAt`, `closedBy`, `closedAt`.
**엔티티 필드 (RecertificationRequest)**: `id`, `roundId`, `clubId`, `leaderUserId`, `contactEmail`, `contactPhone`, `operatingYear`, `notes`(≤2000), `status`(PENDING/APPROVED/REJECTED), `actionNote`, `handledBy`, `handledAt`.
**Club 변경**: `last_verified_year INT` 컬럼 추가.

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| RR-1 | 라운드 열기 (ADMIN) | `year`, `label` | `roundId` (201) | 401 / 403 / 409 동일 year OPEN 존재 |
| RR-2 | 라운드 닫기 (ADMIN) | `roundId` | 204 | 400 이미 CLOSED / 401 / 403 / 404 |
| RR-3 | 라운드 목록 (ADMIN) | `status?`, Pageable | `PageResponse<RecertificationRoundResponse>` (200) | 401 / 403 |
| RC-1 | 재인증 제출 (LEADER) | `clubId`, `contactEmail`, `contactPhone`, `operatingYear`, `notes?` | `requestId` (201) | 401 / 400 비-LEADER·비-중앙동아리·OPEN 라운드 없음 / 404 club / 409 PENDING 중복 |
| RC-2 | 재인증 목록 (ADMIN) | `roundId?`, `status?`, Pageable | `PageResponse<RecertificationRequestSummaryResponse>` (200) | 401 / 403 |
| RC-3 | 재인증 상세 (ADMIN) | `requestId` | `RecertificationRequestDetailResponse` (200) | 401 / 403 / 404 |
| RC-4 | 재인증 처리 (ADMIN) | `requestId`, `status`(APPROVED/REJECTED), `actionNote?` | 204. APPROVED 시 club.lastVerifiedYear=round.year | 400 잘못된 전이 / 401 / 403 / 404 |
| RC-5 | 미인증 동아리 조회 (ADMIN) | `operatingYear`, Pageable | `PageResponse<CentralClubRecertificationStatusResponse>` (200) | 401 / 403 |

**비기능 요구사항**
- 조건부 unique: `(year) WHERE status='OPEN'` — 연도당 OPEN 라운드 1개.
- 조건부 unique: `(round_id, club_id) WHERE status='PENDING'` — 라운드당 동아리당 PENDING 1건.
- 라운드 닫힘 후에도 기존 PENDING 은 ADMIN 이 계속 처리 가능. 새 제출만 차단.
- EXPIRED 판정은 계산값: `central_club AND (last_verified_year IS NULL OR last_verified_year < operatingYear)`.
- `central_club` 자동 해제 없음. ADMIN 이 RC-5 결과 보고 기존 C-5 API 로 수동 해제.

---

### 2.8 Promotion (홍보 큐레이션 배너)

**엔티티 필드 (PromotionRequest)**: `id`, `clubId`, `requesterUserId`(LEADER/OFFICER), `title`(≤80), `description`(≤2000), `suggestedBannerImageUrl?`, `suggestedLinkUrl?`, `status`(PENDING/ACCEPTED/REJECTED), `actionNote`, `handledBy`, `handledAt`.
**엔티티 필드 (Promotion)**: `id`, `clubId?`, `title`(≤120), `bannerImageUrl`, `linkUrl?`, `active`, `displayOrder`, `createdBy`.

| ID | 기능 | 입력 | 출력 | 예외 |
|---|---|---|---|---|
| PR-1 | 홍보 요청 제출 (LEADER/OFFICER) | `clubId`, `title`, `description`, `suggestedBannerImageUrl?`, `suggestedLinkUrl?` | `requestId` (201) | 401 / 403 운영진 아님 / 404 club / 409 PENDING 중복 |
| PR-2 | 홍보 요청 목록 (ADMIN) | `status?`, `clubId?`, Pageable | `PageResponse<PromotionRequestSummaryResponse>` (200) | 401 / 403 |
| PR-3 | 홍보 요청 상세 (ADMIN) | `requestId` | `PromotionRequestDetailResponse` (200) | 401 / 403 / 404 |
| PR-4 | 홍보 요청 처리 (ADMIN) | `requestId`, `status`(ACCEPTED/REJECTED), `actionNote?` | 204 | 400 잘못된 전이 / 401 / 403 / 404 |
| PM-1 | 배너 생성 (ADMIN) | `clubId?`, `title`, `bannerImageUrl`, `linkUrl?`, `active`, `displayOrder` | `promotionId` (201) | 400 / 401 / 403 / 404 |
| PM-2 | 배너 수정 (ADMIN) | partial fields + `clearClubId?` | 204 | 400 / 401 / 403 / 404 |
| PM-3 | 배너 삭제 (ADMIN) | `promotionId` | 204 | 401 / 403 / 404 |
| PM-4 | 배너 관리 목록 (ADMIN) | `active?`, `clubId?`, Pageable | `PageResponse<AdminPromotionResponse>` (200) | 401 / 403 |
| PM-5 | 공개 배너 목록 (비로그인 포함) | Pageable | `PageResponse<PromotionCardResponse>` (200) | — |

**비기능 요구사항**
- 조건부 unique: `(club_id) WHERE status='PENDING'` — 동아리당 PENDING 1건.
- Promotion 은 ADMIN 큐레이션. PromotionRequest 의 ACCEPTED 는 Promotion 자동 생성으로 이어지지 않음(완전 분리).
- 공개 GET `/promotions` 는 `active=true AND deleted_at IS NULL` 만 반환, `displayOrder ASC, createdAt DESC` 정렬.
- 이미지 업로드는 기존 `FileStorageService` 흐름으로 진행하고, 응답 URL 을 `suggestedBannerImageUrl` / `bannerImageUrl` 필드에 전달한다.

---

## 3. 공통 / 비기능 요구사항

### 3.1 응답 표준

```json
// 성공
{ "ok": true, "data": <T>, "message": null }

// 실패
{ "ok": false, "data": null, "message": "에러 메시지" }
```

목록은 `PageResponse<T>` 로 래핑: `content`, `page`, `size`, `totalElements`, `totalPages`, `hasNext`.

### 3.2 HTTP 상태 컨벤션

| 상태 | 의미 |
|---|---|
| 200 | GET 성공 |
| 201 | POST 생성 성공 |
| 204 | PUT/PATCH/DELETE 성공 (응답 본문 없음) |
| 400 | 입력 검증 실패 |
| 401 | 미인증 |
| 403 | 권한 부족 |
| 404 | 리소스 없음 |
| 409 | 충돌(중복) |
| 500 | 서버 오류 |

### 3.3 보안

- 모든 비공개 API 는 `Authorization: Bearer <JWT>` 헤더 필요.
- 비밀번호·토큰 등 민감 정보는 로그에 기록 금지.
- 시크릿(`DB_PASSWORD`, `JWT_SECRET`)은 환경변수로만 주입.

### 3.4 데이터

- Soft delete: `deleted_at` 컬럼 + `@SQLDelete` + `@SQLRestriction`. 물리 삭제 금지.
- 모든 엔티티는 `BaseEntity` 상속: `id`, `createdAt`, `updatedAt`, `deletedAt`.
- 마이그레이션: Flyway. 기존 파일 수정 금지, 새 버전 파일만 추가.

### 3.5 검증

- Request DTO 의 모든 필드는 적합한 Bean Validation 어노테이션 적용.
- 메시지는 **한국어**, 사용자가 이해할 수 있는 표현.
- 예: `@NotBlank(message = "이메일은 필수 입력값입니다.")`.

### 3.6 페이지네이션

- 목록 API 는 Spring `Pageable` 을 사용 (`?page=0&size=20&sort=createdAt,desc`).
- 응답은 `PageResponse<T>` 래퍼.

---

## 4. 환경 / 인프라

| 항목 | 로컬 | 배포(TBD) |
|---|---|---|
| DB | Supabase 공유 Postgres 인스턴스 | (TBD) Supabase Production 또는 RDS |
| 파일 저장 | 로컬 디렉터리 (`/tmp/duing/uploads`) | (TBD) S3 — `S3FileStorageService` 구현체 교체 |
| 인증 | JWT (HS256) | 동일 |
| 모니터링 | Actuator `/actuator/health` | (TBD) Prometheus / Grafana |

---

## 5. 향후 확장 (Out of MVP)

- 활동 피드 (FeedPost, 이미지 업로드)
- 푸시 알림 (모집 시작·마감, 합격·불합격)
- OAuth2 소셜 로그인 (대구대학교 통합 인증)
- 통계 대시보드 (총동연용)
- 동아리장 인수인계(leaderId 변경 워크플로우)

---

## 6. 변경 이력

| 일자 | 변경 내용 |
|---|---|
| 2026-05-14 | 최초 작성. User/Club/Recruitment 구현 완료, Application 명세 확정 |
| 2026-05-15 | MVP 재정의 (Phase 0 토대): clubs(cover_url/tags/sns_links/faqs), club_photo 테이블, recruitment(application_mode/external_form_url/use_interview/target_role), application(interview_at/interview_location), ApplicationStatus 5단계, 학교 도메인 이메일 검증, Supabase Storage 어댑터, InterviewNotificationService 추상화, ClubAuthService 권한 헬퍼. 상세는 docs/superpowers/specs/2026-05-15-duing-full-flow-design.md |
| 2026-07-10 | 학번 로그인 + 휴대폰 MO 인증 전환 (PR2): U-1~U-3 개정, U-4·U-5(MO 인증 API) 추가. 로그인 식별자 email→studentId(8자리), 가입은 verificationToken 소비 방식, 이메일 인증 API·email 노출 제거, users.email nullable(V80). 상세는 docs/superpowers/specs/2026-07-09-student-id-login-mo-auth-design.md |
| 2026-07-12 | U-5 개정(#626): 상태 조회를 `GET .../{verificationToken}` → `POST /auth/phone-verifications/status`(body 토큰)로 전환 — 토큰 URL 노출(Access Log·프록시·Sentry breadcrumb) 제거. 구 GET 삭제, 빈 토큰 400 추가 |
| 2026-12-18 | 카카오 로그인(연동형) 추가: U-6~U-10, `user_social_account`(V145). 상세는 docs/superpowers/specs/2026-12-18-kakao-login-link-design.md |
