package com.duing.domain.facility.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.duing.domain.facility.config.FacilityCrawlerProperties;
import com.duing.domain.facility.crawler.SchoolFacilityClient;
import com.duing.domain.facility.crawler.exception.FacilityClientException.FacilityFetchException;
import com.duing.domain.facility.entity.CrawlSource;
import com.duing.domain.facility.entity.DataSource;
import com.duing.domain.facility.entity.Facility;
import com.duing.domain.facility.entity.FacilityMonthSnapshot;
import com.duing.domain.facility.entity.FetchStatus;
import com.duing.domain.facility.parser.ParsedReservation;
import com.duing.domain.facility.parser.ReservationParseResult;
import com.duing.domain.facility.parser.ReservationParser;
import com.duing.domain.facility.repository.FacilityMonthSnapshotRepository;
import com.duing.domain.facility.repository.FacilityRepository;
import com.duing.domain.facility.service.dto.query.CrawlSummary;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class FacilityCrawlServiceTest {

    @Mock FacilityRepository facilityRepository;
    @Mock FacilityMonthSnapshotRepository snapshotRepository;
    @Mock SchoolFacilityClient client;
    @Mock ReservationParser reservationParser;
    @Mock FacilitySnapshotWriter snapshotWriter;

    FacilityCrawlService service;
    final Clock clock = Clock.fixed(Instant.parse("2026-07-01T00:00:00Z"), ZoneId.of("Asia/Seoul"));
    /** 맡겨진 뒤 갱신 — 기본은 바로 돌려 "학교가 제때 답한 때"가 되고, 테스트가 실행기를 바꿔 늦은 학교·거절을 만든다. */
    final List<Runnable> backgroundRefreshes = new ArrayList<>();
    Executor refreshExecutor = Runnable::run;
    final ObjectMapper objectMapper = new ObjectMapper();
    final YearMonth july = YearMonth.of(2026, 7);
    final YearMonth august = YearMonth.of(2026, 8);
    /** 200 + [] — 원소 0건이라 부분 실패도 전부 실패도 아닌 정상 결과. */
    static final ReservationParseResult EMPTY_PARSE = new ReservationParseResult(List.of(), 0, 0);

    private FacilityCrawlerProperties props() {
        return propsWithOnDemandDeadline(10);
    }

    private FacilityCrawlerProperties propsWithOnDemandDeadline(int onDemandDeadlineSeconds) {
        return new FacilityCrawlerProperties("http://x", "/room/detail", "/room/data/list",
                "UA", 500, 500, 4, 1, 2, onDemandDeadlineSeconds, 1, false);
    }

    @BeforeEach
    void setUp() {
        service = new FacilityCrawlService(facilityRepository, snapshotRepository, client,
                reservationParser, snapshotWriter, props(), clock, this::submitRefresh);
    }

    private void submitRefresh(Runnable refresh) {
        backgroundRefreshes.add(refresh);
        refreshExecutor.execute(refresh);
    }

    @Test
    @DisplayName("HTTP 200 빈 배열은 빈 스냅샷으로 교체하고 월 메타를 SUCCESS 로 기록한다")
    void emptyArrayReplacesWithEmpty() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservations(anyInt(), eq(july))).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);

        CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        verify(snapshotWriter, times(1)).reconcileReservations(any(), any(), any(), any(), any());
        verify(snapshotWriter, times(1)).recordSuccessfulMeta(eq(july), eq(FetchStatus.SUCCESS), any(), any(), any(), any());
        assertThat(summary.failedRooms()).isEmpty();
    }

    @Test
    @DisplayName("200 에 비어있지 않은 배열이 왔지만 전 원소가 파싱 불가면(스키마 드리프트) 빈 스냅샷으로 교체하지 않고 룸 실패로 처리한다")
    void schemaDriftDoesNotReplaceWithEmptySnapshot() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        // 학교가 필드명을 바꾼 상황: 원소는 2건 있지만 기존 파서 기준으로는 전부 파싱 불가.
        ArrayNode driftedBody = objectMapper.createArrayNode();
        driftedBody.add(objectMapper.createObjectNode().put("renamed_seq", "18134").put("renamed_time", "19:00~20:00"));
        driftedBody.add(objectMapper.createObjectNode().put("renamed_seq", "18135").put("renamed_time", "20:00~21:00"));
        when(client.fetchReservations(anyInt(), eq(july))).thenReturn(driftedBody);
        when(reservationParser.parse(any(), eq(july))).thenReturn(new ReservationParseResult(List.of(), 2, 2));

        CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        // 기존 스냅샷을 빈 데이터로 덮어쓰지 않고(§1 fail-safe) 실패 메타만 남긴다.
        verify(snapshotWriter, never()).reconcileReservations(any(), any(), any(), any(), any());
        verify(snapshotWriter, never()).recordSuccessfulMeta(any(), any(), any(), any(), any(), any());
        verify(snapshotWriter, times(1)).recordFailureMeta(eq(july), any(), any());
        assertThat(summary.failedRooms()).containsExactly(4);
        assertThat(summary.status()).isEqualTo(FetchStatus.FAILED);
    }

    @Test
    @DisplayName("전 원소 파싱에 성공한 월은 모두 삭제 허용 월로 반영돼 학교에서 사라진 예약이 기존처럼 삭제되고, 시설은 두 달 모두 세대 성공 집합에 든다")
    void fullyParsedMonthsAllowDeletion() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservations(anyInt(), any())).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july)))
                .thenReturn(new ReservationParseResult(List.of(reservation(18134L)), 0, 1));
        when(reservationParser.parse(any(), eq(august))).thenReturn(EMPTY_PARSE);

        CrawlSummary summary = service.crawlAndReplace(List.of(july, august), CrawlSource.SCHEDULER);

        ArgumentCaptor<Set<YearMonth>> deletableMonthsCaptor = ArgumentCaptor.captor();
        verify(snapshotWriter, times(1)).reconcileReservations(any(), any(), any(), deletableMonthsCaptor.capture(), any());
        assertThat(deletableMonthsCaptor.getValue()).containsExactlyInAnyOrder(july, august);
        ArgumentCaptor<List<Long>> syncedFacilityIdsCaptor = ArgumentCaptor.captor();
        verify(snapshotWriter, times(2)).recordSuccessfulMeta(
                any(), eq(FetchStatus.SUCCESS), any(), any(), any(), syncedFacilityIdsCaptor.capture());
        assertThat(syncedFacilityIdsCaptor.getAllValues()).allSatisfy(synced -> assertThat(synced).hasSize(1));
        assertThat(summary.status()).isEqualTo(FetchStatus.SUCCESS);
    }

    @Test
    @DisplayName("일부 원소만 파싱 실패한 월은 성공 행을 반영하되 삭제 허용 월에서 빠지고, PARTIAL·부분 파싱 실패 사유·세대 성공 집합 미포함으로 남아 다음 주기에 재시도된다")
    void partiallyParsedMonthKeepsStoredRowsAndStaysPartial() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservations(anyInt(), any())).thenReturn(objectMapper.createArrayNode());
        // 7월: 원소 2건 중 1건만 파싱 성공(부분 실패) / 8월: 정상.
        when(reservationParser.parse(any(), eq(july)))
                .thenReturn(new ReservationParseResult(List.of(reservation(18134L)), 1, 2));
        when(reservationParser.parse(any(), eq(august))).thenReturn(EMPTY_PARSE);

        CrawlSummary summary = service.crawlAndReplace(List.of(july, august), CrawlSource.SCHEDULER);

        // 성공 행은 그대로 반영(upsert)하되 7월은 삭제 허용 월에서 제외 — 실패 원소가 기존 예약일 수 있어 지우면 슬롯이 열린다.
        ArgumentCaptor<Map<YearMonth, List<ParsedReservation>>> fetchedByMonthCaptor = ArgumentCaptor.captor();
        ArgumentCaptor<Set<YearMonth>> deletableMonthsCaptor = ArgumentCaptor.captor();
        verify(snapshotWriter, times(1)).reconcileReservations(
                any(), eq(List.of(july, august)), fetchedByMonthCaptor.capture(), deletableMonthsCaptor.capture(), any());
        assertThat(fetchedByMonthCaptor.getValue().get(july)).extracting(ParsedReservation::scheduleSeq).containsExactly(18134L);
        assertThat(deletableMonthsCaptor.getValue()).containsExactly(august);

        // 7월 메타: PARTIAL + 부분 파싱 실패 사유, 세대 성공 집합에는 이 시설이 없다(자동 확정 fail-closed).
        ArgumentCaptor<String> lastErrorCaptor = ArgumentCaptor.captor();
        ArgumentCaptor<List<Long>> julySyncedCaptor = ArgumentCaptor.captor();
        verify(snapshotWriter, times(1)).recordSuccessfulMeta(
                eq(july), eq(FetchStatus.PARTIAL), any(), any(), lastErrorCaptor.capture(), julySyncedCaptor.capture());
        assertThat(lastErrorCaptor.getValue()).contains("부분 파싱 실패").contains("skipped=1");
        assertThat(julySyncedCaptor.getValue()).isEmpty();
        // 8월 메타: 정상 — SUCCESS 이고 시설이 세대 성공 집합에 든다.
        ArgumentCaptor<List<Long>> augustSyncedCaptor = ArgumentCaptor.captor();
        verify(snapshotWriter, times(1)).recordSuccessfulMeta(
                eq(august), eq(FetchStatus.SUCCESS), any(), any(), isNull(), augustSyncedCaptor.capture());
        assertThat(augustSyncedCaptor.getValue()).hasSize(1);
        // 부분 파싱은 룸 실패가 아니다 — 성공 행은 영속됐고 룸 격리 재시도 대상도 아니다.
        assertThat(summary.failedRooms()).isEmpty();
        assertThat(summary.succeededRooms()).isEqualTo(1);
        // 월 메타는 PARTIAL 인데 요약이 SUCCESS 면 로그·운영 판독이 어긋난다 — 요약도 PARTIAL(#1069 이연 정합).
        assertThat(summary.status()).isEqualTo(FetchStatus.PARTIAL);
    }

    private ParsedReservation reservation(long scheduleSeq) {
        return new ParsedReservation(scheduleSeq, LocalDate.of(2026, 7, 1), LocalTime.of(19, 0), LocalTime.of(20, 0),
                "고정관념", false);
    }

    @Test
    @DisplayName("fetch 실패(5xx 소진)는 스냅샷을 교체하지 않고 월 메타를 실패로 기록한다(기존 유지)")
    void fetchFailurePreservesSnapshot() {
        Facility facility = Facility.create(6, "공동연습실(2)", "2106", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservations(anyInt(), eq(july))).thenThrow(new FacilityFetchException("5xx"));

        CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        verify(snapshotWriter, never()).reconcileReservations(any(), any(), any(), any(), any());
        verify(snapshotWriter, times(1)).recordFailureMeta(eq(july), any(), any());
        assertThat(summary.failedRooms()).containsExactly(6);
        assertThat(summary.status()).isEqualTo(FetchStatus.FAILED);
    }

    @Test
    @DisplayName("일부 룸만 실패하면 성공 룸은 교체되고 월 메타는 PARTIAL 로 기록된다(룸 격리)")
    void partialFailureIsolatesRooms() {
        Facility ok = Facility.create(4, "공동연습실(1)", "2105", 0);
        Facility bad = Facility.create(6, "공동연습실(2)", "2106", 1);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(ok, bad));
        when(client.fetchReservations(eq(4), eq(july))).thenReturn(objectMapper.createArrayNode());
        when(client.fetchReservations(eq(6), eq(july))).thenThrow(new FacilityFetchException("timeout"));
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);

        CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        verify(snapshotWriter, times(1)).reconcileReservations(any(), any(), any(), any(), any()); // ok 만
        verify(snapshotWriter, times(1)).recordSuccessfulMeta(eq(july), eq(FetchStatus.PARTIAL), any(), any(), any(), any());
        assertThat(summary.failedRooms()).containsExactly(6);
        assertThat(summary.succeededRooms()).isEqualTo(1);
        assertThat(summary.status()).isEqualTo(FetchStatus.PARTIAL);
    }

    @Test
    @DisplayName("fetch 는 성공했지만 스냅샷 쓰기가 실패하면 그 달을 성공으로 집계하지 않고 실패 메타로 기록한다(C1)")
    void writeFailureIsNotCountedAsSuccess() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservations(anyInt(), eq(july))).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);
        doThrow(new org.springframework.dao.DataIntegrityViolationException("schedule_seq 충돌"))
                .when(snapshotWriter).reconcileReservations(any(), any(), any(), any(), any());

        CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        // 쓰기 실패 → 성공 메타 기록 금지, 실패 메타로 crawled_at 보존
        verify(snapshotWriter, never()).recordSuccessfulMeta(any(), any(), any(), any(), any(), any());
        verify(snapshotWriter, times(1)).recordFailureMeta(eq(july), any(), any());
        assertThat(summary.failedRooms()).containsExactly(4);
        assertThat(summary.status()).isEqualTo(FetchStatus.FAILED);
    }

    @Test
    @DisplayName("활성 시설이 하나도 없으면 크롤 결과는 FAILED 다(C2)")
    void emptyFacilitiesIsFailed() {
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of());

        CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        assertThat(summary.status()).isEqualTo(FetchStatus.FAILED);
        assertThat(summary.totalRooms()).isZero();
    }

    @Test
    @DisplayName("신선한 스냅샷(현재월·10분 TTL 이내)이 있으면 fetch 없이 CACHE 를 반환한다")
    void freshSnapshotServesCache() {
        YearMonth current = YearMonth.now(clock);
        FacilityMonthSnapshot fresh = FacilityMonthSnapshot.create(
                current, LocalDateTime.now(clock), CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null);
        when(snapshotRepository.findByYearMonth(current)).thenReturn(Optional.of(fresh));

        assertThat(service.ensureFresh(current)).isEqualTo(DataSource.CACHE);
        verify(facilityRepository, never()).findByArchivedAtIsNullOrderBySortOrderAsc();
    }

    @Test
    @DisplayName("같은 월을 갱신 중인 요청이 있으면 두 번째 요청은 비블로킹(tryLock)이라 첫 크롤 완료를 기다리지 않고 STALE_CACHE 를 즉시 반환하고, 학교 fetch 는 1회로 수렴한다")
    void concurrentMissesCollapseToSingleFetch() throws Exception {
        // 타이밍(sleep)에 의존하지 않도록 래치로 순서를 결정론적으로 강제한다:
        // 첫 스레드가 월별 락을 쥔 채 크롤에 진입한 뒤에야 둘째 스레드를 실행해 tryLock 실패를 확정한다.
        YearMonth current = YearMonth.now(clock);
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(snapshotRepository.findByYearMonth(current)).thenReturn(Optional.empty());

        AtomicInteger fetchCount = new AtomicInteger();
        AtomicBoolean firstCrawlFinished = new AtomicBoolean(false);
        AtomicReference<Boolean> firstDoneWhenSecondReturned = new AtomicReference<>();
        CountDownLatch firstHoldsLock = new CountDownLatch(1);
        CountDownLatch secondReturned = new CountDownLatch(1);
        when(client.fetchReservationsOnDemand(anyInt(), eq(current))).thenAnswer(invocation -> {
            fetchCount.incrementAndGet();
            firstHoldsLock.countDown();                  // 첫 스레드가 월별 락을 쥔 채 크롤 진입을 알림
            secondReturned.await(3, TimeUnit.SECONDS);   // 둘째가 결과를 확정할 때까지 락을 계속 보유
            return objectMapper.createArrayNode();
        });
        when(reservationParser.parse(any(), eq(current))).thenReturn(EMPTY_PARSE);
        doAnswer(invocation -> {
            firstCrawlFinished.set(true); // 크롤 종료(락 해제 직전) 표식 — 둘째가 이 시점 이후에 반환하면 블로킹 회귀다
            return null;
        }).when(snapshotWriter).recordSuccessfulMeta(eq(current), any(), any(), any(), any(), any());

        ExecutorService pool = Executors.newFixedThreadPool(2);
        Future<DataSource> first = pool.submit(() -> service.ensureFresh(current));
        assertThat(firstHoldsLock.await(3, TimeUnit.SECONDS)).isTrue(); // 첫 스레드가 락 획득+크롤 진입할 때까지 대기
        Future<DataSource> second = pool.submit(() -> {
            DataSource result = service.ensureFresh(current); // 첫 스레드가 락 보유 중 → tryLock 실패
            firstDoneWhenSecondReturned.set(firstCrawlFinished.get()); // 반환 시점에 첫 크롤이 아직 안 끝났음
            secondReturned.countDown();                       // 이제 첫 스레드가 크롤을 마치도록 해제
            return result;
        });

        DataSource secondResult = second.get(3, TimeUnit.SECONDS);
        DataSource firstResult = first.get(3, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(pool.awaitTermination(5, TimeUnit.SECONDS)).isTrue();

        assertThat(fetchCount.get()).isEqualTo(1); // 동시 미스가 fetch 1회로 수렴(둘째는 재크롤하지 않음)
        assertThat(firstResult).isEqualTo(DataSource.LIVE_FETCH); // 락을 얻은 쪽은 실제 수집 성공
        assertThat(secondResult).isEqualTo(DataSource.STALE_CACHE); // tryLock 실패 → 대기 없이 스테일
        // 둘째가 첫 크롤 완료 전에 반환했음을 증명(블로킹 lock() 이면 완료 후에야 반환했을 것).
        assertThat(firstDoneWhenSecondReturned.get()).isFalse();
    }

    @Test
    @DisplayName("PARTIAL 스냅샷은 crawled_at 이 최근이어도 신선 취급하지 않고(isFresh=false) 재수집을 시도한다")
    void partialSnapshotIsNotTreatedAsFresh() {
        YearMonth current = YearMonth.now(clock);
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        FacilityMonthSnapshot partial = FacilityMonthSnapshot.create(
                current, LocalDateTime.now(clock), CrawlSource.SCHEDULER, FetchStatus.PARTIAL, "일부 룸 실패");
        when(snapshotRepository.findByYearMonth(current)).thenReturn(Optional.of(partial));
        when(client.fetchReservationsOnDemand(anyInt(), eq(current))).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(current))).thenReturn(EMPTY_PARSE);

        DataSource result = service.ensureFresh(current);

        // CACHE 로 단락되지 않고 실제 재수집을 시도했음을 fetch 호출로 증명한다.
        verify(client, times(1)).fetchReservationsOnDemand(anyInt(), eq(current));
        // 단일 스레드·전 룸 성공 스텁이라 재수집은 결정적으로 성공(succeededRooms==1) → LIVE_FETCH.
        // STALE_CACHE 를 허용하면 재수집 회귀(CACHE 단락 등)를 놓칠 수 있어 정확히 단언한다.
        assertThat(result).isEqualTo(DataSource.LIVE_FETCH);
    }

    @Test
    @DisplayName("실패한 온디맨드 수집 직후 재요청은 쿨다운 내라 재수집 없이 STALE_CACHE 를 반환한다")
    void failedAttemptIsCooledDownBeforeRetry() {
        YearMonth current = YearMonth.now(clock);
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(snapshotRepository.findByYearMonth(current)).thenReturn(Optional.empty());
        when(client.fetchReservationsOnDemand(anyInt(), eq(current))).thenThrow(new FacilityFetchException("5xx"));

        assertThat(service.ensureFresh(current)).isEqualTo(DataSource.STALE_CACHE);
        verify(client, times(1)).fetchReservationsOnDemand(anyInt(), eq(current));

        assertThat(service.ensureFresh(current)).isEqualTo(DataSource.STALE_CACHE);
        verify(client, times(1)).fetchReservationsOnDemand(anyInt(), eq(current)); // 쿨다운 내 재요청 — 추가 fetch 없음
    }

    private void givenStoredSnapshot(FetchStatus fetchStatus, LocalDateTime crawledAt) {
        when(snapshotRepository.findByYearMonth(july)).thenReturn(Optional.of(
                FacilityMonthSnapshot.create(july, crawledAt, CrawlSource.SCHEDULER, fetchStatus, null)));
    }

    private void givenOneRoomAnswersEmptyArray() {
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc())
                .thenReturn(List.of(Facility.create(4, "공동연습실(1)", "2105", 0)));
        when(client.fetchReservationsOnDemand(anyInt(), eq(july))).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);
    }

    @ParameterizedTest
    @CsvSource({"SUCCESS, 11", "FAILED, 20", "PARTIAL, 20"})
    @DisplayName("학교가 제때 답하면 공개 조회는 저장본이 낡았거나 지난 수집이 실패·부분 실패였어도 최신(LIVE_FETCH)을 준다")
    void publicReadGetsLatestWhenSchoolAnswersInTime(FetchStatus fetchStatus, int minutesSinceCrawl) {
        givenStoredSnapshot(fetchStatus, LocalDateTime.now(clock).minusMinutes(minutesSinceCrawl));
        givenOneRoomAnswersEmptyArray();

        assertThat(service.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.LIVE_FETCH);

        verify(client, times(1)).fetchReservationsOnDemand(anyInt(), eq(july));
    }

    @Test
    @DisplayName("학교가 제때 답하지 않으면 공개 조회는 잠깐만 기다린 뒤 저장본(STALE_CACHE)을 주고, 수집은 뒤에서 끝까지 돈다")
    void publicReadStopsWaitingForSlowSchool() {
        givenStoredSnapshot(FetchStatus.SUCCESS, LocalDateTime.now(clock).minusDays(3));
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc())
                .thenReturn(List.of(Facility.create(4, "공동연습실(1)", "2105", 0)));
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);
        CountDownLatch schoolAnswers = new CountDownLatch(1);
        when(client.fetchReservationsOnDemand(anyInt(), eq(july))).thenAnswer(invocation -> {
            schoolAnswers.await(20, TimeUnit.SECONDS);
            return objectMapper.createArrayNode();
        });
        refreshExecutor = refresh -> Thread.ofVirtual().start(refresh);

        DataSource servedWhileSchoolIsSilent = assertTimeoutPreemptively(
                Duration.ofSeconds(10), () -> service.serveStaleWhileRefreshing(july));
        assertThat(servedWhileSchoolIsSilent).isEqualTo(DataSource.STALE_CACHE);
        verify(snapshotWriter, never()).recordSuccessfulMeta(any(), any(), any(), any(), any(), any());

        schoolAnswers.countDown();
        verify(snapshotWriter, timeout(5_000))
                .recordSuccessfulMeta(eq(july), eq(FetchStatus.SUCCESS), any(), eq(CrawlSource.ON_DEMAND), any(), any());
    }

    @Test
    @DisplayName("공개 조회는 신선한 저장본이면 CACHE 를 주고 뒤에서 수집하지 않는다")
    void publicReadOfFreshSnapshotDoesNotRefresh() {
        givenStoredSnapshot(FetchStatus.SUCCESS, LocalDateTime.now(clock));

        assertThat(service.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.CACHE);

        assertThat(backgroundRefreshes).isEmpty();
    }

    @Test
    @DisplayName("공개 조회라도 저장본이 아예 없으면 보여 줄 것이 없으므로 기존처럼 수집이 끝날 때까지 기다려 LIVE_FETCH 를 준다")
    void publicReadWithoutSnapshotWaitsForCrawl() {
        when(snapshotRepository.findByYearMonth(july)).thenReturn(Optional.empty());
        givenOneRoomAnswersEmptyArray();

        assertThat(service.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.LIVE_FETCH);

        verify(client, times(1)).fetchReservationsOnDemand(anyInt(), eq(july));
        assertThat(backgroundRefreshes).isEmpty();
    }

    @Test
    @DisplayName("방금 수집이 실패한 달은 기다리지 않는다 — 30초 안에는 학교에 다시 묻지 않고, 그 뒤 10분까지는 저장본을 바로 주며 뒤에서 다시 수집한다")
    void recentlyFailedMonthIsServedWithoutWaiting() {
        AtomicReference<Instant> currentTime = new AtomicReference<>(clock.instant());
        InstantSource movableTime = currentTime::get;
        FacilityCrawlService movableClockService = new FacilityCrawlService(facilityRepository, snapshotRepository,
                client, reservationParser, snapshotWriter, props(), movableTime.withZone(clock.getZone()),
                this::submitRefresh);
        givenStoredSnapshot(FetchStatus.FAILED, LocalDateTime.now(clock).minusMinutes(20));
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc())
                .thenReturn(List.of(Facility.create(4, "공동연습실(1)", "2105", 0)));
        when(client.fetchReservationsOnDemand(anyInt(), eq(july)))
                .thenThrow(new FacilityFetchException("5xx"))
                .thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);

        assertThat(movableClockService.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.STALE_CACHE);
        verify(snapshotWriter).recordFailureMeta(eq(july), eq(CrawlSource.ON_DEMAND), any());
        backgroundRefreshes.clear();

        currentTime.set(clock.instant().plusSeconds(29));
        assertThat(movableClockService.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.STALE_CACHE);
        assertThat(backgroundRefreshes).isEmpty();

        // 맡긴 수집이 아직 돌지 않아도 응답이 먼저 나온다 — 기다렸다면 2초를 넘긴다.
        refreshExecutor = refresh -> { };
        currentTime.set(clock.instant().plusSeconds(30));
        assertThat(assertTimeoutPreemptively(Duration.ofSeconds(1), () -> movableClockService.serveStaleWhileRefreshing(july)))
                .isEqualTo(DataSource.STALE_CACHE);
        assertThat(backgroundRefreshes).hasSize(1);

        // 마지막 시도가 10분보다 오래됐으면 그사이 학교가 나았을 수 있으므로 다시 기다려 본다.
        refreshExecutor = Runnable::run;
        currentTime.set(clock.instant().plus(Duration.ofMinutes(10)));
        assertThat(movableClockService.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.LIVE_FETCH);
        verify(client, times(2)).fetchReservationsOnDemand(anyInt(), eq(july));
    }

    @Test
    @DisplayName("동시 수집 상한이 차 갱신이 거절되면 공개 조회는 기다리지 않고 저장본을 준다")
    void publicReadServesStoredSnapshotWhenRefreshIsRejected() {
        givenStoredSnapshot(FetchStatus.SUCCESS, LocalDateTime.now(clock).minusMinutes(11));
        refreshExecutor = refresh -> {
            throw new RejectedExecutionException("뒤 갱신 스레드가 모두 사용 중");
        };

        assertThat(service.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.STALE_CACHE);

        verify(client, never()).fetchReservationsOnDemand(anyInt(), any());
    }

    @Test
    @DisplayName("같은 달을 이미 수집 중이면 공개 조회는 갱신을 또 맡기지 않고 저장본을 바로 준다")
    void publicReadDuringCrawlDoesNotQueueAnotherRefresh() {
        givenStoredSnapshot(FetchStatus.FAILED, LocalDateTime.now(clock).minusMinutes(20));
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc())
                .thenReturn(List.of(Facility.create(4, "공동연습실(1)", "2105", 0)));
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);
        AtomicReference<DataSource> readDuringCrawl = new AtomicReference<>();
        when(client.fetchReservationsOnDemand(anyInt(), eq(july))).thenAnswer(invocation -> {
            readDuringCrawl.set(service.serveStaleWhileRefreshing(july));
            return objectMapper.createArrayNode();
        });

        service.serveStaleWhileRefreshing(july);

        assertThat(readDuringCrawl.get()).isEqualTo(DataSource.STALE_CACHE);
        assertThat(backgroundRefreshes).hasSize(1);
    }

    @Test
    @DisplayName("뒤에서 도는 수집이 DB 오류로 실패해도 공개 조회는 오류 대신 저장본을 준다")
    void publicReadServesStoredSnapshotWhenRefreshFails() {
        givenStoredSnapshot(FetchStatus.SUCCESS, LocalDateTime.now(clock).minusMinutes(11));
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc())
                .thenThrow(new IllegalStateException("커넥션 풀 종료"));

        assertThat(service.serveStaleWhileRefreshing(july)).isEqualTo(DataSource.STALE_CACHE);
    }

    @Test
    @DisplayName("온디맨드 수집은 축소 재시도 예산의 fetchReservationsOnDemand 만 호출하고 스케줄러 예산 메서드는 호출하지 않는다")
    void onDemandCrawlUsesOnDemandBudget() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservationsOnDemand(anyInt(), eq(july))).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);

        service.crawlAndReplace(List.of(july), CrawlSource.ON_DEMAND);

        verify(client, times(1)).fetchReservationsOnDemand(anyInt(), eq(july));
        verify(client, never()).fetchReservations(anyInt(), any());
    }

    @Test
    @DisplayName("스케줄러 수집은 전체 재시도 예산의 fetchReservations 만 호출하고 온디맨드 예산 메서드는 호출하지 않는다")
    void schedulerCrawlUsesFullBudget() {
        Facility facility = Facility.create(4, "공동연습실(1)", "2105", 0);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(facility));
        when(client.fetchReservations(anyInt(), eq(july))).thenReturn(objectMapper.createArrayNode());
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);

        service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

        verify(client, times(1)).fetchReservations(anyInt(), eq(july));
        verify(client, never()).fetchReservationsOnDemand(anyInt(), any());
    }

    @Test
    @DisplayName("온디맨드 데드라인을 초과하면 남은 룸은 시도하지 않고 중단하며, 스킵이 있는 수집은 SUCCESS 로 기록되지 않는다")
    void onDemandDeadlineSkipsRemainingRoomsAndNeverRecordsSuccess() {
        FacilityCrawlService deadlineService = new FacilityCrawlService(facilityRepository, snapshotRepository,
                client, reservationParser, snapshotWriter, propsWithOnDemandDeadline(1), clock, this::submitRefresh);
        Facility slow = Facility.create(4, "공동연습실(1)", "2105", 0);
        Facility skipped = Facility.create(6, "공동연습실(2)", "2106", 1);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc()).thenReturn(List.of(slow, skipped));
        // 첫 룸 fetch 가 데드라인(1s)을 넘겨 끝난다 — 둘째 룸은 룸 경계 데드라인 체크에서 스킵되어야 한다.
        when(client.fetchReservationsOnDemand(eq(4), eq(july))).thenAnswer(invocation -> {
            Thread.sleep(1200);
            return objectMapper.createArrayNode();
        });
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);

        CrawlSummary summary = deadlineService.crawlAndReplace(List.of(july), CrawlSource.ON_DEMAND);

        verify(client, times(1)).fetchReservationsOnDemand(eq(4), eq(july));
        verify(client, never()).fetchReservationsOnDemand(eq(6), eq(july)); // 스킵 룸은 시도 자체가 없다
        verify(snapshotWriter, times(1)).reconcileReservations(any(), any(), any(), any(), any()); // 완료한 룸만 영속
        // 스킵이 있으면 그 달을 신선(SUCCESS)으로 기록하면 안 된다 — PARTIAL(stale=true)로 남아 재시도된다.
        verify(snapshotWriter, times(1)).recordSuccessfulMeta(
                eq(july), eq(FetchStatus.PARTIAL), any(), any(), eq("온디맨드 데드라인 초과"), any());
        assertThat(summary.status()).isEqualTo(FetchStatus.PARTIAL);
        assertThat(summary.succeededRooms()).isEqualTo(1); // 스킵 룸을 성공으로 오집계하지 않는다
        assertThat(summary.failedRooms()).isEmpty(); // 시도하지 않은 룸은 실패도 아니다
    }

    @Test
    @DisplayName("스레드 인터럽트로 중단된 수집은 남은 룸을 스킵으로 집계해 월 메타를 SUCCESS 가 아닌 PARTIAL 로 남기고 성공 룸 수를 과대 집계하지 않는다")
    void interruptedCrawlSkipsRemainingRoomsAndNeverRecordsSuccess() {
        Facility processedRoom = Facility.create(4, "공동연습실(1)", "2105", 0);
        Facility skippedRoom = Facility.create(6, "공동연습실(2)", "2106", 1);
        when(facilityRepository.findByArchivedAtIsNullOrderBySortOrderAsc())
                .thenReturn(List.of(processedRoom, skippedRoom));
        // 첫 룸 fetch 도중 인터럽트(배포 재시작 시그널) — 이 룸은 끝까지 처리·집계되고, 둘째 룸은 진입 직후 중단돼야 한다.
        when(client.fetchReservations(eq(4), eq(july))).thenAnswer(invocation -> {
            Thread.currentThread().interrupt();
            return objectMapper.createArrayNode();
        });
        when(reservationParser.parse(any(), eq(july))).thenReturn(EMPTY_PARSE);
        try {
            CrawlSummary summary = service.crawlAndReplace(List.of(july), CrawlSource.SCHEDULER);

            verify(client, times(1)).fetchReservations(eq(4), eq(july));
            verify(client, never()).fetchReservations(eq(6), eq(july)); // 인터럽트 뒤 룸은 시도 자체가 없다
            verify(snapshotWriter, times(1)).reconcileReservations(any(), any(), any(), any(), any()); // 완료한 룸만 영속
            // 미수집 룸이 남은 달을 SUCCESS(신선)로 기록하면 그 시설의 구세대 행이 TTL 동안 신선으로 서빙된다 — PARTIAL 이어야 한다.
            verify(snapshotWriter, times(1)).recordSuccessfulMeta(
                    eq(july), eq(FetchStatus.PARTIAL), any(), any(), eq("수집 인터럽트 중단"), any());
            assertThat(summary.status()).isEqualTo(FetchStatus.PARTIAL);
            assertThat(summary.succeededRooms()).isEqualTo(1); // 스킵 룸을 성공으로 오집계하지 않는다
            assertThat(summary.failedRooms()).isEmpty(); // 시도하지 않은 룸은 실패도 아니다
        } finally {
            // 테스트 스레드의 인터럽트 플래그를 반드시 소거한다 — 남기면 뒤 테스트의 Thread.sleep 이 즉시 InterruptedException 을 던진다.
            Thread.interrupted();
        }
    }
}
