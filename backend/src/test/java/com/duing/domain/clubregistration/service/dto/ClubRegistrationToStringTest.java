package com.duing.domain.clubregistration.service.dto;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.controller.dto.request.SubmitClubRegistrationRequest;
import com.duing.domain.clubregistration.controller.dto.response.AdminClubRegistrationResponse;
import com.duing.domain.clubregistration.controller.dto.response.MyClubRegistrationDetailResponse;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.dto.query.AdminClubRegistrationQuery;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;

/** 명단·지도교수 레코드의 toString 은 개인정보를 싣지 않는다 — 검증 실패 메시지·로그로 평문이 새지 않게. */
class ClubRegistrationToStringTest {

    private static final String MEMBER_NAME = "홍길순";
    private static final String STUDENT_ID = "20249876";
    private static final String MEMBER_DEPARTMENT = "생명과학과";
    private static final String PHONE = "010-9876-5432";
    private static final String ADVISOR_NAME = "박교수";
    private static final String ADVISOR_DEPARTMENT = "화학과";
    private static final List<String> PERSONAL_VALUES =
            List.of(MEMBER_NAME, STUDENT_ID, MEMBER_DEPARTMENT, PHONE, ADVISOR_NAME, ADVISOR_DEPARTMENT);

    private static final ClubRegistrationMember MEMBER = new ClubRegistrationMember(MEMBER_NAME, STUDENT_ID,
            MEMBER_DEPARTMENT, PHONE, ClubRegistrationOfficerRole.LEADER);
    private static final ClubRegistrationAdvisor ADVISOR = new ClubRegistrationAdvisor(ADVISOR_NAME, ADVISOR_DEPARTMENT);

    @Test
    @DisplayName("명단 행·지도교수 레코드 네 개의 toString 에는 개인정보가 없다")
    void rosterRecordsMaskToString() {
        SubmitClubRegistrationRequest.MemberRequest memberRequest = new SubmitClubRegistrationRequest.MemberRequest(
                MEMBER_NAME, STUDENT_ID, MEMBER_DEPARTMENT, PHONE, ClubRegistrationOfficerRole.LEADER);
        SubmitClubRegistrationRequest.AdvisorRequest advisorRequest =
                new SubmitClubRegistrationRequest.AdvisorRequest(ADVISOR_NAME, ADVISOR_DEPARTMENT);

        assertThat(memberRequest.toString()).isEqualTo("MemberRequest[masked]");
        assertThat(advisorRequest.toString()).isEqualTo("AdvisorRequest[masked]");
        assertThat(MEMBER.toString()).isEqualTo("ClubRegistrationMember[masked]");
        assertThat(ADVISOR.toString()).isEqualTo("ClubRegistrationAdvisor[masked]");
    }

    @Test
    @DisplayName("명단을 담은 신청서·신청 자료를 문자열로 바꿔도 개인정보가 없다")
    void containersDoNotLeakRosterValues() {
        SubmitClubRegistrationRequest request = new SubmitClubRegistrationRequest("두잉개발회", ClubCategory.ACADEMIC,
                true, "학술", null, null, "함께 코딩해요", "소개", null, null,
                List.of(new SubmitClubRegistrationRequest.MemberRequest(MEMBER_NAME, STUDENT_ID, MEMBER_DEPARTMENT,
                        PHONE, ClubRegistrationOfficerRole.LEADER)),
                new SubmitClubRegistrationRequest.AdvisorRequest(ADVISOR_NAME, ADVISOR_DEPARTMENT),
                true, "회칙", true, true, true, true, true, true, false);
        ClubRegistrationDetails details = new ClubRegistrationDetails(List.of(MEMBER), ADVISOR);

        assertThat(String.valueOf(request)).doesNotContain(PERSONAL_VALUES);
        assertThat(String.valueOf(details)).doesNotContain(PERSONAL_VALUES);
    }

    @Test
    @DisplayName("내 신청 상세 응답의 명단 행·지도교수 레코드 toString 에는 개인정보가 없다")
    void detailResponseRecordsMaskToString() {
        MyClubRegistrationDetailResponse.MemberResponse memberResponse = new MyClubRegistrationDetailResponse
                .MemberResponse(MEMBER_NAME, STUDENT_ID, MEMBER_DEPARTMENT, PHONE, ClubRegistrationOfficerRole.LEADER);
        MyClubRegistrationDetailResponse.AdvisorResponse advisorResponse =
                new MyClubRegistrationDetailResponse.AdvisorResponse(ADVISOR_NAME, ADVISOR_DEPARTMENT);

        assertThat(memberResponse.toString()).isEqualTo("MemberResponse[masked]");
        assertThat(advisorResponse.toString()).isEqualTo("AdvisorResponse[masked]");
        assertThat(String.valueOf(List.of(memberResponse, advisorResponse))).doesNotContain(PERSONAL_VALUES);
    }

    @Test
    @DisplayName("총동연 신청 자료의 신청자·명단 행·지도교수 레코드 toString 에는 개인정보가 없다")
    void adminRegistrationRecordsMaskToString() {
        AdminClubRegistrationQuery.Requester requester = new AdminClubRegistrationQuery.Requester(1L, MEMBER_NAME, STUDENT_ID);
        AdminClubRegistrationResponse.RequesterResponse requesterResponse =
                new AdminClubRegistrationResponse.RequesterResponse(1L, MEMBER_NAME, STUDENT_ID);
        AdminClubRegistrationResponse.MemberResponse memberResponse = new AdminClubRegistrationResponse
                .MemberResponse(MEMBER_NAME, STUDENT_ID, MEMBER_DEPARTMENT, PHONE, ClubRegistrationOfficerRole.LEADER);
        AdminClubRegistrationResponse.AdvisorResponse advisorResponse =
                new AdminClubRegistrationResponse.AdvisorResponse(ADVISOR_NAME, ADVISOR_DEPARTMENT);

        assertThat(requester.toString()).isEqualTo("Requester[masked]");
        assertThat(requesterResponse.toString()).isEqualTo("RequesterResponse[masked]");
        assertThat(memberResponse.toString()).isEqualTo("MemberResponse[masked]");
        assertThat(advisorResponse.toString()).isEqualTo("AdvisorResponse[masked]");
    }

    @Test
    @DisplayName("총동연 신청 자료 조회 결과·응답 전체를 문자열로 바꿔도 개인정보가 없다")
    void adminRegistrationContainersDoNotLeakPersonalValues() {
        AdminClubRegistrationQuery registrationQuery = new AdminClubRegistrationQuery(1L, 2L,
                new AdminClubRegistrationQuery.Requester(3L, MEMBER_NAME, STUDENT_ID), true, 25, 25,
                List.of(MEMBER), ADVISOR, false, false, true, "회칙", true, true, true, false, List.of(),
                null, null, null, null);

        assertThat(String.valueOf(registrationQuery)).doesNotContain(PERSONAL_VALUES);
        assertThat(String.valueOf(AdminClubRegistrationResponse.from(registrationQuery))).doesNotContain(PERSONAL_VALUES);
    }

    @Test
    @DisplayName("신청 자료 JSON(암호문의 평문 형식)은 그대로다")
    void detailsJsonFormatIsUnchanged() throws Exception {
        ObjectMapper objectMapper = Jackson2ObjectMapperBuilder.json().build();

        assertThat(objectMapper.writeValueAsString(new ClubRegistrationDetails(List.of(MEMBER), ADVISOR)))
                .isEqualTo("{\"members\":[{\"name\":\"홍길순\",\"studentId\":\"20249876\",\"department\":\"생명과학과\","
                        + "\"phone\":\"010-9876-5432\",\"officerRole\":\"LEADER\"}],"
                        + "\"advisor\":{\"name\":\"박교수\",\"department\":\"화학과\"}}");
    }
}
