package com.duing.domain.notification.service;

import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.sql.Connection;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 면접 알림을 받을 지원자를 찾아 진행 중인 트랜잭션 안에서 저장한다 — 대상 조회·문구 만들기·저장이 실패하면 알림만 빠지고
 * 원래 작업은 그대로 커밋된다. 연결이나 트랜잭션 자체가 못 쓰게 됐을 때만 예외로 끝난다. 조회를 JPA 가 아닌 JDBC 로 하는
 * 까닭도 같다 — JPA 로 실행한 문장이 실패하면 세이브포인트로 되돌려도 트랜잭션 전체가 롤백 전용으로 남는다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class InterviewNotificationSender {

    // 아직 면접 대상인 지원만 고른다. 결과가 정해진 지원자에게는 면접 단계가 없다 — 지원자 화면(ApplicantInterviewPhase)·하루 전
    // 리마인더와 같은 기준. 탈퇴한 지원자, 삭제된 지원·모집·동아리, 넘겨받은 슬롯이 그새 사라진 지원도 뺀다.
    private static final String FIND_TARGETS = """
            SELECT application.id AS application_id, users.id AS user_id, club.name AS club_name,
                   slot.id AS slot_id, slot.start_time AS slot_start_time
            FROM unnest(?, ?) AS requested(application_id, slot_id)
            JOIN application ON application.id = requested.application_id AND application.deleted_at IS NULL
            JOIN users ON users.id = application.user_id AND users.deleted_at IS NULL
            JOIN recruitment ON recruitment.id = application.recruitment_id AND recruitment.deleted_at IS NULL
            JOIN club ON club.id = recruitment.club_id AND club.deleted_at IS NULL
            LEFT JOIN interview_slot slot ON slot.id = requested.slot_id AND slot.deleted_at IS NULL
            WHERE application.status = ? AND (requested.slot_id IS NULL OR slot.id IS NOT NULL)
            """;

    private final ApplicationRepository applicationRepository;
    private final JdbcTemplate jdbcTemplate;
    private final InTransactionNotificationWriter notificationWriter;

    /** 알림을 받을 지원 하나 — 슬롯은 {@link #sendWithSlot} 으로 보낼 때만 있다. */
    public record Target(Long applicationId, Long userId, String clubName, Long slotId, LocalDateTime slotStartTime) {}

    public void send(Collection<Long> applicationIds, Function<Target, CreateNotificationCommand> toCommand) {
        send(applicationIds.toArray(Long[]::new), new Long[applicationIds.size()], toCommand);
    }

    public void sendWithSlot(Map<Long, Long> slotIdByApplicationId, Function<Target, CreateNotificationCommand> toCommand) {
        send(slotIdByApplicationId.keySet().toArray(Long[]::new),
                slotIdByApplicationId.values().toArray(Long[]::new), toCommand);
    }

    private void send(Long[] applicationIds, Long[] slotIds, Function<Target, CreateNotificationCommand> toCommand) {
        // 원래 작업의 변경을 먼저 모두 DB 에 쓴다 — 아래 조회가 그 변경을 읽고, 원래 작업의 실패(버전 충돌 등)는 삼켜지지 않는다.
        applicationRepository.flush();
        List<CreateNotificationCommand> commands;
        try {
            commands = notificationWriter.inSavepoint(() -> findTargets(applicationIds, slotIds)).stream()
                    .map(toCommand).toList();
        } catch (RuntimeException failure) {
            log.warn("면접 알림 대상 조회·문구 만들기 실패 — 알림 없이 원래 작업만 커밋: requested={}", applicationIds.length, failure);
            notificationWriter.requireUsableTransaction();
            return;
        }
        log.debug("면접 알림 대상: requested={}, targets={}", applicationIds.length, commands.size());
        notificationWriter.saveAllIfAbsent(commands);
    }

    private List<Target> findTargets(Long[] applicationIds, Long[] slotIds) {
        return jdbcTemplate.query(FIND_TARGETS, statement -> {
            Connection connection = statement.getConnection();
            statement.setArray(1, connection.createArrayOf("bigint", applicationIds));
            statement.setArray(2, connection.createArrayOf("bigint", slotIds));
            statement.setString(3, ApplicationStatus.INTERVIEW_PENDING.name());
        }, (row, rowNumber) -> {
            // timestamptz 를 JVM 시간대의 벽시계로 읽는다 — Hibernate 가 슬롯 엔티티를 읽는 방식과 같다.
            Timestamp slotStartTime = row.getTimestamp("slot_start_time");
            return new Target(row.getLong("application_id"), row.getLong("user_id"), row.getString("club_name"),
                    row.getObject("slot_id", Long.class),
                    slotStartTime == null ? null : slotStartTime.toLocalDateTime());
        });
    }
}
