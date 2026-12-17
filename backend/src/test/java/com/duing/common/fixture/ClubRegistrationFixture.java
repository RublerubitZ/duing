package com.duing.common.fixture;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 동아리 등록 신청서 픽스처 — 서비스 명령과 HTTP 본문을 같은 값에서 만든다. */
public final class ClubRegistrationFixture {

    private ClubRegistrationFixture() {
    }

    /** 8자리 학번 학생 — 명단 회장 행 학번과 맞춰야 해서 UserFixture.unique()(학번이 8자리가 아니다)를 쓰지 않는다. */
    public static User student(String studentId) {
        return User.create(studentId, "신청학생" + studentId, "h", UserRole.STUDENT, Grade.JUNIOR,
                College.IT_ENGINEERING, "컴퓨터공학과", "010-0000-0000", LocalDateTime.now());
    }

    /** size 명 명단 — 1행 회장(leaderStudentId), 2행 부회장, 3행 총무. 나머지 학번은 2025xxxx 라 2026 학번 신청자와 겹치지 않는다. */
    public static List<ClubRegistrationMember> roster(String leaderStudentId, int size) {
        List<ClubRegistrationMember> members = new ArrayList<>();
        for (int index = 0; index < size; index++) {
            String studentId = index == 0 ? leaderStudentId : String.format("2025%04d", index);
            ClubRegistrationOfficerRole officerRole = switch (index) {
                case 0 -> ClubRegistrationOfficerRole.LEADER;
                case 1 -> ClubRegistrationOfficerRole.VICE_LEADER;
                case 2 -> ClubRegistrationOfficerRole.TREASURER;
                default -> null;
            };
            members.add(new ClubRegistrationMember("회원" + (index + 1), studentId, "컴퓨터공학과",
                    String.format("010-1000-%04d", index), officerRole));
        }
        return members;
    }

    public static Builder central(String name, String leaderStudentId, int rosterSize) {
        Builder builder = new Builder();
        builder.name = name;
        builder.centralClub = true;
        builder.division = "학술";
        builder.members = new ArrayList<>(roster(leaderStudentId, rosterSize));
        builder.advisor = new ClubRegistrationAdvisor("김지도", "컴퓨터공학과");
        builder.advisorConsentConfirmed = true;
        builder.bylawsText = "제1조(목적) 이 동아리는 소프트웨어 개발 역량을 기른다.";
        builder.bylawsCoversMembership = true;
        builder.bylawsCoversOfficers = true;
        builder.bylawsCoversFinance = true;
        return builder;
    }

    public static Builder college(String name, int memberCount) {
        Builder builder = new Builder();
        builder.name = name;
        builder.centralClub = false;
        builder.college = College.IT_ENGINEERING;
        builder.department = "컴퓨터공학과";
        builder.memberCount = memberCount;
        return builder;
    }

    /** 신청서 한 장 — 테스트가 필드를 바로 고쳐 경계값을 만든다(테스트 전용이라 공개 필드). */
    public static final class Builder {
        public String name;
        public ClubCategory category = ClubCategory.ACADEMIC;
        public boolean centralClub;
        public String division;
        public College college;
        public String department;
        public String tagline = "함께 코딩해요";
        public String description = "매주 모여 프로젝트를 합니다.\n누구나 환영합니다.";
        public String logoUrl;
        public Integer memberCount;
        public List<ClubRegistrationMember> members = new ArrayList<>();
        public ClubRegistrationAdvisor advisor;
        public boolean advisorConsentConfirmed;
        public String bylawsText;
        public boolean bylawsCoversMembership;
        public boolean bylawsCoversOfficers;
        public boolean bylawsCoversFinance;
        public boolean privacyConsent = true;
        public boolean provisionConsent = true;
        public boolean noticeConsent = true;
        public boolean sensitiveConsent;

        public SubmitClubRegistrationCommand toCommand(Long requesterUserId) {
            return new SubmitClubRegistrationCommand(requesterUserId, name, category, centralClub, division, college,
                    department, tagline, description, logoUrl, memberCount, members, advisor,
                    advisorConsentConfirmed, bylawsText, bylawsCoversMembership, bylawsCoversOfficers,
                    bylawsCoversFinance, privacyConsent, provisionConsent, noticeConsent, sensitiveConsent);
        }

        /** HTTP 요청 본문 — null 값도 키로 싣는다(HashMap). */
        public Map<String, Object> toRequestBody() {
            Map<String, Object> body = new HashMap<>();
            body.put("name", name);
            body.put("category", category == null ? null : category.name());
            body.put("centralClub", centralClub);
            body.put("division", division);
            body.put("college", college == null ? null : college.name());
            body.put("department", department);
            body.put("tagline", tagline);
            body.put("description", description);
            body.put("logoUrl", logoUrl);
            body.put("memberCount", memberCount);
            List<Map<String, Object>> memberRows = new ArrayList<>();
            for (ClubRegistrationMember member : members) {
                if (member == null) {
                    memberRows.add(null);
                    continue;
                }
                Map<String, Object> memberRow = new HashMap<>();
                memberRow.put("name", member.name());
                memberRow.put("studentId", member.studentId());
                memberRow.put("department", member.department());
                memberRow.put("phone", member.phone());
                memberRow.put("officerRole", member.officerRole() == null ? null : member.officerRole().name());
                memberRows.add(memberRow);
            }
            body.put("members", memberRows);
            Map<String, Object> advisorBody = null;
            if (advisor != null) {
                advisorBody = new HashMap<>();
                advisorBody.put("name", advisor.name());
                advisorBody.put("department", advisor.department());
            }
            body.put("advisor", advisorBody);
            body.put("advisorConsentConfirmed", advisorConsentConfirmed);
            body.put("bylawsText", bylawsText);
            body.put("bylawsCoversMembership", bylawsCoversMembership);
            body.put("bylawsCoversOfficers", bylawsCoversOfficers);
            body.put("bylawsCoversFinance", bylawsCoversFinance);
            body.put("privacyConsent", privacyConsent);
            body.put("provisionConsent", provisionConsent);
            body.put("noticeConsent", noticeConsent);
            body.put("sensitiveConsent", sensitiveConsent);
            return body;
        }
    }
}
