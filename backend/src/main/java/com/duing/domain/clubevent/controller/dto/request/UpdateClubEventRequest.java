package com.duing.domain.clubevent.controller.dto.request;

import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import com.duing.global.constant.LinkUrlPatterns;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

public record UpdateClubEventRequest(
        @Size(max = 120, message = "제목은 120자 이하여야 합니다.") String title,
        @Size(max = 2000, message = "설명은 2000자 이하여야 합니다.") String description,
        LocalDateTime startAt,
        LocalDateTime endAt,
        @Size(max = 200, message = "장소는 200자 이하여야 합니다.") String location,
        // null 은 유지, 빈 문자열은 비우기 — 이 필드를 모르는 옛 화면의 수정은 공개 설정을 바꾸지 않는다.
        Boolean isPublic,
        @Size(max = 500, message = "포스터 이미지 주소는 500자 이하여야 합니다.") String posterImageUrl,
        @Size(max = 500, message = "링크는 500자 이하여야 합니다.")
        @Pattern(regexp = LinkUrlPatterns.HTTP_LINK_OR_EMPTY, message = LinkUrlPatterns.HTTP_LINK_MESSAGE)
        String linkUrl
) {
    public UpdateClubEventCommand toCommand(Long clubId, Long eventId) {
        return new UpdateClubEventCommand(clubId, eventId, title, description,
                startAt, endAt, location, isPublic, posterImageUrl, linkUrl);
    }
}
