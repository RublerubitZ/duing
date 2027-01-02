package com.duing.domain.clubevent.service;

import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.exception.ClubEventException;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.domain.clubevent.service.dto.command.CreateClubEventCommand;
import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.UploadedObjectService;
import com.duing.global.frontend.event.ClubPublicEventChangedEvent;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

/**
 * 동아리 일정을 바꾸는 공통 부분 — 운영진({@link GeneralClubEventService})과 총동연이 같은 규칙을 쓰게 한다.
 * 부르는 쪽의 {@code @Transactional} 안에서만 쓴다.
 */
@Component
@RequiredArgsConstructor
class ClubEventWriter {

    private final ClubEventRepository eventRepository;
    private final UploadedObjectService uploadedObjectService;
    private final ApplicationEventPublisher eventPublisher;

    ClubEvent create(CreateClubEventCommand command) {
        requireUploadedPoster(command.posterImageUrl());
        ClubEvent event = ClubEvent.create(
                command.clubId(), command.title(), command.description(),
                command.startAt(), command.endAt(), command.location(),
                command.createdBy()
        );
        event.updatePublicSettings(command.isPublic(), command.posterImageUrl(), command.linkUrl());
        ClubEvent savedEvent = eventRepository.save(event);
        uploadedObjectService.activate(savedEvent.getPosterImageUrl());
        if (savedEvent.isOpenToPublic()) {
            requestPublicPageRefresh(savedEvent);
        }
        return savedEvent;
    }

    void edit(ClubEvent event, UpdateClubEventCommand command) {
        requireUploadedPoster(command.posterImageUrl());
        boolean wasOpenToPublic = event.isOpenToPublic();
        String previousPosterUrl = event.getPosterImageUrl();
        event.update(command.title(), command.description(),
                command.startAt(), command.endAt(), command.location());
        event.updatePublicSettings(command.isPublic(), command.posterImageUrl(), command.linkUrl());
        uploadedObjectService.activate(command.posterImageUrl());
        uploadedObjectService.releaseIfReplaced(previousPosterUrl, event.getPosterImageUrl());
        if (wasOpenToPublic || event.isOpenToPublic()) {
            requestPublicPageRefresh(event);
        }
    }

    void delete(ClubEvent event) {
        eventRepository.delete(event);
        uploadedObjectService.release(event.getPosterImageUrl());
        if (event.isOpenToPublic()) {
            requestPublicPageRefresh(event);
        }
    }

    /** 공개 상세(ISR)를 커밋 뒤 다시 만들게 한다 — 부원 전용 일정의 변경에는 부르지 않는다. */
    void requestPublicPageRefresh(ClubEvent event) {
        eventPublisher.publishEvent(new ClubPublicEventChangedEvent(event.getId()));
    }

    // 로그인 없이 보는 화면과 공유 미리보기에 실리는 주소다 — 포스터 용도로 올린 이미지만 받는다.
    private void requireUploadedPoster(String posterImageUrl) {
        if (posterImageUrl != null && !posterImageUrl.isBlank()
                && !uploadedObjectService.isUploadFor(FilePurpose.GLOBAL_EVENT_COVER, posterImageUrl)) {
            throw new ClubEventException.InvalidPosterException();
        }
    }
}
