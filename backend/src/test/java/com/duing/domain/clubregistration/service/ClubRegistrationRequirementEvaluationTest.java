package com.duing.domain.clubregistration.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck.Outcome;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck.Requirement;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ClubRegistrationRequirementEvaluationTest {

    private static final String BYLAWS = "제1조(목적) 이 동아리는 학술 활동을 목적으로 한다.";
    private static final LocalDateTime CONSENTED_AT = LocalDateTime.of(2026, 12, 15, 10, 0);
    private static final ClubRegistrationAdvisor ADVISOR = new ClubRegistrationAdvisor("김지도", "컴퓨터공학과");

    @Test
    @DisplayName("요건을 모두 채운 중앙 신청은 회원·임원·지도교수·회칙이 모두 충족이다")
    void centralRegistrationMeetsAll() {
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, BYLAWS, true), new ClubRegistrationDetails(roster(true, true, true), ADVISOR))))
                .containsExactly(Outcome.MET, Outcome.MET, Outcome.MET, Outcome.MET);
    }

    @Test
    @DisplayName("결과는 회원·임원·지도교수·회칙 순서로 나온다")
    void keepsRequirementOrder() {
        List<ClubRegistrationRequirementCheck> checks = ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, BYLAWS, true), new ClubRegistrationDetails(roster(true, true, true), ADVISOR));

        assertThat(checks).extracting(ClubRegistrationRequirementCheck::key)
                .containsExactly(Requirement.MEMBERS, Requirement.OFFICERS, Requirement.ADVISOR, Requirement.BYLAWS);
    }

    @Test
    @DisplayName("중앙 신청의 회원 수가 제출 당시 최소 인원(25)보다 하나 적으면 회원 요건이 미충족이다")
    void centralBelowMinimumIsNotMet() {
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(24, true, BYLAWS, true), new ClubRegistrationDetails(roster(true, true, true), ADVISOR))).get(0))
                .isEqualTo(Outcome.NOT_MET);
    }

    @Test
    @DisplayName("총무가 없거나 부회장이 두 명이면 임원 요건이 미충족이다")
    void missingOrDuplicatedOfficerIsNotMet() {
        // 총무는 있고 부회장만 둘 — '누락'이 아니라 '중복'만으로 미충족인지 본다.
        List<ClubRegistrationMember> twoViceLeaders = roster(true, true, true);
        twoViceLeaders.set(3, member("둘째부회장", ClubRegistrationOfficerRole.VICE_LEADER));

        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, BYLAWS, true), new ClubRegistrationDetails(roster(true, true, false), ADVISOR))).get(1))
                .isEqualTo(Outcome.NOT_MET);
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, BYLAWS, true), new ClubRegistrationDetails(twoViceLeaders, ADVISOR))).get(1))
                .isEqualTo(Outcome.NOT_MET);
    }

    @Test
    @DisplayName("지도교수가 없거나 '승낙 받음'이 체크되지 않았으면 지도교수 요건이 미충족이다")
    void advisorWithoutConsentIsNotMet() {
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, false, BYLAWS, true), new ClubRegistrationDetails(roster(true, true, true), ADVISOR))).get(2))
                .isEqualTo(Outcome.NOT_MET);
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, BYLAWS, true), new ClubRegistrationDetails(roster(true, true, true), null))).get(2))
                .isEqualTo(Outcome.NOT_MET);
    }

    @Test
    @DisplayName("회칙 본문이 비었거나 3항목 체크 중 하나라도 빠지면 회칙 요건이 미충족이다")
    void incompleteBylawsIsNotMet() {
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, "  ", true), new ClubRegistrationDetails(roster(true, true, true), ADVISOR))).get(3))
                .isEqualTo(Outcome.NOT_MET);
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                centralRegistration(25, true, BYLAWS, false), new ClubRegistrationDetails(roster(true, true, true), ADVISOR))).get(3))
                .isEqualTo(Outcome.NOT_MET);
    }

    @Test
    @DisplayName("파기된 중앙 신청은 임원·지도교수가 PURGED 이고 회원 수·회칙은 계속 계산한다")
    void purgedCentralRegistrationShowsPurged() {
        ClubRegistration registration = centralRegistration(25, true, BYLAWS, true);
        ReflectionTestUtils.setField(registration, "piiPurgedAt", LocalDateTime.of(2027, 1, 30, 4, 45));

        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(registration, null)))
                .containsExactly(Outcome.MET, Outcome.PURGED, Outcome.PURGED, Outcome.MET);
    }

    @Test
    @DisplayName("파기되지 않았는데 명단을 읽지 못한 중앙 신청(복호화 실패)은 임원·지도교수가 '미충족'이 아니라 '판정 불가'(UNAVAILABLE)다")
    void unreadableDetailsAreUnavailable() {
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(centralRegistration(25, true, BYLAWS, true), null)))
                .containsExactly(Outcome.MET, Outcome.UNAVAILABLE, Outcome.UNAVAILABLE, Outcome.MET);
    }

    @Test
    @DisplayName("단과대 신청은 회원 수만 판정하고 임원·지도교수·회칙은 지도교수·회칙을 적었어도 '선택'(NOT_REQUIRED)이다")
    void collegeRegistrationMarksOptionalItems() {
        ClubRegistration registration = ClubRegistration.submit(1L, 1L, false, 12, 1, "암호문", true,
                BYLAWS, true, true, true, CONSENTED_AT);

        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(
                registration, new ClubRegistrationDetails(List.of(), ADVISOR))))
                .containsExactly(Outcome.MET, Outcome.NOT_REQUIRED, Outcome.NOT_REQUIRED, Outcome.NOT_REQUIRED);
    }

    @Test
    @DisplayName("단과대 신청은 파기·복호화 실패·자료 없음이어도 회원 수만 칸으로 판정하고 나머지는 NOT_REQUIRED 다")
    void collegeRegistrationIgnoresDetailsState() {
        ClubRegistration purged = ClubRegistration.submit(1L, 1L, false, 12, 1, "암호문", true,
                null, false, false, false, CONSENTED_AT);
        ReflectionTestUtils.setField(purged, "piiPurgedAt", LocalDateTime.of(2027, 1, 30, 4, 45));
        ClubRegistration unreadable = ClubRegistration.submit(1L, 1L, false, 12, 1, "깨진암호문", true,
                null, false, false, false, CONSENTED_AT);
        ClubRegistration nothingOnFile = ClubRegistration.submit(1L, 1L, false, 12, 1, null, false,
                null, false, false, false, CONSENTED_AT);
        ClubRegistration belowMinimum = ClubRegistration.submit(1L, 1L, false, 0, 1, null, false,
                null, false, false, false, CONSENTED_AT);

        for (ClubRegistration registration : List.of(purged, unreadable, nothingOnFile)) {
            assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(registration, null)))
                    .containsExactly(Outcome.MET, Outcome.NOT_REQUIRED, Outcome.NOT_REQUIRED, Outcome.NOT_REQUIRED);
        }
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(belowMinimum, null)))
                .containsExactly(Outcome.NOT_MET, Outcome.NOT_REQUIRED, Outcome.NOT_REQUIRED, Outcome.NOT_REQUIRED);
    }

    @Test
    @DisplayName("회원 요건은 오늘의 정책 상수가 아니라 제출 때 저장한 최소 인원으로 판정한다")
    void membersUseStoredMinimum() {
        ClubRegistration storedLowerMinimum = ClubRegistration.submit(1L, 1L, true, 22, 20, "암호문", true,
                BYLAWS, true, true, true, CONSENTED_AT);
        ClubRegistration storedHigherMinimum = ClubRegistration.submit(1L, 1L, true, 30, 31, "암호문", true,
                BYLAWS, true, true, true, CONSENTED_AT);
        ClubRegistrationDetails details = new ClubRegistrationDetails(roster(true, true, true), ADVISOR);

        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(storedLowerMinimum, details)).get(0))
                .isEqualTo(Outcome.MET);
        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(storedHigherMinimum, details)).get(0))
                .isEqualTo(Outcome.NOT_MET);
    }

    @Test
    @DisplayName("암호문도 파기 표시도 없는 중앙 신청(정상 제출로는 생기지 않는다)도 임원·지도교수는 '미충족'이 아니라 UNAVAILABLE 이다")
    void centralWithoutCiphertextIsUnavailable() {
        ClubRegistration registration = ClubRegistration.submit(1L, 1L, true, 25,
                ClubRegistrationRequirementPolicy.CENTRAL_MIN_MEMBERS, null, true, BYLAWS, true, true, true, CONSENTED_AT);

        assertThat(outcomes(ClubRegistrationRequirementPolicy.evaluate(registration, null)))
                .containsExactly(Outcome.MET, Outcome.UNAVAILABLE, Outcome.UNAVAILABLE, Outcome.MET);
    }

    private static List<Outcome> outcomes(List<ClubRegistrationRequirementCheck> checks) {
        return checks.stream().map(ClubRegistrationRequirementCheck::result).toList();
    }

    private static ClubRegistration centralRegistration(int memberCount, boolean advisorConsent, String bylawsText,
                                                        boolean coversFinance) {
        return ClubRegistration.submit(1L, 1L, true, memberCount, ClubRegistrationRequirementPolicy.CENTRAL_MIN_MEMBERS,
                "암호문", advisorConsent, bylawsText, true, true, coversFinance, CONSENTED_AT);
    }

    // 25행 명단 — 1행 회장, 2행 부회장, 3행 총무(각 플래그가 false 면 그 역할 없이 일반 회원).
    private static List<ClubRegistrationMember> roster(boolean withLeader, boolean withViceLeader, boolean withTreasurer) {
        List<ClubRegistrationMember> members = new ArrayList<>();
        members.add(member("회장", withLeader ? ClubRegistrationOfficerRole.LEADER : null));
        members.add(member("부회장", withViceLeader ? ClubRegistrationOfficerRole.VICE_LEADER : null));
        members.add(member("총무", withTreasurer ? ClubRegistrationOfficerRole.TREASURER : null));
        for (int row = 4; row <= 25; row++) {
            members.add(member("회원" + row, null));
        }
        return members;
    }

    private static ClubRegistrationMember member(String name, ClubRegistrationOfficerRole officerRole) {
        return new ClubRegistrationMember(name, "21000000", "경영학과", "010-2000-0000", officerRole);
    }
}
