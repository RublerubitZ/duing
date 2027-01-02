package com.duing.domain.clubevent.controller.dto.request;

import com.duing.domain.clubevent.service.dto.command.EditPublicEventByAdminCommand;
import com.duing.global.constant.LinkUrlPatterns;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

/** null 은 유지, 빈 문자열은 비우기다. 공개 여부는 받지 않는다 — 총동연이 공개를 끄는 길은 '내리기' 하나다. */
public record EditPublicEventByAdminRequest(
        @Size(max = 120, message = "제목은 120자 이하여야 합니다.") String title,
        @Size(max = 2000, message = "설명은 2000자 이하여야 합니다.") String description,
        LocalDateTime startAt,
        LocalDateTime endAt,
        @Size(max = 200, message = "장소는 200자 이하여야 합니다.") String location,
        @Size(max = 500, message = "포스터 이미지 주소는 500자 이하여야 합니다.") String posterImageUrl,
        @Size(max = 500, message = "링크는 500자 이하여야 합니다.")
        @Pattern(regexp = LinkUrlPatterns.HTTP_LINK_OR_EMPTY, message = LinkUrlPatterns.HTTP_LINK_MESSAGE)
        String linkUrl,
        @NotBlank(message = "사유를 입력해 주세요.")
        @Size(max = 200, message = "사유는 200자 이하여야 합니다.") String reason
) {
    public EditPublicEventByAdminCommand toCommand(Long eventId, Long actorUserId) {
        return new EditPublicEventByAdminCommand(eventId, actorUserId, title, description,
                startAt, endAt, location, posterImageUrl, linkUrl, reason);
    }
}
