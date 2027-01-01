package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.service.dto.command.UpdateAssemblyInfoCommand;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.List;

public record UpdateAssemblyInfoRequest(
        @Size(max = 120, message = "슬로건은 120자 이하여야 합니다.") String slogan,
        @Size(max = 500, message = "메시지는 500자 이하여야 합니다.") String message,
        LocalDateTime startsAt,
        LocalDateTime entryStartsAt,
        @Size(max = 120, message = "장소는 120자 이하여야 합니다.") String place,
        @Size(max = 300, message = "참석 대상은 300자 이하여야 합니다.") String eligibility,
        @NotNull(message = "안건 목록은 필수 입력값입니다.")
        @Size(max = 20, message = "안건은 20개까지 등록할 수 있습니다.")
        List<@NotNull(message = "안건 내용을 입력해 주세요.") @Size(max = 300, message = "안건은 300자 이하여야 합니다.") String> agenda,
        @Size(max = 3000, message = "입장 안내는 3000자 이하여야 합니다.") String entryGuide
) {
    public UpdateAssemblyInfoCommand toCommand() {
        return new UpdateAssemblyInfoCommand(slogan, message, startsAt, entryStartsAt, place, eligibility, agenda, entryGuide);
    }
}
