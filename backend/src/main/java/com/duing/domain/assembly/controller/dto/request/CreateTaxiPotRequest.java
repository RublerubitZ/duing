package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.service.dto.command.CreateTaxiPotCommand;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record CreateTaxiPotRequest(
        @NotNull(message = "방향은 필수 입력값입니다.") AssemblyRideDirection direction,
        @NotBlank(message = "출발지는 필수 입력값입니다.")
        @Size(max = 60, message = "출발지는 60자 이하여야 합니다.") String origin,
        @NotBlank(message = "목적지는 필수 입력값입니다.")
        @Size(max = 60, message = "목적지는 60자 이하여야 합니다.") String destination,
        @NotNull(message = "탄 시각은 필수 입력값입니다.") LocalDateTime departAt,
        // 이 칸이 없던 화면을 열어 둔 채 올리면 비어서 온다.
        @NotNull(message = "교통비를 입력해 주세요. 입력칸이 없으면 새로고침해 주세요.")
        @Min(value = 1, message = "교통비는 1원 이상이어야 합니다.")
        @Max(value = 1_000_000, message = "교통비는 1,000,000원 이하여야 합니다.") Integer fare,
        // https 와 호스트를 통째로 고정해 javascript: 같은 다른 프로토콜과 비슷한 도메인을 함께 막는다.
        @NotBlank(message = "오픈채팅 링크는 필수 입력값입니다.")
        @Size(max = 200, message = "오픈채팅 링크는 200자 이하여야 합니다.")
        @Pattern(regexp = "https://open\\.kakao\\.com/[A-Za-z0-9/_?=&%.~-]+",
                message = "https://open.kakao.com/ 으로 시작하는 오픈채팅 링크를 입력해 주세요.")
        String openChatUrl,
        @Size(max = 200, message = "안내사항은 200자 이하여야 합니다.") String note
) {
    public CreateTaxiPotCommand toCommand() {
        return new CreateTaxiPotCommand(origin, destination, departAt, fare, openChatUrl, note);
    }
}
