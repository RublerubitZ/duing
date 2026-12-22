package com.duing.domain.fee.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.duing.common.fixture.FeePolicyFixture;
import com.duing.domain.fee.entity.FeePolicy;
import com.duing.domain.fee.repository.FeePolicyRepository;
import com.duing.domain.fee.service.FeeBillService;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.test.util.ReflectionTestUtils;

/** 정책 하나의 실패는 배치를 멈추지 않는다 — 대신 실행이 끝나면 담당자가 알 수 있게 ERROR 가 남아야 한다. */
class MonthlyBillIssueJobFailureReportTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private final FeePolicyRepository feePolicyRepository = mock(FeePolicyRepository.class);
    private final FeeBillService feeBillService = mock(FeeBillService.class);
    private final Logger jobLogger = (Logger) LoggerFactory.getLogger(MonthlyBillIssueJob.class);
    private final ListAppender<ILoggingEvent> logEvents = new ListAppender<>();

    @BeforeEach
    void attachAppender() {
        logEvents.start();
        jobLogger.addAppender(logEvents);
    }

    @AfterEach
    void detachAppender() {
        jobLogger.detachAppender(logEvents);
    }

    @Test
    @DisplayName("이번 달 발행에 실패한 정책이 있으면 나머지는 발행하고 실패 건수를 ERROR 한 줄로 남긴다")
    void currentMonthFailuresAreReported() {
        FeePolicy failingPolicy = FeePolicyFixture.autoIssue(1L, 15, 20);
        FeePolicy healthyPolicy = FeePolicyFixture.autoIssue(2L, 15, 20);
        when(feePolicyRepository.findAutoIssueDue(15)).thenReturn(List.of(failingPolicy, healthyPolicy));
        doThrow(new IllegalStateException("발행 실패")).when(feeBillService).autoIssueMonthly(eq(failingPolicy), any());
        LocalDate today = LocalDate.of(2026, 6, 15);

        jobOn(today).run();

        verify(feeBillService).autoIssueMonthly(healthyPolicy, today);
        assertThat(errorMessages()).singleElement().asString().contains("이번 달 자동발행 1건 실패");
    }

    @Test
    @DisplayName("전월 캐치업 실패도 ERROR 로 남긴다")
    void catchUpFailuresAreReported() {
        FeePolicy failingPolicy = FeePolicyFixture.autoIssue(1L, 28, 28);
        ReflectionTestUtils.setField(failingPolicy, "createdAt", LocalDate.of(2026, 1, 1).atStartOfDay());
        when(feePolicyRepository.findAutoIssueDue(31)).thenReturn(List.of(failingPolicy));
        doThrow(new IllegalStateException("발행 실패")).when(feeBillService).autoIssueMonthly(eq(failingPolicy), any());

        jobOn(LocalDate.of(2026, 6, 3)).run();

        assertThat(errorMessages()).singleElement().asString().contains("전월 캐치업 1건 실패");
    }

    @Test
    @DisplayName("모두 성공하면 ERROR 를 남기지 않는다")
    void successIsNotReported() {
        when(feePolicyRepository.findAutoIssueDue(anyInt())).thenReturn(List.of(FeePolicyFixture.autoIssue(1L, 15, 20)));

        jobOn(LocalDate.of(2026, 6, 15)).run();

        assertThat(errorMessages()).isEmpty();
    }

    private MonthlyBillIssueJob jobOn(LocalDate today) {
        return new MonthlyBillIssueJob(feePolicyRepository, feeBillService,
                Clock.fixed(today.atTime(0, 20).atZone(SEOUL).toInstant(), SEOUL));
    }

    private List<String> errorMessages() {
        return logEvents.list.stream()
                .filter(logEvent -> logEvent.getLevel() == Level.ERROR)
                .map(ILoggingEvent::getFormattedMessage)
                .toList();
    }
}
