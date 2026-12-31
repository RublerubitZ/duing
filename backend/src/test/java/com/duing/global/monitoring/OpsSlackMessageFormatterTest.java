package com.duing.global.monitoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.adminconsole.service.dto.query.JobHealth;
import com.duing.domain.adminconsole.service.dto.query.JobStatusQuery;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.fee.entity.Bank;
import com.duing.domain.notification.event.FacilityBookingCancelledEvent;
import com.duing.domain.notification.event.FacilityBookingConflictEvent;
import com.duing.domain.notification.event.FacilityBookingRejectedEvent;
import com.duing.domain.notification.event.FacilityBookingSubmittedEvent;
import com.duing.domain.notification.event.RecruitmentOpenedEvent;
import com.duing.domain.user.entity.AdminUserAction;
import com.duing.domain.user.service.MoPollThrottle;
import com.duing.global.jobrun.JobRunOutcome;
import com.duing.global.jobrun.MonitoredJob;
import com.duing.global.monitoring.event.AdminUserActionEvent;
import com.duing.global.monitoring.event.AssemblyVerificationRequestedEvent;
import com.duing.global.monitoring.event.ClubClosedEvent;
import com.duing.global.monitoring.event.ClubCreatedEvent;
import com.duing.global.monitoring.event.ClubInviteAutoApproveIssuedEvent;
import com.duing.global.monitoring.event.ClubStatusChangedEvent;
import com.duing.global.monitoring.event.FeeAccountCreatedEvent;
import com.duing.global.monitoring.event.UserRegisteredEvent;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class OpsSlackMessageFormatterTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 8, 22, 23, 41);
    private static final Clock FIXED_CLOCK = Clock.fixed(NOW.atZone(SEOUL).toInstant(), SEOUL);

    private final MoPollThrottle moPollThrottle = new MoPollThrottle(1_000);
    private final OpsSlackMessageFormatter formatter =
            new OpsSlackMessageFormatter("production", moPollThrottle, FIXED_CLOCK);

    @Test
    @DisplayName("회원가입 메시지는 이름·학번·UserId·환경·KST 가입시간·Octomo 자체 집계 줄을 명시 필드로만 조립한다")
    void userRegisteredMessageContainsExplicitFieldsOnly() {
        moPollThrottle.reserveDailyQuota("203.0.113.7", NOW);
        moPollThrottle.reserveDailyQuota("203.0.113.7", NOW);

        String message = formatter.userRegistered(new UserRegisteredEvent(812L, "20231234", "홍길동", NOW));

        assertThat(message).isEqualTo(String.join("\n",
                "🟢 신규 회원 가입",
                "서비스: Duing",
                "이벤트: USER_REGISTERED",
                "이름: 홍길동",
                "학번: 20231234",
                "UserId: 812",
                "환경: production",
                "가입시간: 2026-08-22 23:41 KST",
                "Octomo 호출(자체 집계, 오늘): 2 / 1,000"));
        assertThat(message).doesNotContain("이메일", "email", "전화", "010-", "password", "token");
    }

    @Test
    @DisplayName("Octomo 자체 집계 줄은 천 단위 구분자로 표기한다")
    void octomoUsageUsesThousandsSeparator() {
        MoPollThrottle largeLimitThrottle = new MoPollThrottle(10_000);
        OpsSlackMessageFormatter largeLimitFormatter =
                new OpsSlackMessageFormatter("local", largeLimitThrottle, FIXED_CLOCK);

        String message = largeLimitFormatter.userRegistered(new UserRegisteredEvent(1L, "20230001", "김두잉", NOW));

        assertThat(message).contains("Octomo 호출(자체 집계, 오늘): 0 / 10,000").contains("환경: local");
    }

    @Test
    @DisplayName("관리자 조치 메시지는 조치 종류·대상 UserId·관리자 UserId 만 싣고 사유는 싣지 않는다")
    void adminUserActionMessage() {
        String message = formatter.adminUserAction(new AdminUserActionEvent(AdminUserAction.ACCOUNT_SUSPENDED, 812L, 3L));

        assertThat(message).isEqualTo(String.join("\n",
                "🛡️ 관리자 조치",
                "서비스: Duing",
                "이벤트: ADMIN_USER_ACTION",
                "조치: ACCOUNT_SUSPENDED",
                "대상 UserId: 812",
                "관리자 UserId: 3",
                "환경: production",
                "시간: 2026-08-22 23:41 KST"));
    }

    @Test
    @DisplayName("학생총회 인증 신청 메시지는 신청번호·대기 건수·처리 화면 주소만 싣는다")
    void assemblyVerificationRequestedMessage() {
        assertThat(formatter.assemblyVerificationRequested(new AssemblyVerificationRequestedEvent(12L, 3)))
                .isEqualTo(String.join("\n",
                        "🎓 학생총회 재학생 인증 신청", "서비스: Duing", "이벤트: ASSEMBLY_VERIFICATION_REQUESTED",
                        "신청번호: 12", "승인 대기: 3건",
                        "처리: https://duings.com/admin/assembly → 재학생 인증 탭",
                        "환경: production", "시간: 2026-08-22 23:41 KST"));
    }

    @Test
    @DisplayName("동아리 생성·상태 변경·폐쇄 메시지는 동아리명·ClubId·상태 전이·행위자 UserId 를 싣는다")
    void clubMessages() {
        assertThat(formatter.clubCreated(new ClubCreatedEvent(7L, "두잉개발회", 5L))).isEqualTo(String.join("\n",
                "🏛️ 동아리 생성", "서비스: Duing", "이벤트: CLUB_CREATED",
                "동아리: 두잉개발회", "ClubId: 7", "회장 UserId: 5",
                "환경: production", "시간: 2026-08-22 23:41 KST"));

        assertThat(formatter.clubStatusChanged(new ClubStatusChangedEvent(
                7L, "두잉개발회", ClubStatus.PENDING_APPROVAL, ClubStatus.ACTIVE, 3L)))
                .contains("🔄 동아리 상태 변경", "이벤트: CLUB_STATUS_CHANGED",
                        "상태: PENDING_APPROVAL → ACTIVE", "관리자 UserId: 3");

        assertThat(formatter.clubClosed(new ClubClosedEvent(7L, "두잉개발회", 3L)))
                .contains("⛔ 동아리 폐쇄", "이벤트: CLUB_CLOSED", "동아리: 두잉개발회", "ClubId: 7", "관리자 UserId: 3");
    }

    @Test
    @DisplayName("Slack 메시지에 넣는 사용자 입력 값의 & < > 는 이스케이프돼 <!channel> 같은 제어 문자열로 해석되지 않는다")
    void userInputFieldsAreEscapedForSlack() {
        String message = formatter.clubCreated(new ClubCreatedEvent(7L, "<!channel> R&D <b>", 5L));

        assertThat(message).contains("동아리: &lt;!channel&gt; R&amp;D &lt;b&gt;");
        assertThat(message).doesNotContain("<!channel>");
    }

    @Test
    @DisplayName("자동승인 초대 발급 메시지는 동아리·id·정원·KST 만료·발급자만 싣고 코드 값은 싣지 않는다")
    void clubInviteAutoApproveIssuedMessage() {
        String message = formatter.clubInviteAutoApproveIssued(new ClubInviteAutoApproveIssuedEvent(
                7L, "두잉개발회", 55L, 30, LocalDateTime.of(2026, 9, 11, 14, 0), 3L));

        assertThat(message).contains("⚠️ 자동승인 부원 초대 링크 발급", "이벤트: CLUB_INVITE_AUTO_APPROVE_ISSUED",
                "동아리: 두잉개발회", "ClubId: 7", "JoinCodeId: 55", "정원: 30",
                "만료: 2026-09-11 14:00 KST", "발급자 UserId: 3");
        // 이벤트 record 에 코드 값 필드가 없어 포매터가 실을 수 없다 — 실제 코드 미포함은 E2E(Step 5)가 발급된 코드로 검증한다.
    }

    @Test
    @DisplayName("회비 계좌 등록 메시지는 동아리명·은행 코드·id 만 싣고, 동아리명이 없으면 그 줄을 뺀다")
    void feeAccountCreatedMessage() {
        String message = formatter.feeAccountCreated(new FeeAccountCreatedEvent(7L, 21L, Bank.KB, 5L), "두잉개발회");
        assertThat(message).contains("🏦 회비 계좌 등록", "이벤트: FEE_ACCOUNT_CREATED", "동아리: 두잉개발회",
                "ClubId: 7", "계좌Id: 21", "은행: KB", "등록자 UserId: 5");

        String withoutName = formatter.feeAccountCreated(new FeeAccountCreatedEvent(7L, 21L, Bank.KB, 5L), null);
        assertThat(withoutName).contains("ClubId: 7").doesNotContain("동아리:");
    }

    @Test
    @DisplayName("모집 오픈 메시지는 동아리·모집 제목·마감일을 싣고, 마감일이 없으면 '상시' 로 표기한다")
    void recruitmentOpenedMessage() {
        assertThat(formatter.recruitmentOpened(new RecruitmentOpenedEvent(
                33L, 7L, "두잉개발회", "2학기 신입 모집", LocalDate.of(2026, 9, 10))))
                .contains("📣 모집 오픈", "이벤트: RECRUITMENT_OPENED", "동아리: 두잉개발회", "ClubId: 7",
                        "모집: 2학기 신입 모집", "RecruitmentId: 33", "마감: 2026-09-10");

        assertThat(formatter.recruitmentOpened(new RecruitmentOpenedEvent(34L, 7L, "두잉개발회", "상시 모집", null)))
                .contains("마감: 상시");
    }

    @Test
    @DisplayName("시설 예약 메시지는 동아리명·BookingId·ClubId 만 싣고 자유 텍스트(취소 사유·충돌 상세)는 절대 싣지 않는다")
    void facilityBookingMessagesExcludeFreeText() {
        assertThat(formatter.facilityBookingSubmitted(new FacilityBookingSubmittedEvent(90L, 7L), "두잉개발회"))
                .contains("🏟️ 시설 예약 신청", "이벤트: FACILITY_BOOKING_SUBMITTED", "동아리: 두잉개발회",
                        "BookingId: 90", "ClubId: 7");

        String rejected = formatter.facilityBookingRejected(
                new FacilityBookingRejectedEvent(90L, 7L, 399L, "신청자 홍길동 서류 미비"), "두잉개발회");
        assertThat(rejected).contains("🏟️ 시설 예약 거절", "이벤트: FACILITY_BOOKING_REJECTED", "동아리: 두잉개발회",
                        "BookingId: 90", "ClubId: 7")
                .doesNotContain("홍길동", "서류 미비");

        String cancelled = formatter.facilityBookingCancelled(
                new FacilityBookingCancelledEvent(90L, 7L, 400L, "학생 홍길동 010-1234-5678 요청"), "두잉개발회");
        assertThat(cancelled).contains("🏟️ 시설 예약 취소(관리자)", "이벤트: FACILITY_BOOKING_CANCELLED",
                        "동아리: 두잉개발회", "BookingId: 90")
                .doesNotContain("홍길동", "010-1234-5678");

        String conflict = formatter.facilityBookingConflict(
                new FacilityBookingConflictEvent(90L, 7L, 401L, "타 동아리 김철수 중복"), "두잉개발회");
        assertThat(conflict).contains("⚠️ 시설 예약 충돌", "이벤트: FACILITY_BOOKING_CONFLICT",
                        "동아리: 두잉개발회", "BookingId: 90")
                .doesNotContain("김철수");
    }

    @Test
    @DisplayName("프론트 재생성 연속 실패 메시지는 경로·연속 실패 횟수·마지막 사유와 런북 위치만 싣는다")
    void frontendRevalidationFailingMessage() {
        assertThat(formatter.frontendRevalidationFailing("/clubs", 3, "warm-up HTTP_500")).isEqualTo(String.join("\n",
                "⚠️ 프론트 재생성 트리거 연속 실패",
                "서비스: Duing",
                "이벤트: FRONTEND_REVALIDATION_FAILING",
                "경로: /clubs",
                "연속 실패: 3회",
                "마지막 사유: warm-up HTTP_500",
                "환경: production",
                "시간: 2026-08-22 23:41 KST",
                "런북: deploy/MONITORING.md"));
    }

    @Test
    @DisplayName("프론트 재생성 복구 메시지는 경로와 복구 전까지의 연속 실패 횟수를 싣는다")
    void frontendRevalidationRecoveredMessage() {
        assertThat(formatter.frontendRevalidationRecovered("/clubs", 4)).isEqualTo(String.join("\n",
                "✅ 프론트 재생성 트리거 복구",
                "서비스: Duing",
                "이벤트: FRONTEND_REVALIDATION_RECOVERED",
                "경로: /clubs",
                "연속 실패: 4회 뒤 성공",
                "환경: production",
                "시간: 2026-08-22 23:41 KST"));
    }

    @Test
    @DisplayName("시간은 주입된 시계(Asia/Seoul) 기준으로 KST 로 표기한다 — UTC 시계를 넣어도 변환되지 않는 raw now 가 아니다")
    void timeUsesInjectedClock() {
        Clock utcMidnight = Clock.fixed(LocalDateTime.of(2026, 8, 22, 15, 0).toInstant(ZoneOffset.UTC), SEOUL);
        OpsSlackMessageFormatter seoulFormatter = new OpsSlackMessageFormatter("production", moPollThrottle, utcMidnight);

        assertThat(seoulFormatter.clubClosed(new ClubClosedEvent(1L, "x", 1L))).contains("시간: 2026-08-23 00:00 KST");
    }

    @Test
    @DisplayName("트래픽 이상 감지 메시지는 이상 구간 최대치·기준·판정·확인 안내·런북 줄만 싣는다")
    void trafficSurgeDetectedMessageCarriesAggregatesOnly() {
        String message = formatter.trafficSurgeDetected(10_000, 12, 2, 3_000, 300);

        assertThat(message).isEqualTo(String.join("\n",
                "🚨 api 트래픽 이상 — 비상 모드 검토",
                "서비스: Duing",
                "이벤트: TRAFFIC_SURGE_DETECTED",
                "최대 분당 요청: 10,000 (기준 3,000)",
                "최대 분당 429: 12 (기준 300)",
                "판정: 집계 2회 연속 기준 이상",
                "환경: production",
                "시간: 2026-08-22 23:41 KST",
                "정상 사용자가 몰린 것(가두모집 등)일 수 있다 — 서버 부하·오류부터 확인",
                "런북: deploy/MONITORING.md (공격이면 deploy/EDGE-EMERGENCY.md)"));
    }

    @Test
    @DisplayName("트래픽 정상화 메시지는 이상 구간 최대치와 판정 줄(연속 미만 횟수)을 싣는다")
    void trafficSurgeRecoveredMessageCarriesPeaks() {
        String message = formatter.trafficSurgeRecovered(12_345, 678, 5);

        assertThat(message).isEqualTo(String.join("\n",
                "✅ api 트래픽 정상화",
                "서비스: Duing",
                "이벤트: TRAFFIC_SURGE_RECOVERED",
                "이상 구간 최대 분당 요청: 12,345",
                "이상 구간 최대 분당 429: 678",
                "판정: 집계 5회 연속 기준 미만",
                "환경: production",
                "시간: 2026-08-22 23:41 KST"));
    }

    @Test
    @DisplayName("트래픽 일간 요약은 기간·총 요청(429)·최대 분당 요청과 시각·최대 분당 429·한 IP 분당 최대 조회(한도와 함께)·감지 횟수·기준과 자동 작업 개수·마지막 백업 성공을 싣는다")
    void trafficDailySummaryMessageCarriesAggregates() {
        assertThat(formatter.trafficDailySummary(dailySummary(ALL_OK, RECENT_BACKUP))).isEqualTo(String.join("\n",
                "📊 api 트래픽 일간 요약",
                "서비스: Duing",
                "이벤트: TRAFFIC_DAILY_SUMMARY",
                TRAFFIC_LINES,
                "자동 작업: 정상 6",
                "마지막 백업 성공: 2026-08-22 10:17 KST",
                "환경: production",
                "시간: 2026-08-22 23:41 KST"));
    }

    @Test
    @DisplayName("재기동 뒤부터 센 기간은 표시하고, 요청이 없으면 최대 분당 요청의 시각 괄호를 빼며, 조회 요청 제한이 꺼져 있으면 최대 조회 줄에 비활성을 적는다")
    void trafficDailySummaryMarksRestartAndOmitsMissingPeakTime() {
        TrafficDailySummary summary = new TrafficDailySummary(
                LocalDateTime.of(2026, 10, 7, 8, 57), LocalDateTime.of(2026, 10, 7, 9, 0), true,
                0, 0, 0, null, 0, 0, 3_000, 300, 0, 0, ALL_OK, RECENT_BACKUP);

        assertThat(formatter.trafficDailySummary(summary)).isEqualTo(String.join("\n",
                "📊 api 트래픽 일간 요약",
                "서비스: Duing",
                "이벤트: TRAFFIC_DAILY_SUMMARY",
                "기간: 2026-10-07 08:57 ~ 2026-10-07 09:00 KST (재기동 뒤부터)",
                "총 요청: 0 (429 0)",
                "최대 분당 요청: 0",
                "최대 분당 429: 0",
                "한 IP 분당 최대 조회: 제한 비활성",
                "이상 감지: 0회",
                "기준: 분당 요청 3,000 · 분당 429 300",
                "자동 작업: 정상 6",
                "마지막 백업 성공: 2026-08-22 10:17 KST",
                "환경: production",
                "시간: 2026-08-22 23:41 KST"));
    }

    @Test
    @DisplayName("한 IP 가 한도를 넘긴 기간은 일간 요약의 최대 조회 줄을 건수 대신 '한도 초과'로 적는다")
    void trafficDailySummaryMarksReadLimitExceeded() {
        TrafficDailySummary summary = new TrafficDailySummary(
                LocalDateTime.of(2026, 10, 6, 9, 0), LocalDateTime.of(2026, 10, 7, 9, 0), false,
                12_345, 1_234, 2_345, LocalDateTime.of(2026, 10, 6, 21, 14), 1_010, 2, 3_000, 300, 1_001, 1_000,
                ALL_OK, RECENT_BACKUP);

        assertThat(formatter.trafficDailySummary(summary))
                .contains("최대 분당 429: 1,010\n한 IP 분당 최대 조회: 한도 초과(1,000건 넘음)\n이상 감지: 2회");
    }

    @Test
    @DisplayName("한 IP 분당 최대 조회 문구 — 한도와 같은 건수는 초과가 아니고 한도 + 1 부터 '한도 초과'이며, 한도 0 이하는 비활성이다")
    void peakPerIpReadsLabelTreatsLimitItselfAsWithinLimit() {
        assertThat(OpsSlackMessageFormatter.peakPerIpReadsLabel(1_000, 1_000)).isEqualTo("1,000건(한도 1,000건)");
        assertThat(OpsSlackMessageFormatter.peakPerIpReadsLabel(1_001, 1_000)).isEqualTo("한도 초과(1,000건 넘음)");
        assertThat(OpsSlackMessageFormatter.peakPerIpReadsLabel(0, -5)).isEqualTo("제한 비활성");
    }

    @Test
    @DisplayName("늦음·실패·일부 실패인 작업은 선언 순서대로 키와 마지막 종료(기록이 없으면 '기록 없음')를 한 줄씩 적고, 머리말을 경고로 바꾸고 런북 줄을 단다 — 꺼짐은 개수에만 든다")
    void trafficDailySummaryHighlightsUnhealthyJobs() {
        List<JobStatusQuery> statuses = List.of(
                new JobStatusQuery(MonitoredJob.RECRUITMENT_AUTO_CLOSE, JobHealth.OVERDUE, kst(2026, 8, 21, 0, 40),
                        kst(2026, 8, 21, 0, 40), JobRunOutcome.SUCCESS, 0, 0),
                JobStatusQuery.withoutRun(MonitoredJob.APPLICATION_PENDING_REMINDER, JobHealth.OVERDUE),
                new JobStatusQuery(MonitoredJob.FACILITY_RESERVATION_CRAWL, JobHealth.FAILED, kst(2026, 8, 22, 23, 30),
                        kst(2026, 8, 22, 22, 50), JobRunOutcome.FAILED, 0, 0),
                new JobStatusQuery(MonitoredJob.FACILITY_BOOKING_MATCHING, JobHealth.PARTIAL, kst(2026, 8, 22, 23, 33),
                        kst(2026, 8, 22, 23, 33), JobRunOutcome.PARTIAL, 4, 2),
                JobStatusQuery.withoutRun(MonitoredJob.FEDERATION_INQUIRY_PURGE, JobHealth.DISABLED));

        assertThat(formatter.trafficDailySummary(dailySummary(statuses, RECENT_BACKUP))).isEqualTo(String.join("\n",
                WARNING_HEADER,
                "서비스: Duing",
                "이벤트: TRAFFIC_DAILY_SUMMARY",
                TRAFFIC_LINES,
                "자동 작업: 정상 0 · 꺼짐 1 · 경고 4",
                "⚠️ RECRUITMENT_AUTO_CLOSE 늦음 — 마지막 종료 2026-08-21 00:40 KST",
                "⚠️ APPLICATION_PENDING_REMINDER 늦음 — 기록 없음",
                "⚠️ FACILITY_RESERVATION_CRAWL 실패 — 마지막 종료 2026-08-22 23:30 KST",
                "⚠️ FACILITY_BOOKING_MATCHING 일부 실패 — 마지막 종료 2026-08-22 23:33 KST",
                "마지막 백업 성공: 2026-08-22 10:17 KST",
                "환경: production",
                "시간: 2026-08-22 23:41 KST",
                RUNBOOK_LINE));
    }

    @Test
    @DisplayName("첫 실행 전·꺼짐은 경고가 아니다 — 개수 줄에만 들고 머리말·런북 줄은 그대로다")
    void notYetAndDisabledJobsAreNotWarnings() {
        List<JobStatusQuery> statuses = List.of(ALL_OK.get(0), ALL_OK.get(1), ALL_OK.get(2),
                JobStatusQuery.withoutRun(MonitoredJob.FACILITY_BOOKING_MATCHING, JobHealth.NOT_YET),
                JobStatusQuery.withoutRun(MonitoredJob.FEDERATION_INQUIRY_PURGE, JobHealth.DISABLED));

        assertThat(formatter.trafficDailySummary(dailySummary(statuses, RECENT_BACKUP)))
                .startsWith("📊 api 트래픽 일간 요약\n")
                .contains("\n기준: 분당 요청 3,000 · 분당 429 300\n자동 작업: 정상 3 · 첫 실행 전 1 · 꺼짐 1\n"
                        + "마지막 백업 성공: 2026-08-22 10:17 KST\n환경: production\n")
                .doesNotContain("⚠️")
                .doesNotContain("런북:");
    }

    @Test
    @DisplayName("마지막 백업 성공이 요약 시각보다 정확히 30시간 전이면 정상, 1분이라도 넘거나 기록이 없으면 경고다 — 기준은 기간 끝이 아니라 요약을 만드는 순간이다")
    void backupLineWarnsOnlyPastThirtyHoursOrWithoutRecord() {
        Instant exactlyThirtyHoursAgo = kst(2026, 8, 21, 17, 41);

        assertThat(formatter.trafficDailySummary(dailySummary(ALL_OK, exactlyThirtyHoursAgo)))
                .startsWith("📊 api 트래픽 일간 요약\n")
                .contains("\n마지막 백업 성공: 2026-08-21 17:41 KST\n");
        assertThat(formatter.trafficDailySummary(
                dailySummary(ALL_OK, exactlyThirtyHoursAgo.minus(Duration.ofMinutes(1)))))
                .startsWith(WARNING_HEADER + "\n")
                .contains("\n⚠️ 마지막 백업 성공: 2026-08-21 17:40 KST (30시간 넘음)\n")
                .endsWith("\n" + RUNBOOK_LINE);
        assertThat(formatter.trafficDailySummary(dailySummary(ALL_OK, null)))
                .startsWith(WARNING_HEADER + "\n")
                .contains("\n자동 작업: 정상 6\n⚠️ 마지막 백업 성공: 기록 없음\n환경: production\n");
    }

    @Test
    @DisplayName("상태 조회가 실패했으면(작업 목록 null) 작업·백업 줄 대신 조회 실패 한 줄을 적고 머리말을 경고로 바꾼다")
    void opsStatusLookupFailureBecomesSingleWarningLine() {
        assertThat(formatter.trafficDailySummary(dailySummary(null, null))).isEqualTo(String.join("\n",
                WARNING_HEADER,
                "서비스: Duing",
                "이벤트: TRAFFIC_DAILY_SUMMARY",
                TRAFFIC_LINES,
                "⚠️ 자동 작업·백업 상태: 조회 실패 — 백엔드 로그 확인",
                "환경: production",
                "시간: 2026-08-22 23:41 KST",
                RUNBOOK_LINE));
    }

    private static final Instant RECENT_BACKUP = kst(2026, 8, 22, 10, 17);
    private static final List<JobStatusQuery> ALL_OK = Arrays.stream(MonitoredJob.values())
            .map(job -> new JobStatusQuery(job, JobHealth.OK, kst(2026, 8, 22, 23, 30), kst(2026, 8, 22, 23, 30),
                    JobRunOutcome.SUCCESS, 1, 0))
            .toList();
    // 기간 끝(2026-10-07 09:00)은 시계(2026-08-22 23:41)와 다르다 — 백업 경과를 기간 끝으로 재는 구현을 걸러 낸다.
    private static final String TRAFFIC_LINES = String.join("\n",
            "기간: 2026-10-06 09:00 ~ 2026-10-07 09:00 KST",
            "총 요청: 12,345 (429 1,234)",
            "최대 분당 요청: 2,345 (2026-10-06 21:14)",
            "최대 분당 429: 1,010",
            "한 IP 분당 최대 조회: 612건(한도 1,000건)",
            "이상 감지: 2회",
            "기준: 분당 요청 3,000 · 분당 429 300");
    private static final String WARNING_HEADER = "⚠️ api 트래픽 일간 요약 — 자동 작업·백업 확인 필요";
    private static final String RUNBOOK_LINE = "런북: deploy/MONITORING.md (일간 요약의 자동 작업·백업 경고)";

    private static TrafficDailySummary dailySummary(List<JobStatusQuery> jobStatuses, Instant lastBackupSucceededAt) {
        return new TrafficDailySummary(
                LocalDateTime.of(2026, 10, 6, 9, 0), LocalDateTime.of(2026, 10, 7, 9, 0), false,
                12_345, 1_234, 2_345, LocalDateTime.of(2026, 10, 6, 21, 14), 1_010, 2, 3_000, 300, 612, 1_000,
                jobStatuses, lastBackupSucceededAt);
    }

    private static Instant kst(int year, int month, int day, int hour, int minute) {
        return LocalDateTime.of(year, month, day, hour, minute).atZone(SEOUL).toInstant();
    }
}
