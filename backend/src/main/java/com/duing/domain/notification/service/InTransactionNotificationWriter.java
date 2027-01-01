package com.duing.domain.notification.service;

import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 진행 중인 트랜잭션 안에서 알림 목록을 저장한다 — 원래 작업과 함께 커밋되므로 종료·장애가 끼어도 알림만 사라지지 않고,
 * 연결을 쥔 채 두 번째 연결을 기다리지 않는다. {@code BEFORE_COMMIT} 리스너에서 부른다
 * ({@code AFTER_COMMIT} 에서 부르면 커밋할 트랜잭션이 이미 끝나 저장되지 않는다). 그 리스너는 조회 예외를 삼키지 않는다 —
 * 같은 트랜잭션이라 삼켜도 커밋이 실패하고, 원래 나갈 오류 응답만 500 으로 바뀐다.
 *
 * <p>저장이 실패하면 세이브포인트까지만 되돌려 원래 작업은 그대로 커밋된다. JPA 가 아닌 JDBC 로 넣는 까닭도 같다 —
 * JPA 로 실행한 문장이 실패하면 트랜잭션 전체가 롤백 전용이 된다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class InTransactionNotificationWriter {

    // created_at 은 행마다 나아가는 시각을 쓴다 — 한 사람이 한 묶음에서 여러 알림을 받아도 목록(created_at 내림차순)의 순서가 지켜진다.
    private static final String INSERT_IF_ABSENT = """
            INSERT INTO notification (user_id, type, title, body, link_url, payload, dedup_key, created_at)
            SELECT command."userId", command.type, command.title, command.body, command."linkUrl",
                   COALESCE(command.payload, CAST('{}' AS jsonb)), command."dedupKey", clock_timestamp()
            FROM jsonb_to_recordset(CAST(? AS jsonb)) AS command(
                "userId" bigint, type text, title text, body text, "linkUrl" text, payload jsonb, "dedupKey" text)
            ON CONFLICT (user_id, dedup_key) DO NOTHING
            """;

    // payload 가 엔티티 경로(Hibernate 기본 JSON 직렬화)와 같은 값으로 저장되게 같은 설정을 쓴다.
    private static final ObjectMapper COMMAND_JSON = new ObjectMapper().findAndRegisterModules();

    private final JdbcTemplate jdbcTemplate;

    @Transactional(propagation = Propagation.MANDATORY)
    public void saveAllIfAbsent(List<CreateNotificationCommand> commands) {
        if (commands.isEmpty()) {
            return;
        }
        // 사용자 순으로 맞춘다 — 같은 알림을 넣는 두 트랜잭션은 중복 키에서 서로의 커밋을 기다리므로, 순서가 다르면 교착이 된다.
        // 안정 정렬이라 한 사람의 알림 순서는 그대로다.
        List<CreateNotificationCommand> ordered = commands.stream()
                .sorted(Comparator.comparing(CreateNotificationCommand::userId)).toList();
        try {
            insert(ordered);
        } catch (Exception bulkFailure) {
            log.warn("알림 묶음 저장 실패 — 한 건씩 다시 저장: size={}", ordered.size(), bulkFailure);
            ordered.forEach(this::saveAlone);
        }
    }

    private void saveAlone(CreateNotificationCommand command) {
        try {
            insert(List.of(command));
        } catch (Exception failure) {
            // 스택은 위 묶음 실패 경고에 한 번 남는다 — 전원이 거부되면 사람 수만큼 찍히지 않게 한다.
            log.warn("알림 저장 실패: userId={}, dedupKey={}, cause={}",
                    command.userId(), command.dedupKey(), failure.toString());
        }
    }

    private void insert(List<CreateNotificationCommand> commands) throws JsonProcessingException {
        String commandsJson = COMMAND_JSON.writeValueAsString(commands);
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            Savepoint savepoint = connection.setSavepoint();
            try (PreparedStatement statement = connection.prepareStatement(INSERT_IF_ABSENT)) {
                statement.setString(1, commandsJson);
                statement.executeUpdate();
            } catch (SQLException failure) {
                connection.rollback(savepoint);
                connection.releaseSavepoint(savepoint);
                throw failure;
            }
            connection.releaseSavepoint(savepoint);
            return null;
        });
    }
}
