package com.duing.domain.clubregistration.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.user.entity.College;
import java.util.ArrayList;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ClubRegistrationRequirementPolicyTest {

    private static final String REQUESTER_STUDENT_ID = "20261001";

    private static ClubRegistrationFixture.Builder central(int rosterSize) {
        return ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, rosterSize);
    }

    private static ClubRegistrationRequirementPolicy.Validated validate(ClubRegistrationFixture.Builder builder) {
        return ClubRegistrationRequirementPolicy.validate(builder.toCommand(1L), REQUESTER_STUDENT_ID);
    }

    private static String rejectionOf(ClubRegistrationFixture.Builder builder) {
        Throwable thrown = catchThrowable(() -> validate(builder));
        assertThat(thrown).isInstanceOf(ClubRegistrationException.RequirementNotMet.class);
        return thrown.getMessage();
    }

    private static ClubRegistrationMember row(String name, String studentId, String department, String phone,
                                              ClubRegistrationOfficerRole officerRole) {
        return new ClubRegistrationMember(name, studentId, department, phone, officerRole);
    }

    @Test
    @DisplayName("중앙동아리 명단이 정확히 25명이면 통과하고 회원 수·최소 인원은 명단 기준이다")
    void centralWithTwentyFiveMembersPasses() {
        ClubRegistrationRequirementPolicy.Validated validated = validate(central(25));

        assertThat(validated.name()).isEqualTo("두잉개발회");
        assertThat(validated.division()).isEqualTo("학술");
        assertThat(validated.memberCount()).isEqualTo(25);
        assertThat(validated.minMembersRequired()).isEqualTo(ClubRegistrationRequirementPolicy.CENTRAL_MIN_MEMBERS);
        assertThat(validated.details().members()).hasSize(25);
        assertThat(validated.details().advisor()).isEqualTo(new ClubRegistrationAdvisor("김지도", "컴퓨터공학과"));
        assertThat(validated.advisorConsentConfirmed()).isTrue();
        assertThat(validated.bylawsText()).startsWith("제1조");
    }

    @Test
    @DisplayName("중앙동아리 명단이 24명이면 25명 이상이어야 한다는 400 이 난다")
    void centralWithTwentyFourMembersIsRejected() {
        assertThat(rejectionOf(central(24))).isEqualTo("중앙동아리 명단은 25명 이상이어야 합니다.");
    }

    @Test
    @DisplayName("명단이 300명이면 통과하고 301명이면 거부된다")
    void rosterSizeUpperBound() {
        assertThat(validate(central(300)).memberCount()).isEqualTo(300);
        assertThat(rejectionOf(central(301))).isEqualTo("명단은 300명 이하여야 합니다.");
    }

    @Test
    @DisplayName("회장 행 학번이 신청자 학번과 다르면 고쳐 쓰지 않고 거부한다")
    void leaderMustBeRequester() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(0, row("회원1", "20269999", "컴퓨터공학과", "010-1000-0000",
                ClubRegistrationOfficerRole.LEADER));

        assertThat(rejectionOf(builder)).isEqualTo("명단의 회장 행 학번은 신청자 본인의 학번이어야 합니다.");
    }

    @Test
    @DisplayName("명단 안 학번이 겹치면 두 행 번호를 1부터 세어 알려 준다")
    void duplicateStudentIdIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(4, row("회원5", "20250001", "컴퓨터공학과", "010-1000-0004", null));

        assertThat(rejectionOf(builder)).isEqualTo("명단 5번째 행의 학번이 2번째 행과 겹칩니다.");
    }

    @Test
    @DisplayName("한 사람을 부회장·총무로 겸임시키려고 두 행에 같은 학번을 넣으면 학번 중복으로 거부된다")
    void concurrentOfficerRolesAreRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(2, row("회원2", "20250001", "컴퓨터공학과", "010-1000-0001",
                ClubRegistrationOfficerRole.TREASURER));

        assertThat(rejectionOf(builder)).isEqualTo("명단 3번째 행의 학번이 2번째 행과 겹칩니다.");
    }

    @Test
    @DisplayName("부회장이 없으면 거부된다")
    void missingViceLeaderIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(1, row("회원2", "20250001", "컴퓨터공학과", "010-1000-0001", null));

        assertThat(rejectionOf(builder)).isEqualTo("명단의 부회장 지정은 정확히 1명이어야 합니다.");
    }

    @Test
    @DisplayName("회장이 둘이면 거부된다")
    void twoLeadersAreRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(3, row("회원4", "20250003", "컴퓨터공학과", "010-1000-0003",
                ClubRegistrationOfficerRole.LEADER));

        assertThat(rejectionOf(builder)).isEqualTo("명단의 회장 지정은 정확히 1명이어야 합니다.");
    }

    @Test
    @DisplayName("학번 형식이 틀린 행은 행 번호와 항목 이름만 알려 주고 값은 메시지에 넣지 않는다")
    void invalidStudentIdMessageHasNoValue() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(2, row("회원3", "2025002X", "컴퓨터공학과", "010-1000-0002",
                ClubRegistrationOfficerRole.TREASURER));

        String message = rejectionOf(builder);

        assertThat(message).isEqualTo("명단 3번째 행의 학번 형식이 올바르지 않습니다.");
        assertThat(message).doesNotContain("2025002X").doesNotContain("회원3");
    }

    @Test
    @DisplayName("전화번호가 가입 화면 규칙(010-XXXX-XXXX)과 다르면 거부된다")
    void invalidPhoneIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(3, row("회원4", "20250003", "컴퓨터공학과", "01010000003", null));

        assertThat(rejectionOf(builder)).isEqualTo("명단 4번째 행의 전화번호 형식이 올바르지 않습니다.");
    }

    @ParameterizedTest
    @ValueSource(strings = {"=HYPERLINK(\"http://x\")", "+821012345678", "-1", "@SUM(1)", "홍\t길동", "홍\n길동", "홍길동\r"})
    @DisplayName("명단 이름이 수식 시작 문자로 시작하거나 탭·줄바꿈을 품으면 거부되고 값은 메시지에 없다")
    void formulaLikeNameIsRejected(String dangerousName) {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(5, row(dangerousName, "20250005", "컴퓨터공학과", "010-1000-0005", null));

        String message = rejectionOf(builder);

        assertThat(message).isEqualTo("명단 6번째 행의 이름은 = + - @ 로 시작하거나 탭·줄바꿈을 포함할 수 없습니다.");
        assertThat(message).doesNotContain(dangerousName.strip());
    }

    @Test
    @DisplayName("명단 학과가 = 로 시작하면 거부된다")
    void formulaLikeDepartmentIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(6, row("회원7", "20250006", "=1+1", "010-1000-0006", null));

        assertThat(rejectionOf(builder))
                .isEqualTo("명단 7번째 행의 학과는 = + - @ 로 시작하거나 탭·줄바꿈을 포함할 수 없습니다.");
    }

    @Test
    @DisplayName("명단 이름이 50자를 넘으면 거부된다")
    void tooLongMemberNameIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(1, row("가".repeat(51), "20250001", "컴퓨터공학과", "010-1000-0001",
                ClubRegistrationOfficerRole.VICE_LEADER));

        assertThat(rejectionOf(builder)).isEqualTo("명단 2번째 행의 이름은 1~50자여야 합니다.");
    }

    @Test
    @DisplayName("명단 행이 비어 있으면(null) 500 이 아니라 행 번호와 함께 거부된다")
    void nullRosterRowIsRejectedWithRowNumber() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(7, null);

        assertThat(rejectionOf(builder)).isEqualTo("명단 8번째 행이 비어 있습니다.");
    }

    @Test
    @DisplayName("명단 이름·학번·학과·전화번호 앞뒤 공백은 떼고 비교·저장한다")
    void surroundingWhitespaceIsStrippedBeforeComparison() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(0, row(" 회원1 ", " 20261001 ", " 컴퓨터공학과 ", " 010-1000-0000 ",
                ClubRegistrationOfficerRole.LEADER));

        ClubRegistrationMember leader = validate(builder).details().members().get(0);

        assertThat(leader).isEqualTo(row("회원1", "20261001", "컴퓨터공학과", "010-1000-0000",
                ClubRegistrationOfficerRole.LEADER));
    }

    @Test
    @DisplayName("중앙동아리는 지도교수와 승낙 확인이 모두 있어야 한다")
    void centralRequiresAdvisorAndConsent() {
        ClubRegistrationFixture.Builder withoutAdvisor = central(25);
        withoutAdvisor.advisor = null;
        assertThat(rejectionOf(withoutAdvisor)).isEqualTo("지도교수 이름과 소속을 입력해 주세요.");

        ClubRegistrationFixture.Builder withoutConsent = central(25);
        withoutConsent.advisorConsentConfirmed = false;
        assertThat(rejectionOf(withoutConsent)).isEqualTo("지도교수에게 승낙을 받았는지 확인해 주세요.");
    }

    @Test
    @DisplayName("중앙동아리는 회칙 본문과 3항목 체크가 모두 있어야 하고 20,000자를 넘을 수 없다")
    void centralRequiresBylaws() {
        ClubRegistrationFixture.Builder withoutBylaws = central(25);
        withoutBylaws.bylawsText = "  ";
        assertThat(rejectionOf(withoutBylaws)).isEqualTo("중앙동아리는 회칙을 입력해야 합니다.");

        ClubRegistrationFixture.Builder missingFinance = central(25);
        missingFinance.bylawsCoversFinance = false;
        assertThat(rejectionOf(missingFinance)).isEqualTo(
                "회칙에 회원의 자격 및 의무, 임원의 구성 및 역할, 동아리 재정 및 회계 관리가 모두 들어 있는지 확인해 주세요.");

        ClubRegistrationFixture.Builder tooLong = central(25);
        tooLong.bylawsText = "가".repeat(20_001);
        assertThat(rejectionOf(tooLong)).isEqualTo("회칙은 20,000자 이하여야 합니다.");
    }

    @Test
    @DisplayName("중앙동아리 분과는 6개 중 하나여야 한다")
    void centralDivisionMustBeKnown() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.division = "스포츠";

        assertThat(rejectionOf(builder)).isEqualTo("중앙동아리는 분과를 선택해야 합니다.");
    }

    @Test
    @DisplayName("단과대 동아리는 회원 수 숫자만으로 통과하고 명단·지도교수·회칙이 없어도 된다")
    void collegeWithNumbersOnlyPasses() {
        ClubRegistrationRequirementPolicy.Validated validated =
                validate(ClubRegistrationFixture.college("공대밴드", 7));

        assertThat(validated.memberCount()).isEqualTo(7);
        assertThat(validated.minMembersRequired()).isEqualTo(ClubRegistrationRequirementPolicy.COLLEGE_MIN_MEMBERS);
        assertThat(validated.details()).isNull();
        assertThat(validated.division()).isNull();
        assertThat(validated.college()).isEqualTo(College.IT_ENGINEERING);
        assertThat(validated.department()).isEqualTo("컴퓨터공학과");
        assertThat(validated.bylawsText()).isNull();
        assertThat(validated.advisorConsentConfirmed()).isFalse();
    }

    @Test
    @DisplayName("중앙동아리 신청이 단과대학·학과를 함께 보내도 소속은 분과만 남기고 단과대학·학과는 버린다")
    void centralIgnoresCollege() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.college = College.IT_ENGINEERING;
        builder.department = "컴퓨터공학과";

        ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

        assertThat(validated.division()).isEqualTo("학술");
        assertThat(validated.college()).isNull();
        assertThat(validated.department()).isNull();
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1000})
    @DisplayName("단과대 회원 수가 1~999 밖이면 거부된다")
    void collegeMemberCountOutOfRangeIsRejected(int memberCount) {
        assertThat(rejectionOf(ClubRegistrationFixture.college("공대밴드", memberCount)))
                .isEqualTo("회원 수는 1~999명이어야 합니다.");
    }

    @Test
    @DisplayName("단과대 동아리가 명단을 보내면 거부된다")
    void collegeRosterIsRejected() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.members = new ArrayList<>(ClubRegistrationFixture.roster(REQUESTER_STUDENT_ID, 3));

        assertThat(rejectionOf(builder)).isEqualTo("단과대 동아리는 명단을 내지 않습니다.");
    }

    @Test
    @DisplayName("단과대 지도교수를 적으면 이름·소속 둘 다와 승낙 확인이 있어야 한다")
    void collegeAdvisorMustBeComplete() {
        ClubRegistrationFixture.Builder withoutDepartment = ClubRegistrationFixture.college("공대밴드", 7);
        withoutDepartment.advisor = new ClubRegistrationAdvisor("김지도", " ");
        withoutDepartment.advisorConsentConfirmed = true;
        assertThat(rejectionOf(withoutDepartment)).isEqualTo("지도교수 소속은 1~100자여야 합니다.");

        ClubRegistrationFixture.Builder withoutConsent = ClubRegistrationFixture.college("공대밴드", 7);
        withoutConsent.advisor = new ClubRegistrationAdvisor("김지도", "컴퓨터공학과");
        assertThat(rejectionOf(withoutConsent)).isEqualTo("지도교수에게 승낙을 받았는지 확인해 주세요.");
    }

    @Test
    @DisplayName("단과대 지도교수의 이름·소속이 모두 비면 지도교수를 적지 않은 것으로 처리한다")
    void collegeBlankAdvisorIsTreatedAsAbsent() {
        for (ClubRegistrationAdvisor blankAdvisor : new ClubRegistrationAdvisor[] {
                new ClubRegistrationAdvisor("", ""), new ClubRegistrationAdvisor("  ", null)}) {
            ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
            builder.advisor = blankAdvisor;
            builder.advisorConsentConfirmed = true;

            ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

            assertThat(validated.details()).isNull();
            assertThat(validated.advisorConsentConfirmed()).isFalse();
        }
    }

    @Test
    @DisplayName("중앙동아리는 지도교수의 이름·소속이 모두 비어도 지금처럼 거부된다")
    void centralBlankAdvisorIsStillRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.advisor = new ClubRegistrationAdvisor("", "");

        assertThat(rejectionOf(builder)).isEqualTo("지도교수 이름은 1~50자여야 합니다.");
    }

    @Test
    @DisplayName("단과대 지도교수를 적으면 명단 없이 지도교수만 암호화 대상이 된다")
    void collegeAdvisorBecomesDetails() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.advisor = new ClubRegistrationAdvisor(" 김지도 ", "컴퓨터공학과");
        builder.advisorConsentConfirmed = true;

        ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

        assertThat(validated.details().members()).isEmpty();
        assertThat(validated.details().advisor()).isEqualTo(new ClubRegistrationAdvisor("김지도", "컴퓨터공학과"));
        assertThat(validated.advisorConsentConfirmed()).isTrue();
    }

    @Test
    @DisplayName("단과대 신청이 지도교수 없이 승낙 체크만 보내면 승낙 확인은 저장하지 않는다")
    void collegeConsentWithoutAdvisorIsNotStored() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.advisorConsentConfirmed = true;

        assertThat(validate(builder).advisorConsentConfirmed()).isFalse();
    }

    @Test
    @DisplayName("단과대 회칙은 3항목 체크가 비어도 막지 않는다")
    void collegeBylawsChecksDoNotBlock() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.bylawsText = "제1조 목적";
        builder.bylawsCoversMembership = true;

        assertThat(validate(builder).bylawsText()).isEqualTo("제1조 목적");
    }

    @Test
    @DisplayName("단과대 동아리는 단과대학이 있어야 하고 학과는 50자까지다")
    void collegeRequiresCollege() {
        ClubRegistrationFixture.Builder withoutCollege = ClubRegistrationFixture.college("공대밴드", 7);
        withoutCollege.college = null;
        assertThat(rejectionOf(withoutCollege)).isEqualTo("단과대 동아리는 소속 단과대학을 선택해야 합니다.");

        ClubRegistrationFixture.Builder longDepartment = ClubRegistrationFixture.college("공대밴드", 7);
        longDepartment.department = "가".repeat(51);
        assertThat(rejectionOf(longDepartment)).isEqualTo("학과는 50자 이하여야 합니다.");
    }

    @Test
    @DisplayName("공통 항목(이름·카테고리·한 줄 소개·활동 소개·동의 3개)이 기준을 벗어나면 거부된다")
    void commonFieldsAreChecked() {
        assertThat(rejectionOf(ClubRegistrationFixture.college("  ", 7))).isEqualTo("동아리 이름을 입력해 주세요.");
        assertThat(rejectionOf(ClubRegistrationFixture.college("가".repeat(101), 7)))
                .isEqualTo("동아리 이름은 100자 이하여야 합니다.");

        ClubRegistrationFixture.Builder noCategory = ClubRegistrationFixture.college("공대밴드", 7);
        noCategory.category = null;
        assertThat(rejectionOf(noCategory)).isEqualTo("카테고리를 선택해 주세요.");

        ClubRegistrationFixture.Builder longTagline = ClubRegistrationFixture.college("공대밴드", 7);
        longTagline.tagline = "가".repeat(21);
        assertThat(rejectionOf(longTagline)).isEqualTo("한 줄 소개는 1~20자여야 합니다.");

        ClubRegistrationFixture.Builder longDescription = ClubRegistrationFixture.college("공대밴드", 7);
        longDescription.description = "가".repeat(1_501);
        assertThat(rejectionOf(longDescription)).isEqualTo("활동 소개는 1~1,500자여야 합니다.");

        ClubRegistrationFixture.Builder noPrivacyConsent = ClubRegistrationFixture.college("공대밴드", 7);
        noPrivacyConsent.privacyConsent = false;
        assertThat(rejectionOf(noPrivacyConsent)).isEqualTo("개인정보 수집·이용에 동의해야 합니다.");

        ClubRegistrationFixture.Builder noProvisionConsent = ClubRegistrationFixture.college("공대밴드", 7);
        noProvisionConsent.provisionConsent = false;
        assertThat(rejectionOf(noProvisionConsent)).isEqualTo("개인정보 제3자 제공에 동의해야 합니다.");

        ClubRegistrationFixture.Builder noNoticeConsent = ClubRegistrationFixture.college("공대밴드", 7);
        noNoticeConsent.noticeConsent = false;
        assertThat(rejectionOf(noNoticeConsent))
                .isEqualTo("정보를 적은 분들에게 제출 사실과 목적을 미리 알렸는지 확인해 주세요.");
    }

    @Test
    @DisplayName("분과나 카테고리가 종교면 민감정보(종교) 별도 동의를 요구한다")
    void religionDivisionRequiresSensitiveConsent() {
        ClubRegistrationFixture.Builder religion = ClubRegistrationFixture.central("기독학생회", REQUESTER_STUDENT_ID, 25);
        religion.division = "종교";
        assertThat(rejectionOf(religion)).isEqualTo("종교 동아리는 민감정보(종교) 처리에 명단의 모든 분에게 따로 동의를 받아야 합니다.");

        ClubRegistrationFixture.Builder religionCategory = ClubRegistrationFixture.central("기독봉사회", REQUESTER_STUDENT_ID, 25);
        religionCategory.category = ClubCategory.RELIGION;
        assertThat(rejectionOf(religionCategory)).isEqualTo(rejectionOf(religion));

        religion.sensitiveConsent = true;
        assertThat(validate(religion).division()).isEqualTo("종교");
        religionCategory.sensitiveConsent = true;
        assertThat(validate(religionCategory).sensitiveConsent()).as("카테고리만 종교여도 동의를 남긴다").isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"공대\n환경: production", "공대\t밴드", "공대\u0000밴드", "공대\u0085밴드"})
    @DisplayName("동아리 이름 안에 줄바꿈·탭·NUL 같은 제어 문자가 있으면 거부된다(운영 알림 줄 위조·DB 오류 방지)")
    void controlCharacterInNameIsRejected(String nameWithControlCharacter) {
        assertThat(rejectionOf(ClubRegistrationFixture.college(nameWithControlCharacter, 7)))
                .isEqualTo("동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다.");
    }

    @Test
    @DisplayName("동아리 이름 확인 API 와 같은 정규화도 제어 문자를 거부하고, 앞뒤 공백·줄바꿈은 떼고 통과시킨다")
    void normalizeNameRejectsInnerControlCharacter() {
        Throwable thrown = catchThrowable(() -> ClubRegistrationRequirementPolicy.normalizeName("공대\n밴드"));

        assertThat(thrown).isInstanceOf(ClubRegistrationException.RequirementNotMet.class)
                .hasMessage("동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다.");
        assertThat(ClubRegistrationRequirementPolicy.normalizeName(" 공대밴드\n")).isEqualTo("공대밴드");
    }

    @Test
    @DisplayName("한 줄 소개 안에 줄바꿈이 있으면 거부된다")
    void controlCharacterInTaglineIsRejected() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.tagline = "함께\n코딩해요";

        assertThat(rejectionOf(builder)).isEqualTo("한 줄 소개에 줄바꿈이나 제어 문자를 넣을 수 없습니다.");
    }

    @Test
    @DisplayName("활동 소개·회칙·단과대 학과·명단 이름·명단 학과에 NUL 문자가 있으면 DB 오류(500) 대신 400 으로 거부된다")
    void nulCharacterInFreeTextIsRejected() {
        ClubRegistrationFixture.Builder nulDescription = ClubRegistrationFixture.college("공대밴드", 7);
        nulDescription.description = "매주 모여\u0000프로젝트를 합니다.";
        assertThat(rejectionOf(nulDescription)).isEqualTo("활동 소개에 쓸 수 없는 문자가 들어 있습니다.");

        ClubRegistrationFixture.Builder nulBylaws = central(25);
        nulBylaws.bylawsText = "제1조 목적\u0000";
        assertThat(rejectionOf(nulBylaws)).isEqualTo("회칙에 쓸 수 없는 문자가 들어 있습니다.");

        ClubRegistrationFixture.Builder nulCollegeDepartment = ClubRegistrationFixture.college("공대밴드", 7);
        nulCollegeDepartment.department = "컴퓨터\u0000공학과";
        assertThat(rejectionOf(nulCollegeDepartment)).isEqualTo("학과에 쓸 수 없는 문자가 들어 있습니다.");

        ClubRegistrationFixture.Builder nulMemberName = central(25);
        nulMemberName.members.set(6, row("회원\u00007", "20250006", "컴퓨터공학과", "010-1000-0006", null));
        assertThat(rejectionOf(nulMemberName)).isEqualTo("명단 7번째 행의 이름은 보이지 않는 제어 문자를 포함할 수 없습니다.");

        ClubRegistrationFixture.Builder nulMemberDepartment = central(25);
        nulMemberDepartment.members.set(6, row("회원7", "20250006", "컴퓨터\u0000공학과", "010-1000-0006", null));
        assertThat(rejectionOf(nulMemberDepartment)).isEqualTo("명단 7번째 행의 학과는 보이지 않는 제어 문자를 포함할 수 없습니다.");
    }

    @Test
    @DisplayName("활동 소개·회칙의 줄바꿈과 탭은 NUL 검사 뒤에도 그대로 통과한다")
    void newlineAndTabInDescriptionAndBylawsPass() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.description = "매주 모여\t프로젝트를 합니다.\n누구나 환영합니다.";
        builder.bylawsText = "제1조 목적\n\t제2조 회원";

        ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

        assertThat(validated.description()).contains("\n").contains("\t");
        assertThat(validated.bylawsText()).contains("\n").contains("\t");
    }

    @Test
    @DisplayName("가운데 공백이 있는 평범한 한글 이름과 줄바꿈 있는 활동 소개는 그대로 통과한다")
    void nameWithInnerSpacesPasses() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("대구대 공대 밴드", 7);

        ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

        assertThat(validated.name()).isEqualTo("대구대 공대 밴드");
        assertThat(validated.description()).contains("\n");
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 999})
    @DisplayName("단과대 회원 수 경계값 1명·999명은 통과한다")
    void collegeMemberCountBoundariesPass(int memberCount) {
        assertThat(validate(ClubRegistrationFixture.college("공대밴드", memberCount)).memberCount())
                .isEqualTo(memberCount);
    }

    @Test
    @DisplayName("동아리 이름 100자·명단 이름 50자·회칙 20,000자 경계값은 통과한다")
    void maxLengthBoundariesPass() {
        ClubRegistrationFixture.Builder builder =
                ClubRegistrationFixture.central("가".repeat(100), REQUESTER_STUDENT_ID, 25);
        builder.members.set(1, row("나".repeat(50), "20250001", "컴퓨터공학과", "010-1000-0001",
                ClubRegistrationOfficerRole.VICE_LEADER));
        builder.bylawsText = "다".repeat(20_000);

        ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

        assertThat(validated.name()).hasSize(100);
        assertThat(validated.details().members().get(1).name()).hasSize(50);
        assertThat(validated.bylawsText()).hasSize(20_000);
    }

    @Test
    @DisplayName("회장이 없으면 거부된다")
    void missingLeaderIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(0, row("회원1", REQUESTER_STUDENT_ID, "컴퓨터공학과", "010-1000-0000", null));

        assertThat(rejectionOf(builder)).isEqualTo("명단의 회장 지정은 정확히 1명이어야 합니다.");
    }

    @Test
    @DisplayName("총무가 없으면 거부된다")
    void missingTreasurerIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.members.set(2, row("회원3", "20250002", "컴퓨터공학과", "010-1000-0002", null));

        assertThat(rejectionOf(builder)).isEqualTo("명단의 총무 지정은 정확히 1명이어야 합니다.");
    }

    @Test
    @DisplayName("명단 행의 학번이나 전화번호가 null 이면 500 이 아니라 형식 오류로 거부된다")
    void nullStudentIdOrPhoneIsRejected() {
        ClubRegistrationFixture.Builder withoutStudentId = central(25);
        withoutStudentId.members.set(4, row("회원5", null, "컴퓨터공학과", "010-1000-0004", null));
        assertThat(rejectionOf(withoutStudentId)).isEqualTo("명단 5번째 행의 학번 형식이 올바르지 않습니다.");

        ClubRegistrationFixture.Builder withoutPhone = central(25);
        withoutPhone.members.set(4, row("회원5", "20250004", "컴퓨터공학과", null, null));
        assertThat(rejectionOf(withoutPhone)).isEqualTo("명단 5번째 행의 전화번호 형식이 올바르지 않습니다.");
    }

    @Test
    @DisplayName("지도교수 이름이 50자를 넘으면 거부된다")
    void tooLongAdvisorNameIsRejected() {
        ClubRegistrationFixture.Builder builder = central(25);
        builder.advisor = new ClubRegistrationAdvisor("가".repeat(51), "컴퓨터공학과");

        assertThat(rejectionOf(builder)).isEqualTo("지도교수 이름은 1~50자여야 합니다.");
    }

    @Test
    @DisplayName("이름은 앞뒤 공백을 떼고, 한 줄 소개 20자·활동 소개 1,500자 경계값은 통과한다")
    void boundariesPass() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("  공대밴드  ", 7);
        builder.tagline = "가".repeat(20);
        builder.description = "가".repeat(1_500);

        ClubRegistrationRequirementPolicy.Validated validated = validate(builder);

        assertThat(validated.name()).isEqualTo("공대밴드");
        assertThat(validated.tagline()).hasSize(20);
        assertThat(validated.description()).hasSize(1_500);
    }
}
