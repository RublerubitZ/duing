package com.duing.domain.club.controller.dto.request;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.service.dto.command.CreateClubCommand;
import com.duing.domain.user.entity.College;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateClubRequest(
        @NotBlank(message = "동아리 이름은 필수 입력값입니다.")
        @Size(max = 100, message = "동아리 이름은 100자 이하여야 합니다.")
        String name,

        @NotNull(message = "동아리 카테고리는 필수 입력값입니다.")
        ClubCategory category,

        @Size(max = 50, message = "분류는 50자 이하여야 합니다.")
        String division,

        @Size(max = ClubProfileValidationRules.DESCRIPTION_HTML_MAX,
                message = "소개글이 너무 깁니다. 1,500자 이하로 줄여주세요.")
        String description,

        // 허용 형태와 차단 이유는 ClubProfileValidationRules.LINK_OR_INTERNAL_PATH 참고.
        @Size(max = ClubProfileValidationRules.URL_MAX, message = "로고 URL은 500자 이하여야 합니다.")
        @Pattern(regexp = ClubProfileValidationRules.LINK_OR_INTERNAL_PATH,
                message = ClubProfileValidationRules.LOGO_URL_MESSAGE)
        String logoUrl,

        @NotNull(message = "동아리장 ID는 필수 입력값입니다.")
        Long leaderId,

        boolean centralClub,

        College college,

        @Size(max = 50, message = "학과는 50자 이하여야 합니다.")
        String department
) {
    /** 단과대 동아리는 소속 단과대학이 정체성 — 학과(department)는 선택값이라 함께 강제하지 않는다. */
    @AssertTrue(message = "단과대 동아리는 소속 단과대학을 선택해야 합니다.")
    public boolean isCollegePresentForNonCentral() {
        return centralClub || college != null;
    }

    public CreateClubCommand toCommand() {
        return new CreateClubCommand(
                name, category, division, description, logoUrl, leaderId, centralClub, college, department, null);
    }
}
