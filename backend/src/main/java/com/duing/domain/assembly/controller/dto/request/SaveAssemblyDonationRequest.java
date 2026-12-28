package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.entity.AssemblyDonationCategory;
import com.duing.domain.assembly.entity.AssemblyDonationStatus;
import com.duing.domain.assembly.service.dto.command.SaveAssemblyDonationCommand;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

public record SaveAssemblyDonationRequest(
        @NotBlank(message = "후원 제목은 필수 입력값입니다.")
        @Size(max = 120, message = "후원 제목은 120자 이하여야 합니다.") String title,
        @Size(max = 120, message = "후원자는 120자 이하여야 합니다.") String donor,
        @NotEmpty(message = "분류를 하나 이상 골라야 합니다.")
        List<@NotNull(message = "분류가 올바르지 않습니다.") AssemblyDonationCategory> categories,
        @NotBlank(message = "후원 내용은 필수 입력값입니다.")
        @Size(max = 2000, message = "후원 내용은 2000자 이하여야 합니다.") String content,
        @Size(max = 200, message = "후원 일시는 200자 이하여야 합니다.") String period,
        @Size(max = 200, message = "수령 장소는 200자 이하여야 합니다.") String pickupPlace,
        @Size(max = 200, message = "수령 시간은 200자 이하여야 합니다.") String pickupTime,
        @Size(max = 500, message = "수령 방법은 500자 이하여야 합니다.") String pickupMethod,
        @Size(max = 2000, message = "유의사항은 2000자 이하여야 합니다.") String caution,
        @Size(max = 5000, message = "원문 소개는 5000자 이하여야 합니다.") String story,
        @NotNull(message = "상태는 필수 입력값입니다.") AssemblyDonationStatus status,
        @Pattern(regexp = LINK, message = "원문 링크는 https:// 로 시작하는 주소여야 합니다.")
        @Size(max = 500, message = "원문 링크는 500자 이하여야 합니다.") String sourceUrl,
        @Pattern(regexp = LINK, message = "문의 링크는 https:// 로 시작하는 주소여야 합니다.")
        @Size(max = 500, message = "문의 링크는 500자 이하여야 합니다.") String inquiryUrl,
        @Size(max = 1000, message = "관리자 메모는 1000자 이하여야 합니다.") String adminMemo,
        @NotNull(message = "공개 여부는 필수 입력값입니다.") Boolean visible
) {
    private static final String LINK = "^$|^https://\\S+$";

    public SaveAssemblyDonationCommand toCommand() {
        return new SaveAssemblyDonationCommand(title, donor, categories, content, period, pickupPlace, pickupTime, pickupMethod,
                caution, story, status, sourceUrl, inquiryUrl, adminMemo, visible);
    }
}
