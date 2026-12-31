package com.duing.domain.user.profilecheck.entity;

import java.time.LocalDate;

/**
 * 학기 — (학년도, 1|2학기). 서울 날짜로 판정한다.
 *
 * <p>3~8월은 그해 1학기, 9~12월은 그해 2학기, 1~2월은 전년 2학기다. 법정 학년도가 3월 1일에 시작하므로
 * 1학기 경계는 3/1, 2학기 경계는 관례대로 9/1 이다. 정보 확인 팝업과 부원 명단 점검은 이 달력 학기({@link #of})가
 * 아니라 2주 먼저 바뀌는 점검 학기({@link #forCheck})를 쓴다. 운영진이 학기를 고르지 않게 해, 설정 실수로 확인 기록과
 * 노출 학기가 엇갈리는 경로를 없앤다.
 */
public record Semester(int year, int term) {

    public static final int FIRST_TERM = 1;
    public static final int SECOND_TERM = 2;

    /**
     * 학기 시작 며칠 전부터 새 학기로 점검하는지.
     * 부원 명단 점검은 학기 시작 뒤 기간도 이 값으로 정한다(시작일 포함 14일) — 바꾸면 앞뒤가 함께 바뀐다.
     */
    public static final int CHECK_WINDOW_DAYS = 14;

    private static final int FIRST_TERM_START_MONTH = 3;
    private static final int SECOND_TERM_START_MONTH = 9;

    public static Semester of(LocalDate seoulDate) {
        int month = seoulDate.getMonthValue();
        if (month >= SECOND_TERM_START_MONTH) {
            return new Semester(seoulDate.getYear(), SECOND_TERM);
        }
        if (month >= FIRST_TERM_START_MONTH) {
            return new Semester(seoulDate.getYear(), FIRST_TERM);
        }
        return new Semester(seoulDate.getYear() - 1, SECOND_TERM);
    }

    /**
     * 점검 학기 — 학기 시작 14일 전(2/15·8/18, 윤년 2/16)부터 새 학기로 본다. 요청마다 한 번만 계산해 넘긴다 —
     * 자정 경계에서 한 요청 안의 판정이 갈라지지 않게.
     */
    public static Semester forCheck(LocalDate seoulDate) {
        return of(seoulDate.plusDays(CHECK_WINDOW_DAYS));
    }

    public LocalDate startDate() {
        return LocalDate.of(year, isFirstTerm() ? FIRST_TERM_START_MONTH : SECOND_TERM_START_MONTH, 1);
    }

    public boolean isFirstTerm() {
        return term == FIRST_TERM;
    }
}
