package com.duing.domain.recruitment.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.FeeCycle;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.service.dto.command.CreateRecruitmentAiDraftCommand;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.DayOfWeek;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class RecruitmentAiDraftPromptTest {

    private static final String PHONE = "010-1234-5678";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final RecruitmentAiDraftPrompt recruitmentAiDraftPrompt = new RecruitmentAiDraftPrompt(objectMapper);

    @Test
    @DisplayName("동아리 공개 정보와 모집 설정을 싣고, 빈 값은 키째 뺀다")
    void carriesClubInfoAndSettings() throws JsonProcessingException {
        JsonNode message = messageOf(clubWith("<p>함께 <strong>별</strong>을 봐요</p><p>망원경 &amp; 카메라</p>", "별 보는 사람들"),
                commandOf(TargetRole.MEMBER, "초보 환영"));

        assertThat(message.at("/club/name").asText()).isEqualTo("별무리");
        assertThat(message.at("/club/category").asText()).isEqualTo("ACADEMIC");
        assertThat(message.at("/club/description").asText()).isEqualTo("함께 별을 봐요 망원경 & 카메라");
        assertThat(message.at("/club/tagline").asText()).isEqualTo("별 보는 사람들");
        assertThat(message.at("/club/activeDays")).extracting(JsonNode::asText).containsExactly("MONDAY");
        assertThat(message.at("/club/feeCycle").asText()).isEqualTo("SEMESTER");
        assertThat(message.at("/club/membershipFeeAmount").asInt()).isEqualTo(20000);
        assertThat(message.get("target").asText()).isEqualTo("부원");
        assertThat(message.get("interview").asBoolean()).isTrue();
        assertThat(message.get("memo").asText()).isEqualTo("초보 환영");
        assertThat(message.get("club").has("division")).isFalse();
        assertThat(messageOf(clubWithoutDetails(), commandOf(TargetRole.MEMBER, "  ")).has("memo")).isFalse();
    }

    @Test
    @DisplayName("운영진 모집은 코드값이 아니라 '운영진'으로 알린다 — 코드값이면 부원 모집과 같은 글이 나온다")
    void officerTargetIsKorean() throws JsonProcessingException {
        assertThat(messageOf(clubWithoutDetails(), commandOf(TargetRole.OFFICER, null)).get("target").asText())
                .isEqualTo("운영진");
    }

    @Test
    @DisplayName("이름·분류·소개글·태그·장소·한 줄 소개·강조점·메모 어디에 적혀도 전화번호는 나가지 않는다")
    void removesContactsFromEveryField() {
        Club club = Club.create("별무리 " + PHONE, ClubCategory.ACADEMIC, "학술 " + PHONE, "<p>문의 " + PHONE + "</p>", null);
        club.update(payloadOf(PHONE, List.of("별", PHONE), "학생회관 " + PHONE, List.of("장비 대여 " + PHONE)));

        String userMessage = recruitmentAiDraftPrompt.userMessage(club, commandOf(TargetRole.MEMBER, "연락 " + PHONE));

        assertThat(userMessage).doesNotContain("1234").contains("별무리", "학술", "문의", "학생회관", "장비 대여", "연락");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "010-1234-5678", "01012345678", "010 - 1234 - 5678", "010)1234-5678", "+82 10-1234-5678", "053-850-1234",
            "duing.club+1@daegu.ac.kr", "https://open.kakao.com/o/abc", "open.kakao.com/o/abc", "instagram.com/duet",
            "www.duings.com/clubs/1", "duings.com", "forms.gle/abc", "bit.ly/3xYz", "linktr.ee/duing", "litt.ly/duing",
            "youtu.be/abc", "duing.notion.so/page", "band.us/@duing", "OPEN.KAKAO.COM/o/abc", "82-10-1234-5678",
            "+82 (0)10-1234-5678", "010–1234–5678", "010·1234·5678", "0507-1234-5678",
            "+82 (0) 10-1234-5678", "vo.la/abc", "han.gl/abc", "me2.do/abc",
            "010－1234－5678", "０１０-１２３４-５６７８", "010\u20111234\u20115678", "010—1234—5678", "010~1234~5678",
            "010\u00a01234\u00a05678", "+82–10–1234–5678", "duing＠daegu.ac.kr", "duing.club", "duing.info/join", "duing.dev",
            "010ㅡ1234ㅡ5678", "010ㆍ1234ㆍ5678", "010•1234•5678",
    })
    @DisplayName("전화번호·이메일·주소는 표기가 달라도 지운다")
    void removesContactVariants(String contact) {
        assertThat(RecruitmentAiDraftPrompt.removeContacts("문의: " + contact)).isEqualTo("문의:");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "A.I.S 는 2026년 3월 2일에 시작해요", "회비는 20000원, 정원 100명", "Node.js 와 Vue.js 를 배워요",
            "19:00~21:00 에 모여요", "@duing_club", "<3 별을 좋아해요", "2026.03.02 ~ 2026.12.18", "부원 82명, 회비 1000 2000원",
            "정기모임 0302 1900-2100", "0900-1800 2026",
            "2026.03.02~2026.12.18", "03월~06월 2026", "초보 환영! ㅋㅋ ① 관측",
            "2023.05/2024/2025 수상", "2025.03 2026-2027학년도",
    })
    @DisplayName("날짜·금액·기술 이름 같은 일반 글은 그대로 둔다")
    void keepsOrdinaryText(String text) {
        assertThat(RecruitmentAiDraftPrompt.removeContacts(text)).isEqualTo(text);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "회비 20,000 / 010-1234-5678|회비 20,000 /",
            "회비 5,000 010-1234-5678|회비 5,000",
            "접수 ~03.02 010-1234-5678|접수 ~03.02",
            "문의 12.010-1234-5678|문의 12.",
            "문의 1.053-850-1234|문의 1.",
            "문의 053-999-8888,053-850-1234|문의 ,",
            "회비 1,000,000 053-850-1234|회비 1,000,000"
    })
    @DisplayName("번호 앞에 붙은 금액·날짜는 남기고 번호만 지운다")
    void keepsAmountOrDateBeforePhoneNumber(String text, String expected) {
        assertThat(RecruitmentAiDraftPrompt.removeContacts(text)).isEqualTo(expected);
    }

    @Test
    @DisplayName("지시문까지 합쳐 4,000자를 넘으면 소개글을 뒤에서 자르고 메모는 남긴다")
    void truncatesDescriptionOnly() {
        String longDescription = "<p>" + "가\"나".repeat(4000) + "</p>";

        String userMessage = recruitmentAiDraftPrompt.userMessage(
                clubWith(longDescription, null), commandOf(TargetRole.MEMBER, "초보 환영"));

        assertThat(RecruitmentAiDraftPrompt.SYSTEM.length() + userMessage.length())
                .isLessThanOrEqualTo(RecruitmentAiDraftPrompt.MAX_INPUT_CHARS);
        assertThat(userMessage).contains("초보 환영", "가\\\"나");
    }

    @Test
    @DisplayName("소개글을 뺀 항목이 모두 최대 길이여도 4,000자를 넘지 않는다")
    void longestFieldsStayWithinLimit() {
        Club club = Club.create("가".repeat(100), ClubCategory.VOLUNTEER, "나".repeat(50), "<p>" + "다".repeat(9000) + "</p>", null);
        club.update(payloadOf("라".repeat(60), tagsOf(20), "마".repeat(200),
                Collections.nCopies(10, "바".repeat(100))));

        String userMessage = recruitmentAiDraftPrompt.userMessage(club, commandOf(TargetRole.OFFICER, "사".repeat(300)));

        assertThat(RecruitmentAiDraftPrompt.SYSTEM.length() + userMessage.length())
                .isLessThanOrEqualTo(RecruitmentAiDraftPrompt.MAX_INPUT_CHARS);
    }

    private static List<String> tagsOf(int count) {
        return IntStream.range(0, count).mapToObj(number -> number + "가".repeat(18)).toList();
    }

    private JsonNode messageOf(Club club, CreateRecruitmentAiDraftCommand createCommand) throws JsonProcessingException {
        return objectMapper.readTree(recruitmentAiDraftPrompt.userMessage(club, createCommand));
    }

    private static CreateRecruitmentAiDraftCommand commandOf(TargetRole targetRole, String memo) {
        return new CreateRecruitmentAiDraftCommand(1L, 2L, targetRole, true, memo);
    }

    private static Club clubWithoutDetails() {
        return Club.create("별무리", ClubCategory.ACADEMIC, null, null, null);
    }

    private static Club clubWith(String description, String tagline) {
        Club club = Club.create("별무리", ClubCategory.ACADEMIC, null, description, null);
        club.update(payloadOf(tagline, null, null, null));
        return club;
    }

    private static Club.UpdatePayload payloadOf(String tagline, List<String> tags, String location, List<String> highlights) {
        return new Club.UpdatePayload(null, null, null, null, null, null, tags, null, null, null, null, location,
                2, Set.of(DayOfWeek.MONDAY), tagline, highlights, null, FeeCycle.SEMESTER, 20000, null, null, null,
                null, null, null, null, null);
    }
}
