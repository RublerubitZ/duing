package com.duing.domain.assembly.controller.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateAssemblyPostRequest(
        @NotBlank(message = "제목은 필수 입력값입니다.")
        @Size(max = 120, message = "제목은 120자 이하여야 합니다.") String title,
        @NotBlank(message = "본문은 필수 입력값입니다.")
        @Size(max = 5000, message = "본문은 5000자 이하여야 합니다.") String body,
        @NotNull(message = "공개 여부는 필수 입력값입니다.") Boolean visible
) {
}
