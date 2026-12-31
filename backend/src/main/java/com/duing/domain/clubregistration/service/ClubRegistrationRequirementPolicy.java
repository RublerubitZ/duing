package com.duing.domain.clubregistration.service;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck.Outcome;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck.Requirement;
import com.duing.domain.user.entity.College;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.util.StringUtils;

/**
 * 동아리 등록 신청 요건의 정본(스펙 §5). 프론트 {@code packages/schemas/src/clubRegistration.ts} 가 같은 값·같은 메시지를
 * 옮겨 둔다 — 숫자나 문구를 바꾸면 둘 다 바꾼다.
 *
 * <p>요건 위반 메시지에는 행 번호(1부터)와 항목 이름만 넣는다 — 도메인 예외 메시지는 WARN 로그에 남으므로 이름·학번·전화번호
 * 값을 넣지 않는다. 명단 학번이 두잉에 가입했는지는 보지 않는다(신청자에게 노출 금지).
 */
public final class ClubRegistrationRequirementPolicy {

    public static final int CENTRAL_MIN_MEMBERS = 25;
    public static final int MAX_ROSTER_SIZE = 300;
    public static final int COLLEGE_MIN_MEMBERS = 1;
    public static final int COLLEGE_MAX_MEMBER_COUNT = 999;
    public static final int TAGLINE_MAX = 20;
    public static final int DESCRIPTION_MAX = 1500;
    public static final int BYLAWS_MAX = 20000;
    public static final int NAME_MAX = 100;
    public static final int MEMBER_NAME_MAX = 50;
    public static final int MEMBER_DEPARTMENT_MAX = 50;
    public static final int COLLEGE_DEPARTMENT_MAX = 50;
    public static final int ADVISOR_NAME_MAX = 50;
    public static final int ADVISOR_DEPARTMENT_MAX = 100;
    private static final String RELIGION_DIVISION = "종교";
    /** 중앙동아리 분과 — 프론트 {@code apps/web/app/clubs/_lib/clubs.ts} 의 DIVISIONS 와 같다(바꾸면 둘 다). */
    public static final List<String> DIVISIONS =
            List.of("문화예술", "사회", "스포츠레저", "전시창작", RELIGION_DIVISION, "학술");
    /**
     * 신청자별 제출 상한 — 직전 24시간(굴러가는 창) 안에 만든 신청 행 수로 센다. 취소·반려 뒤 다시 신청·승인·파기 여부와
     * 무관하게 모든 행이 든다. 서버 전용 값이다(프론트는 옮겨 두지 않고 429 메시지를 그대로 보여 준다).
     */
    public static final int SUBMISSION_LIMIT = 5;
    public static final Duration SUBMISSION_LIMIT_WINDOW = Duration.ofHours(24);

    private static final Pattern STUDENT_ID = Pattern.compile("\\d{8}");
    // 가입 화면의 휴대전화 규칙과 같다(IssuePhoneVerificationRequest).
    private static final Pattern PHONE = Pattern.compile("010-\\d{4}-\\d{4}");

    private ClubRegistrationRequirementPolicy() {
    }

    /**
     * 검사를 통과한 신청서 — 앞뒤 공백을 뗀 값과 서버가 정한 회원 수·최소 인원, 암호화할 명단·지도교수(없으면 null).
     * 민감정보 동의는 별도 동의 대상(종교 동아리)일 때만 true 다 — 대상이 아닌데 클라이언트가 보낸 true 는 버린다.
     * 소속은 종류에 맞게 정규화한다: 중앙은 division 만, 단과대는 college·department 만(반대쪽 값은 클라이언트가 보내도 null).
     */
    public record Validated(String name, String division, College college, String department, String tagline,
                            String description, int memberCount, int minMembersRequired,
                            ClubRegistrationDetails details, boolean advisorConsentConfirmed, String bylawsText,
                            boolean sensitiveConsent) {
    }

    /** 동아리 이름 정규화 — 제출과 이름 확인 API 가 같은 규칙(strip·1~100자·제어 문자 거부)을 쓴다. */
    public static String normalizeName(String rawName) {
        String name = rawName == null ? "" : rawName.strip();
        if (name.isEmpty()) {
            throw fail("동아리 이름을 입력해 주세요.");
        }
        if (name.length() > NAME_MAX) {
            throw fail("동아리 이름은 100자 이하여야 합니다.");
        }
        rejectControlCharacters(name, "동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다.");
        return name;
    }

    public static Validated validate(SubmitClubRegistrationCommand command, String requesterStudentId) {
        String name = normalizeName(command.name());
        if (command.category() == null) {
            throw fail("카테고리를 선택해 주세요.");
        }
        String tagline = requireText(command.tagline(), TAGLINE_MAX, "한 줄 소개는 1~20자여야 합니다.");
        rejectControlCharacters(tagline, "한 줄 소개에 줄바꿈이나 제어 문자를 넣을 수 없습니다.");
        String description = requireText(command.description(), DESCRIPTION_MAX, "활동 소개는 1~1,500자여야 합니다.");
        rejectNul(description, "활동 소개에 쓸 수 없는 문자가 들어 있습니다.");
        if (!command.privacyConsent()) {
            throw fail("개인정보 수집·이용에 동의해야 합니다.");
        }
        if (!command.provisionConsent()) {
            throw fail("개인정보 제3자 제공에 동의해야 합니다.");
        }
        if (!command.noticeConsent()) {
            throw fail("정보를 적은 분들에게 제출 사실과 목적을 미리 알렸는지 확인해 주세요.");
        }
        String bylawsText = validateBylaws(command);
        return command.centralClub()
                ? validateCentral(command, requesterStudentId, name, tagline, description, bylawsText)
                : validateCollege(command, name, tagline, description, bylawsText);
    }

    private static Validated validateCentral(SubmitClubRegistrationCommand command, String requesterStudentId,
                                             String name, String tagline, String description, String bylawsText) {
        String division = command.division() == null ? "" : command.division().strip();
        if (!DIVISIONS.contains(division)) {
            throw fail("중앙동아리는 분과를 선택해야 합니다.");
        }
        // 종교 동아리 명단은 종교를 드러내는 민감정보로 볼 수 있어 다른 동의와 따로 받는다(개인정보 보호법 제23조).
        boolean religionClub = RELIGION_DIVISION.equals(division) || command.category() == ClubCategory.RELIGION;
        if (religionClub && !command.sensitiveConsent()) {
            throw fail("종교 동아리는 민감정보(종교) 처리에 명단의 모든 분에게 따로 동의를 받아야 합니다.");
        }
        List<ClubRegistrationMember> members = command.members() == null ? List.of() : command.members();
        if (members.size() < CENTRAL_MIN_MEMBERS) {
            throw fail("중앙동아리 명단은 25명 이상이어야 합니다.");
        }
        if (members.size() > MAX_ROSTER_SIZE) {
            throw fail("명단은 300명 이하여야 합니다.");
        }
        List<ClubRegistrationMember> normalizedMembers = new ArrayList<>(members.size());
        Map<String, Integer> firstRowByStudentId = new HashMap<>();
        Map<ClubRegistrationOfficerRole, Integer> rowByOfficerRole = new EnumMap<>(ClubRegistrationOfficerRole.class);
        for (int index = 0; index < members.size(); index++) {
            int row = index + 1;
            ClubRegistrationMember member = members.get(index);
            if (member == null) {
                throw fail(String.format("명단 %d번째 행이 비어 있습니다.", row));
            }
            String memberName = requireRosterText(member.name(), MEMBER_NAME_MAX, row, "이름은");
            String studentId = member.studentId() == null ? "" : member.studentId().strip();
            if (!STUDENT_ID.matcher(studentId).matches()) {
                throw fail(String.format("명단 %d번째 행의 학번 형식이 올바르지 않습니다.", row));
            }
            String department = requireRosterText(member.department(), MEMBER_DEPARTMENT_MAX, row, "학과는");
            String phone = member.phone() == null ? "" : member.phone().strip();
            if (!PHONE.matcher(phone).matches()) {
                throw fail(String.format("명단 %d번째 행의 전화번호 형식이 올바르지 않습니다.", row));
            }
            Integer firstRow = firstRowByStudentId.putIfAbsent(studentId, row);
            if (firstRow != null) {
                throw fail(String.format("명단 %d번째 행의 학번이 %d번째 행과 겹칩니다.", row, firstRow));
            }
            if (member.officerRole() != null && rowByOfficerRole.putIfAbsent(member.officerRole(), row) != null) {
                throw fail(officerCountMessage(member.officerRole()));
            }
            normalizedMembers.add(new ClubRegistrationMember(memberName, studentId, department, phone,
                    member.officerRole()));
        }
        for (ClubRegistrationOfficerRole officerRole : ClubRegistrationOfficerRole.values()) {
            if (!rowByOfficerRole.containsKey(officerRole)) {
                throw fail(officerCountMessage(officerRole));
            }
        }
        int leaderIndex = rowByOfficerRole.get(ClubRegistrationOfficerRole.LEADER) - 1;
        if (!normalizedMembers.get(leaderIndex).studentId().equals(requesterStudentId)) {
            throw fail("명단의 회장 행 학번은 신청자 본인의 학번이어야 합니다.");
        }
        ClubRegistrationAdvisor advisor = requireAdvisor(command.advisor(), command.advisorConsentConfirmed());
        // 중앙동아리는 단과대 소속이 없다 — 클라이언트가 college·department 를 보내도 버린다.
        return new Validated(name, division, null, null, tagline, description, normalizedMembers.size(),
                CENTRAL_MIN_MEMBERS, new ClubRegistrationDetails(normalizedMembers, advisor), true, bylawsText,
                religionClub);
    }

    private static Validated validateCollege(SubmitClubRegistrationCommand command, String name, String tagline,
                                             String description, String bylawsText) {
        if (command.college() == null) {
            throw fail("단과대 동아리는 소속 단과대학을 선택해야 합니다.");
        }
        String department = command.department() == null || command.department().isBlank()
                ? null : command.department().strip();
        if (department != null && department.length() > COLLEGE_DEPARTMENT_MAX) {
            throw fail("학과는 50자 이하여야 합니다.");
        }
        if (department != null) {
            rejectNul(department, "학과에 쓸 수 없는 문자가 들어 있습니다.");
        }
        Integer memberCount = command.memberCount();
        if (memberCount == null || memberCount < COLLEGE_MIN_MEMBERS || memberCount > COLLEGE_MAX_MEMBER_COUNT) {
            throw fail("회원 수는 1~999명이어야 합니다.");
        }
        if (command.members() != null && !command.members().isEmpty()) {
            throw fail("단과대 동아리는 명단을 내지 않습니다.");
        }
        // 지도교수는 선택 — 적었으면 이름·소속·승낙 확인이 모두 있어야 하고, 안 적었으면 승낙 체크를 저장하지 않는다.
        // 폼이 보내는 이름·소속이 모두 빈 지도교수는 안 적은 것으로 본다.
        ClubRegistrationAdvisor submittedAdvisor = command.advisor() != null
                && isBlank(command.advisor().name()) && isBlank(command.advisor().department())
                ? null : command.advisor();
        ClubRegistrationAdvisor advisor = submittedAdvisor == null
                ? null : requireAdvisor(submittedAdvisor, command.advisorConsentConfirmed());
        ClubRegistrationDetails details = advisor == null ? null : new ClubRegistrationDetails(List.of(), advisor);
        return new Validated(name, null, command.college(), department, tagline, description, memberCount,
                COLLEGE_MIN_MEMBERS, details, advisor != null, bylawsText, false);
    }

    /**
     * 회칙 검사는 이 메서드 한 곳에 둔다 — PDF 회칙(스펙 §11)이 들어오면 '텍스트 또는 파일'로 여기만 바뀐다.
     * 단과대는 회칙이 선택이고 3항목 체크가 비어도 막지 않는다(체크 결과는 그대로 저장된다).
     */
    private static String validateBylaws(SubmitClubRegistrationCommand command) {
        String bylawsText = command.bylawsText() == null || command.bylawsText().isBlank()
                ? null : command.bylawsText().strip();
        if (bylawsText != null && bylawsText.length() > BYLAWS_MAX) {
            throw fail("회칙은 20,000자 이하여야 합니다.");
        }
        if (bylawsText != null) {
            rejectNul(bylawsText, "회칙에 쓸 수 없는 문자가 들어 있습니다.");
        }
        if (!command.centralClub()) {
            return bylawsText;
        }
        if (bylawsText == null) {
            throw fail("중앙동아리는 회칙을 입력해야 합니다.");
        }
        if (!command.bylawsCoversMembership() || !command.bylawsCoversOfficers() || !command.bylawsCoversFinance()) {
            throw fail("회칙에 회원의 자격 및 의무, 임원의 구성 및 역할, 동아리 재정 및 회계 관리가 모두 들어 있는지 확인해 주세요.");
        }
        return bylawsText;
    }

    private static ClubRegistrationAdvisor requireAdvisor(ClubRegistrationAdvisor advisor, boolean consentConfirmed) {
        if (advisor == null) {
            throw fail("지도교수 이름과 소속을 입력해 주세요.");
        }
        String advisorName = requireText(advisor.name(), ADVISOR_NAME_MAX, "지도교수 이름은 1~50자여야 합니다.");
        String advisorDepartment = requireText(advisor.department(), ADVISOR_DEPARTMENT_MAX,
                "지도교수 소속은 1~100자여야 합니다.");
        if (!consentConfirmed) {
            throw fail("지도교수에게 승낙을 받았는지 확인해 주세요.");
        }
        return new ClubRegistrationAdvisor(advisorName, advisorDepartment);
    }

    /** 명단 이름·학과 — 총동연 '명단 복사'를 스프레드시트에 붙일 때 수식으로 실행되지 않게 수식 시작 문자·탭·줄바꿈을 막는다. */
    private static String requireRosterText(String value, int max, int row, String itemWithTopicMarker) {
        String stripped = value == null ? "" : value.strip();
        if (stripped.isEmpty() || stripped.length() > max) {
            throw fail(String.format("명단 %d번째 행의 %s 1~%d자여야 합니다.", row, itemWithTopicMarker, max));
        }
        // 탭·줄바꿈은 strip 이 떼어 내기 전의 원래 값에서 본다(끝에 붙은 줄바꿈도 붙여넣기 오류다).
        if (value.indexOf('\t') >= 0 || value.indexOf('\n') >= 0 || value.indexOf('\r') >= 0
                || "=+-@".indexOf(stripped.charAt(0)) >= 0) {
            throw fail(String.format("명단 %d번째 행의 %s = + - @ 로 시작하거나 탭·줄바꿈을 포함할 수 없습니다.",
                    row, itemWithTopicMarker));
        }
        rejectNul(stripped, String.format("명단 %d번째 행의 %s 보이지 않는 제어 문자를 포함할 수 없습니다.",
                row, itemWithTopicMarker));
        return stripped;
    }

    private static String requireText(String value, int max, String message) {
        String stripped = value == null ? "" : value.strip();
        if (stripped.isEmpty() || stripped.length() > max) {
            throw fail(message);
        }
        return stripped;
    }

    /** 이름·한 줄 소개는 한 줄 값이다 — 줄바꿈은 운영 Slack 알림의 줄을 위조하고, NUL 은 PostgreSQL 이 거부해 뜻 모를 오류로 돌아간다. */
    private static void rejectControlCharacters(String value, String message) {
        if (value.codePoints().anyMatch(Character::isISOControl)) {
            throw fail(message);
        }
    }

    /** 여러 줄 값(활동 소개·회칙)은 줄바꿈·탭을 받으므로 NUL 만 막는다 — PostgreSQL text 는 NUL 을 거부해 500 이 된다. */
    private static void rejectNul(String value, String message) {
        if (value.indexOf('\u0000') >= 0) {
            throw fail(message);
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String officerCountMessage(ClubRegistrationOfficerRole officerRole) {
        String label = switch (officerRole) {
            case LEADER -> "회장";
            case VICE_LEADER -> "부회장";
            case TREASURER -> "총무";
        };
        return "명단의 " + label + " 지정은 정확히 1명이어야 합니다.";
    }

    private static ClubRegistrationException.RequirementNotMet fail(String message) {
        return new ClubRegistrationException.RequirementNotMet(message);
    }

    /**
     * 총동연 신청 자료의 요건 점검(스펙 §7-2) — 제출 검사와 같은 숫자를 쓰되 제출 때 저장한 중앙 여부·최소 인원으로 판정한다
     * (총동연이 나중에 '중앙 지정/해제'를 해도 결과가 바뀌지 않는다). 순서는 회원·임원·지도교수·회칙.
     * 단과대는 임원·지도교수·회칙이 선택이라 NOT_REQUIRED. 중앙의 명단·지도교수(details)가 없으면 파기된 신청은 PURGED,
     * 아니면(복호화 실패) 판정할 수 없어 UNAVAILABLE 이다(미충족과 구분). 회원 수(member_count 칸)·회칙은 파기·복호화 실패와
     * 무관하게 계속 계산한다.
     */
    public static List<ClubRegistrationRequirementCheck> evaluate(ClubRegistration registration,
                                                                  ClubRegistrationDetails details) {
        Outcome members = registration.getMemberCount() >= registration.getMinMembersRequired()
                ? Outcome.MET : Outcome.NOT_MET;
        if (!registration.isCentralClub()) {
            return List.of(
                    new ClubRegistrationRequirementCheck(Requirement.MEMBERS, members),
                    new ClubRegistrationRequirementCheck(Requirement.OFFICERS, Outcome.NOT_REQUIRED),
                    new ClubRegistrationRequirementCheck(Requirement.ADVISOR, Outcome.NOT_REQUIRED),
                    new ClubRegistrationRequirementCheck(Requirement.BYLAWS, Outcome.NOT_REQUIRED));
        }
        Outcome withoutDetails = registration.getPiiPurgedAt() != null ? Outcome.PURGED : Outcome.UNAVAILABLE;
        Outcome officers = details == null ? withoutDetails
                : hasExactlyOneOfEachOfficer(details.members()) ? Outcome.MET : Outcome.NOT_MET;
        Outcome advisor = details == null ? withoutDetails
                : details.advisor() != null && registration.isAdvisorConsentConfirmed() ? Outcome.MET : Outcome.NOT_MET;
        Outcome bylaws = isBylawsComplete(registration.getBylawsText(), registration.isBylawsCoversMembership(),
                registration.isBylawsCoversOfficers(), registration.isBylawsCoversFinance()) ? Outcome.MET : Outcome.NOT_MET;
        return List.of(
                new ClubRegistrationRequirementCheck(Requirement.MEMBERS, members),
                new ClubRegistrationRequirementCheck(Requirement.OFFICERS, officers),
                new ClubRegistrationRequirementCheck(Requirement.ADVISOR, advisor),
                new ClubRegistrationRequirementCheck(Requirement.BYLAWS, bylaws));
    }

    // 회장·부회장·총무가 각 정확히 1명 — 한 행은 역할을 하나만 가지므로 겸임은 구조적으로 없다.
    private static boolean hasExactlyOneOfEachOfficer(List<ClubRegistrationMember> rosterMembers) {
        if (rosterMembers == null) {
            return false;
        }
        Map<ClubRegistrationOfficerRole, Long> officerCounts = rosterMembers.stream()
                .map(ClubRegistrationMember::officerRole)
                .filter(Objects::nonNull)
                .collect(Collectors.groupingBy(Function.identity(),
                        () -> new EnumMap<>(ClubRegistrationOfficerRole.class), Collectors.counting()));
        return Arrays.stream(ClubRegistrationOfficerRole.values())
                .allMatch(role -> officerCounts.getOrDefault(role, 0L) == 1L);
    }

    // 회칙 본문(1~BYLAWS_MAX자)과 3항목 체크 모두.
    private static boolean isBylawsComplete(String bylawsText, boolean coversMembership, boolean coversOfficers,
                                            boolean coversFinance) {
        return StringUtils.hasText(bylawsText) && bylawsText.length() <= BYLAWS_MAX
                && coversMembership && coversOfficers && coversFinance;
    }
}
