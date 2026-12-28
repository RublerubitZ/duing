package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.service.dto.command.SponsorTaxiPotCommand;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SponsorTaxiPotRequest(
        @NotBlank(message = "이름은 필수 입력값입니다.")
        @Size(max = 30, message = "이름은 30자 이하여야 합니다.") String name,
        @NotBlank(message = "연락처는 필수 입력값입니다.")
        @Pattern(regexp = "^01[016789]-?\\d{3,4}-?\\d{4}$", message = "휴대폰 번호 형식으로 입력해주세요.") String contact,
        @AssertTrue(message = "개인정보 수집·이용에 동의해주세요.") boolean consent
) {
    public SponsorTaxiPotCommand toCommand(String currentToken, String clientIp) {
        return new SponsorTaxiPotCommand(name.trim(), contact.replace("-", ""), currentToken, clientIp);
    }
}
