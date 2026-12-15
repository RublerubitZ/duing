package com.duing.domain.clubregistration.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;

import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.global.crypto.ClubRegistrationCipher;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.util.ReflectionTestUtils;

/** 복호화·파싱 실패는 500 이 아니라 null(→ detailsUnavailable)이고, 실패 로그에 평문 조각·예외 메시지가 없어야 한다(스펙 §6-2). */
@ExtendWith(OutputCaptureExtension.class)
class ClubRegistrationDetailsReaderTest {

    // 테스트 전용 더미 키 — base64("duing-test-club-registration-key") = 32바이트. 실 시크릿 아님.
    private static final String TEST_KEY = "ZHVpbmctdGVzdC1jbHViLXJlZ2lzdHJhdGlvbi1rZXk=";
    private static final String DETAILS_JSON = "{\"members\":["
            + "{\"name\":\"홍길동\",\"studentId\":\"20260001\",\"department\":\"컴퓨터공학과\",\"phone\":\"010-1234-5678\",\"officerRole\":\"LEADER\"},"
            + "{\"name\":\"김회원\",\"studentId\":\"20260002\",\"department\":\"경영학과\",\"phone\":\"010-2222-3333\",\"officerRole\":null}],"
            + "\"advisor\":{\"name\":\"이교수\",\"department\":\"컴퓨터공학과\"},"
            + "\"futureField\":\"새 버전이 더한 칸\"}";
    private static final String FAILURE_LOG = "신청 자료 복호화 실패";

    private final ClubRegistrationCipher cipher = new ClubRegistrationCipher(TEST_KEY);
    private final ClubRegistrationDetailsReader reader = new ClubRegistrationDetailsReader(cipher, new ObjectMapper());

    @Test
    @DisplayName("같은 동아리 id 로 암호화한 신청 자료는 명단·지도교수로 읽히고, 모르는 칸은 무시한다")
    void readsDetailsEncryptedForSameClub(CapturedOutput output) {
        ClubRegistrationDetails details = reader.read(centralRegistration(10L, cipher.encrypt(DETAILS_JSON, 10L)));

        assertThat(details).isNotNull();
        assertThat(details.members()).extracting(ClubRegistrationMember::name).containsExactly("홍길동", "김회원");
        assertThat(details.members().get(0).officerRole()).isEqualTo(ClubRegistrationOfficerRole.LEADER);
        assertThat(details.members().get(1).officerRole()).isNull();
        assertThat(details.advisor().name()).isEqualTo("이교수");
        assertThat(output).doesNotContain(FAILURE_LOG);
    }

    @Test
    @DisplayName("암호문이 없는 신청 자료(단과대·지도교수 없음, 또는 파기됨)는 null 이고 실패 로그를 남기지 않는다")
    void returnsNullWithoutLogWhenNoCiphertext(CapturedOutput output) {
        ClubRegistration collegeWithoutAdvisor = ClubRegistration.submit(10L, 1L, false, 12, 1, null, false,
                null, false, false, false, LocalDateTime.of(2026, 12, 15, 10, 0));

        assertThat(reader.read(collegeWithoutAdvisor)).isNull();
        assertThat(output).doesNotContain(FAILURE_LOG);
    }

    @Test
    @DisplayName("다른 동아리 id 로 만든 암호문(AAD 치환)은 예외 없이 null 이고, 실패 로그에 명단 값·예외 메시지가 없다")
    void returnsNullForCiphertextOfAnotherClub(CapturedOutput output) {
        assertThat(reader.read(centralRegistration(11L, cipher.encrypt(DETAILS_JSON, 10L)))).isNull();

        assertThat(output).contains(FAILURE_LOG).contains("cause=IllegalStateException")
                .doesNotContain("홍길동").doesNotContain("010-1234-5678")
                .doesNotContain("토큰 변조");
    }

    @Test
    @DisplayName("깨진 암호문은 예외 없이 null 이고, 실패 로그에 예외 메시지가 없다")
    void returnsNullForBrokenToken(CapturedOutput output) {
        assertThat(reader.read(centralRegistration(10L, "not-a-valid-token"))).isNull();

        assertThat(output).contains(FAILURE_LOG).contains("cause=IllegalArgumentException")
                .doesNotContain("유효한 base64").doesNotContain("not-a-valid-token");
    }

    @Test
    @DisplayName("모르는 임원 값(PRESIDENT)이 든 평문은 예외 없이 null 이고, 실패 로그에 평문 조각·Jackson 메시지가 없다")
    void returnsNullForUnknownOfficerRole(CapturedOutput output) {
        String unknownRoleJson = DETAILS_JSON.replace("\"LEADER\"", "\"PRESIDENT\"");

        assertThat(reader.read(centralRegistration(10L, cipher.encrypt(unknownRoleJson, 10L)))).isNull();

        assertThat(output).contains(FAILURE_LOG)
                .doesNotContain("홍길동").doesNotContain("PRESIDENT").doesNotContain("Cannot deserialize");
    }

    @Test
    @DisplayName("파기 표시가 있으면 암호문이 남아 있어도 풀지 않고 null 이며 실패 로그를 남기지 않는다")
    void returnsNullWithoutDecryptingWhenPurged(CapturedOutput output) {
        ClubRegistrationCipher spiedCipher = spy(cipher);
        ClubRegistrationDetailsReader purgeAwareReader = new ClubRegistrationDetailsReader(spiedCipher, new ObjectMapper());
        ClubRegistration purgedRegistration = centralRegistration(10L, cipher.encrypt(DETAILS_JSON, 10L));
        ReflectionTestUtils.setField(purgedRegistration, "piiPurgedAt", LocalDateTime.of(2027, 3, 15, 4, 0));

        assertThat(purgeAwareReader.read(purgedRegistration)).isNull();

        verify(spiedCipher, never()).decrypt(anyString(), anyLong());
        assertThat(output).doesNotContain(FAILURE_LOG);
    }

    @Test
    @DisplayName("명단에 빈 행(null)이 든 평문은 예외 없이 null 이고, 실패 로그에 명단 값이 없다")
    void returnsNullForNullRosterRow(CapturedOutput output) {
        String nullRowJson = DETAILS_JSON.replace("\"members\":[", "\"members\":[null,");

        assertThat(reader.read(centralRegistration(10L, cipher.encrypt(nullRowJson, 10L)))).isNull();

        assertThat(output).contains(FAILURE_LOG).contains("cause=")
                .doesNotContain("홍길동").doesNotContain("010-1234-5678").doesNotContain("이교수");
    }

    @Test
    @DisplayName("파기 표시가 있으면 암호문·명단 유무와 관계없이 '불러오지 못함'이 아니다")
    void purgedIsNeverUnavailable() {
        ClubRegistration purgedWithCiphertext = centralRegistration(10L, "not-a-valid-token");
        ReflectionTestUtils.setField(purgedWithCiphertext, "piiPurgedAt", LocalDateTime.of(2027, 3, 15, 4, 0));
        ClubRegistration purgedWithoutCiphertext = centralRegistration(10L, null);
        ReflectionTestUtils.setField(purgedWithoutCiphertext, "piiPurgedAt", LocalDateTime.of(2027, 3, 15, 4, 0));

        assertThat(ClubRegistrationDetailsReader.isUnavailable(purgedWithCiphertext, null)).isFalse();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(purgedWithoutCiphertext, null)).isFalse();
    }

    @Test
    @DisplayName("중앙 신청은 파기되지 않았는데 명단이 없으면(암호문 없음·못 풂·빈 명단) '불러오지 못함'이고, 명단이 있으면 아니다")
    void centralWithoutUsableRosterIsUnavailable() {
        ClubRegistrationDetails emptyRoster = new ClubRegistrationDetails(List.of(), ADVISOR);
        ClubRegistrationDetails nullRoster = new ClubRegistrationDetails(null, ADVISOR);
        ClubRegistrationDetails roster = new ClubRegistrationDetails(List.of(LEADER_ROW), ADVISOR);

        assertThat(ClubRegistrationDetailsReader.isUnavailable(centralRegistration(10L, null), null)).isTrue();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(centralRegistration(10L, "token"), null)).isTrue();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(centralRegistration(10L, "token"), emptyRoster)).isTrue();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(centralRegistration(10L, "token"), nullRoster)).isTrue();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(centralRegistration(10L, "token"), roster)).isFalse();
    }

    @Test
    @DisplayName("단과대 신청은 암호문이 있는데 못 풀었을 때만 '불러오지 못함'이다 — 지도교수를 안 적어 암호문이 없으면 아니다")
    void collegeIsUnavailableOnlyWhenCiphertextUnreadable() {
        ClubRegistrationDetails advisorOnly = new ClubRegistrationDetails(List.of(), ADVISOR);

        assertThat(ClubRegistrationDetailsReader.isUnavailable(collegeRegistration(null), null)).isFalse();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(collegeRegistration("token"), null)).isTrue();
        assertThat(ClubRegistrationDetailsReader.isUnavailable(collegeRegistration("token"), advisorOnly)).isFalse();
    }

    @Test
    @DisplayName("파기 표시 없이 명단이 없는 중앙 신청은 ERROR 한 줄(신청 id·MissingRoster)을 남기고, 지도교수 없는 단과대는 남기지 않는다")
    void missingCentralRosterLogsOnceWithoutValues(CapturedOutput output) {
        ClubRegistration collegeWithoutAdvisor = collegeRegistration(null);
        ReflectionTestUtils.setField(collegeWithoutAdvisor, "id", 7L);
        ClubRegistrationDetailsReader.isUnavailable(collegeWithoutAdvisor, null);
        assertThat(output).doesNotContain("MissingRoster");

        ClubRegistration corruptedCentral = centralRegistration(10L, null);
        ReflectionTestUtils.setField(corruptedCentral, "id", 42L);
        assertThat(ClubRegistrationDetailsReader.isUnavailable(corruptedCentral, null)).isTrue();

        assertThat(output).contains("registrationId=42, cause=MissingRoster");
        assertThat(output.toString().split("cause=MissingRoster", -1)).hasSize(2);
    }

    @Test
    @DisplayName("복호화 실패는 read 가 이미 로그를 남기므로 '불러오지 못함' 판정이 MissingRoster 로그를 더하지 않는다")
    void decryptFailureIsNotLoggedTwice(CapturedOutput output) {
        ClubRegistration brokenCentral = centralRegistration(10L, "not-a-valid-token");

        assertThat(ClubRegistrationDetailsReader.isUnavailable(brokenCentral, reader.read(brokenCentral))).isTrue();

        assertThat(output).contains(FAILURE_LOG).doesNotContain("MissingRoster");
    }

    private static final ClubRegistrationAdvisor ADVISOR = new ClubRegistrationAdvisor("이교수", "컴퓨터공학과");
    private static final ClubRegistrationMember LEADER_ROW = new ClubRegistrationMember("홍길동", "20260001",
            "컴퓨터공학과", "010-1234-5678", ClubRegistrationOfficerRole.LEADER);

    private static ClubRegistration collegeRegistration(String encryptedDetails) {
        return ClubRegistration.submit(10L, 1L, false, 12, 1, encryptedDetails, encryptedDetails != null,
                null, false, false, false, LocalDateTime.of(2026, 12, 15, 10, 0));
    }

    private static ClubRegistration centralRegistration(Long clubId, String encryptedDetails) {
        return ClubRegistration.submit(clubId, 1L, true, 25, 25, encryptedDetails, true,
                "제1조(목적) 이 동아리는 학술 활동을 목적으로 한다.", true, true, true, LocalDateTime.of(2026, 12, 15, 10, 0));
    }
}
