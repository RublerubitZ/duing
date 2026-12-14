package com.duing.global.exception;

import java.sql.SQLException;
import org.springframework.dao.DataIntegrityViolationException;

/**
 * PostgreSQL SQLState 로 DB 예외를 판정하는 헬퍼.
 *
 * <p>제약 위반 판정({@code isUniqueViolationOf}·{@code isExclusionViolationOf})은 "지정한 제약 하나"로만
 * 좁히는 strict 판정이다. 지정 제약 위반에만 true 를 반환하므로, 향후 같은 테이블에 새 unique / CHECK / FK 가
 * 추가되어도 그 위반은 409 등으로 둔갑하지 않고 호출측에서 그대로 위로 전파된다.
 * Hibernate 의 getConstraintName 이 SQLState 에 따라 null 일 수 있어
 * SQLState + 제약명 메시지 매칭으로 판정한다(모집 도메인 전례).
 *
 * <p>데이터 예외 판정({@code isDataException})은 제약 하나가 아니라 SQLState 클래스 22 전체를 본다 —
 * NUL 문자·길이 초과처럼 값 자체를 처리할 수 없어 재시도로 풀리지 않는 경우다(사용자 입력·외부 데이터, 저장·읽기 모두, #1860).
 */
public final class PostgresConstraintViolations {

    /** PostgreSQL unique_violation. */
    private static final String UNIQUE_VIOLATION_SQL_STATE = "23505";
    /** PostgreSQL exclusion_violation (EXCLUDE 제약). */
    private static final String EXCLUSION_VIOLATION_SQL_STATE = "23P01";
    /** PostgreSQL data_exception 클래스(22xxx) — 22021 NUL 문자, 22P05 jsonb NUL, 22001 길이 초과 등. */
    private static final String DATA_EXCEPTION_SQL_STATE_CLASS = "22";

    private PostgresConstraintViolations() {
    }

    /**
     * 지정한 unique 제약(23505) 위반인지만 true.
     */
    public static boolean isUniqueViolationOf(DataIntegrityViolationException exception, String constraintName) {
        return isViolationOf(exception, UNIQUE_VIOLATION_SQL_STATE, constraintName);
    }

    /**
     * 지정한 EXCLUDE 제약(23P01) 위반인지만 true.
     */
    public static boolean isExclusionViolationOf(DataIntegrityViolationException exception, String constraintName) {
        return isViolationOf(exception, EXCLUSION_VIOLATION_SQL_STATE, constraintName);
    }

    /**
     * 원인 체인에 SQLState 클래스 22(data_exception) SQLException 이 있으면 true.
     */
    public static boolean isDataException(Throwable throwable) {
        return dataExceptionSqlState(throwable) != null;
    }

    /**
     * 원인 체인에서 처음 만난 SQLState 클래스 22 값, 없으면 null(로그용).
     */
    public static String dataExceptionSqlState(Throwable throwable) {
        Throwable cause = throwable;
        while (cause != null) {
            if (cause instanceof SQLException sqlException) {
                String sqlState = sqlException.getSQLState();
                if (sqlState != null && sqlState.startsWith(DATA_EXCEPTION_SQL_STATE_CLASS)) {
                    return sqlState;
                }
            }
            cause = cause.getCause() == cause ? null : cause.getCause();
        }
        return null;
    }

    private static boolean isViolationOf(DataIntegrityViolationException exception, String sqlState,
                                         String constraintName) {
        Throwable mostSpecific = exception.getMostSpecificCause();
        if (!(mostSpecific instanceof SQLException sqlException)) {
            return false;
        }
        if (!sqlState.equals(sqlException.getSQLState())) {
            return false;
        }
        String message = sqlException.getMessage();
        return message != null && message.contains(constraintName);
    }
}
