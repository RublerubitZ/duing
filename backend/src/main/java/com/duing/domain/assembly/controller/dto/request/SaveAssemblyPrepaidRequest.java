package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.service.dto.command.SaveAssemblyPrepaidCommand;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record SaveAssemblyPrepaidRequest(
        @NotBlank(message = "매장은 필수 입력값입니다.")
        @Size(max = 80, message = "매장은 80자 이하여야 합니다.") String store,
        @NotBlank(message = "품목은 필수 입력값입니다.")
        @Size(max = 120, message = "품목은 120자 이하여야 합니다.") String item,
        @NotNull(message = "전체 수량은 필수 입력값입니다.")
        @Min(value = 1, message = "전체 수량은 1 이상이어야 합니다.") Integer totalQuantity,
        @NotNull(message = "남은 수량은 필수 입력값입니다.")
        @Min(value = 0, message = "남은 수량은 0 이상이어야 합니다.") Integer remainingQuantity,
        @Size(max = 500, message = "이용 방법은 500자 이하여야 합니다.") String usageGuide,
        @NotNull(message = "공개 여부는 필수 입력값입니다.") Boolean visible
) {
    @AssertTrue(message = "남은 수량은 전체 수량보다 많을 수 없습니다.")
    @JsonIgnore
    public boolean isRemainingWithinTotal() {
        return totalQuantity == null || remainingQuantity == null || remainingQuantity <= totalQuantity;
    }

    public SaveAssemblyPrepaidCommand toCommand() {
        return new SaveAssemblyPrepaidCommand(store, item, totalQuantity, remainingQuantity, usageGuide, visible);
    }
}
