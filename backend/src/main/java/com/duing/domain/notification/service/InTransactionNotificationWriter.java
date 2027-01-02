package com.duing.domain.notification.service;

import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.util.ArrayDeque;
import java.util.Comparator;
import java.util.Deque;
import java.util.List;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 진행 중인 트랜잭션 안에서 알림 목록을 저장한다 — 원래 작업과 함께 커밋되므로 종료·장애가 끼어도 알림만 사라지지 않고,
 * 연결을 쥔 채 두 번째 연결을 기다리지 않는다. {@code BEFORE_COMMIT} 리스너에서 부른다
 * ({@code AFTER_COMMIT} 에서 부르면 커밋할 트랜잭션이 이미 끝나 저장되지 않는다). 그 리스너는 JPA 조회 예외를 삼키지 않는다 —
 * 같은 트랜잭션이라 삼켜도 커밋이 실패하고, 원래 나갈 오류 응답만 500 으로 바뀐다.
 *
 * <p>저장이 실패하면 세이브포인트까지만 되돌려 원래 작업은 그대로 커밋된다. JPA 가 아닌 JDBC 로 넣는 까닭도 같다 —
 * JPA 로 실행한 문장이 실패하면 트랜잭션 전체가 롤백 전용이 된다. 되돌리기까지 실패해 트랜잭션이 못 쓰게 됐으면 예외를 낸다.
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

    // 다시 저장하는 동안 원래 작업의 잠금을 쥐고 있으므로 상한을 둔다 — 이만큼 거부되면 몇 사람이 아니라 알림 자체가 거부되는 것이다.
    // 50건 이하 묶음은 모두 거부돼도 닿지 않는다(나눠 저장하는 문장이 99개).
    private static final int MAX_REJECTED_INSERTS = 100;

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
        // 거부되면 반씩 나눠 다시 저장한다 — 한 사람 때문에 모두가 못 받지 않게 하되, 거부된 사람을 몇 번 만에 가려낸다.
        // 앞쪽 절반부터 꺼내 사용자 순을 지킨다.
        Deque<List<CreateNotificationCommand>> remaining = new ArrayDeque<>(List.of(ordered));
        int rejectedInserts = 0;
        while (!remaining.isEmpty() && rejectedInserts < MAX_REJECTED_INSERTS) {
            List<CreateNotificationCommand> batch = remaining.pop();
            try {
                insert(batch);
            } catch (Exception rejection) {
                // 스택은 첫 거부에만 남긴다 — 전원이 거부되면 사람 수만큼 찍히지 않게 한다.
                if (rejectedInserts++ == 0) {
                    log.warn("알림 묶음 저장 실패 — 나눠서 다시 저장: size={}", batch.size(), rejection);
                }
                if (batch.size() == 1) {
                    log.warn("알림 저장 실패: userId={}, dedupKey={}, cause={}",
                            batch.getFirst().userId(), batch.getFirst().dedupKey(),
                            NestedExceptionUtils.getMostSpecificCause(rejection).toString());
                } else {
                    remaining.push(batch.subList(batch.size() / 2, batch.size()));
                    remaining.push(batch.subList(0, batch.size() / 2));
                }
            }
        }
        if (!remaining.isEmpty()) {
            log.warn("알림 저장 중단 — 거부가 {}번 쌓임: 저장하지 않은 알림 {}건",
                    rejectedInserts, remaining.stream().mapToInt(List::size).sum());
        }
        if (rejectedInserts > 0) {
            requireUsableTransaction();
        }
    }

    private void insert(List<CreateNotificationCommand> commands) throws JsonProcessingException {
        String commandsJson = COMMAND_JSON.writeValueAsString(commands);
        inSavepoint(() -> jdbcTemplate.update(INSERT_IF_ABSENT, commandsJson));
    }

    /**
     * 진행 중인 트랜잭션에서 실패해도 되는 JDBC 작업을 실행한다 — 실패하면 그 작업만 되돌리고 예외를 그대로 던진다.
     * JPA 로 실행한 문장의 실패는 되돌려지지 않는다. Spring 의 {@code NESTED} 전파는 Hibernate 에서 지원되지 않아 직접 다룬다.
     */
    public <T> T inSavepoint(Supplier<T> jdbcWork) {
        return jdbcTemplate.execute((ConnectionCallback<T>) connection -> {
            Savepoint savepoint = connection.setSavepoint();
            T result;
            try {
                result = jdbcWork.get();
            } catch (RuntimeException failure) {
                try {
                    connection.rollback(savepoint);
                    connection.releaseSavepoint(savepoint);
                } catch (SQLException undoFailure) {
                    failure.addSuppressed(undoFailure);
                }
                throw failure;
            }
            connection.releaseSavepoint(savepoint);
            return result;
        });
    }

    /**
     * {@link #inSavepoint} 의 실패를 삼킨 뒤 부른다 — 세이브포인트 문장까지 실패해 트랜잭션이 못 쓰게 됐으면 예외를 낸다.
     * 그대로 두면 PostgreSQL 드라이버의 커밋이 예외 없이 되돌려, 원래 작업이 사라졌는데도 성공으로 응답한다.
     */
    public void requireUsableTransaction() {
        jdbcTemplate.execute("SELECT 1");
    }
}
