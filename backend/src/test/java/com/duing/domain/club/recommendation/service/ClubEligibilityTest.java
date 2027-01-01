package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.user.entity.College;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class ClubEligibilityTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "특수교육과 학생이라면 누구나 들어올 수 있어요",
            "삼특 재학생들이 가입할 수 있는 동아리입니다",
            "법학부 학생이며 토론을 좋아하는 분",
            "경찰행정학과 학우들이 모여 운동해요",
            "언어치료학과 2-3학년 학생들과 함께합니다",
            "간호학과 여학우들로 이루어진 팀",
            "본 학부 재학생만 받아요. 회계학과만 지원 가능",
            "사범대학 학생만 가입할 수 있어요",
            "간호학과 학생들의 모임입니다. 학년 무관",
            "간호학과 학생들의 모임 학년 무관",
            "사범대학생만 가입할 수 있어요",
    })
    @DisplayName("가입 대상을 못 박았거나 그 학과 학생의 모임이라고 적은 곳은 한정이다")
    void restricted(String document) {
        assertThat(ClubEligibility.isRestrictedToDepartment(document)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "간호학과 풋살 동아리입니다",
            "경영학부 회계학과 소속. 달리기를 좋아하는 모임",
            "국어교육과 학생들과 시작했지만 지금은 누구나 환영해요",
            "체육학과 학우들을 중심으로 활동해요",
            "컴퓨터공학과 학생들이 만들었고 전공 상관없이 받아요",
            "다양한 학과 학생들이 모였어요. 디자인학과 학생들도 있어요",
            "대학생 연합 동아리예요. 학년 무관",
            "대구대학교 재학생만 가입할 수 있어요",
            "대학생만 모집합니다",
            "컴퓨터공학과 학생들이 만들었고 학과, 학년에 관계없이 받아요",
            "컴퓨터공학과 학생들이 만들었고 학과 및 학년에 상관없이 받아요",
            "컴퓨터공학과 학생들이 만들었고 학과·학년 상관 없이 받아요",
            "컴퓨터공학과 학생들이 만들었고 전공이나 실력에 상관없이 받아요",
    })
    @DisplayName("소속만 적었거나 누구나·중심으로·상관없이라고 적은 곳은 모두에게 열려 있다")
    void open(String document) {
        assertThat(ClubEligibility.isRestrictedToDepartment(document)).isFalse();
    }

    @ParameterizedTest
    @CsvSource({
            "삼특(유아특수·초등특수·특수교육), 특수교육과, true",
            "삼특(유아특수·초등특수·특수교육), 초등특수교육과, true",
            "경찰행정학부, 경찰학부 경찰행정학과, true",
            "경찰학부, 경찰학부 자치경찰학과, true",
            "조경산림정원학과, 조경학과, true",
            "법학부, 법학과, true",
            "화학과, 화학과, true",
            "경영학부 회계학과, 회계학과, true",
            "법학부, 화학과, false",
            "간호학과, 심리학과, false",
            "국어교육과, 영어교육과, false",
            "화학교육과, 화학과, false",
            "사회복지학과, 사회학과, false",
            "과, 과, false",
    })
    @DisplayName("학과는 끝말을 떼고 앞부분이 같으면 같은 학과로 본다")
    void matchesDepartment(String clubDepartment, String studentMajor, boolean expected) {
        assertThat(ClubEligibility.isAllowed(
                restrictedClub(College.EDUCATION, clubDepartment), College.EDUCATION, studentMajor)).isEqualTo(expected);
    }

    @Test
    @DisplayName("학과가 없는 한정 동아리는 단과대학으로 맞추고, 단과대학도 없으면 권하지 않는다")
    void matchesCollegeWithoutDepartment() {
        assertThat(ClubEligibility.isAllowed(
                restrictedClub(College.EDUCATION, " "), College.EDUCATION, "국어교육과")).isTrue();
        assertThat(ClubEligibility.isAllowed(
                restrictedClub(College.EDUCATION, null), College.IT_ENGINEERING, "컴퓨터공학과")).isFalse();
        assertThat(ClubEligibility.isAllowed(restrictedClub(null, null), College.EDUCATION, "국어교육과")).isFalse();
    }

    private static ClubProfile restrictedClub(College college, String department) {
        return new ClubProfile(1L, "모임", ClubCategory.HOBBY, college, department, true, "모임", "모임");
    }
}
