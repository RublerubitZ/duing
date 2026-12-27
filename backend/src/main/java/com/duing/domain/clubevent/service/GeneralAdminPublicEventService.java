package com.duing.domain.clubevent.service;

import com.duing.domain.clubevent.controller.dto.response.AdminPublicEventResponse;
import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.exception.ClubEventException;
import com.duing.domain.clubevent.repository.AdminPublicEventRow;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.domain.clubevent.service.dto.command.ChangePublicEventHiddenCommand;
import com.duing.domain.clubevent.service.dto.command.DeletePublicEventByAdminCommand;
import com.duing.domain.clubevent.service.dto.command.EditPublicEventByAdminCommand;
import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import com.duing.domain.clubevent.service.dto.query.AdminPublicEventSearchCondition;
import com.duing.domain.promotion.entity.ClubPromotionActionType;
import com.duing.domain.promotion.entity.ClubPromotionAdminAction;
import com.duing.domain.promotion.entity.ClubPromotionTargetType;
import com.duing.domain.promotion.repository.ClubPromotionAdminActionRepository;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 총동연의 공개 행사 관리 — 조치와 기록이 한 트랜잭션이라 기록 없이 바뀌는 경우가 없다. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralAdminPublicEventService implements AdminPublicEventService {

    private final ClubEventRepository eventRepository;
    private final ClubEventWriter eventWriter;
    private final ClubPromotionAdminActionRepository adminActionRepository;
    private final Clock clock;

    @Override
    public Page<AdminPublicEventResponse> search(AdminPublicEventSearchCondition condition, Pageable pageable) {
        LocalDateTime now = LocalDateTime.now(clock);
        Page<AdminPublicEventRow> rows = eventRepository.searchPublicForAdmin(condition, now, pageable);
        List<Long> hiddenEventIds = rows.stream().map(AdminPublicEventRow::event)
                .filter(event -> event.getPublicHiddenAt() != null)
                .map(ClubEvent::getId)
                .toList();
        Map<Long, String> hideReasons = hiddenEventIds.isEmpty() ? Map.of()
                : adminActionRepository.findLatestPerTarget(
                                ClubPromotionTargetType.EVENT, ClubPromotionActionType.HIDE, hiddenEventIds).stream()
                        .collect(Collectors.toMap(
                                ClubPromotionAdminAction::getTargetId, ClubPromotionAdminAction::getReason));
        return rows.map(row -> AdminPublicEventResponse.of(row, now, hideReasons.get(row.event().getId())));
    }

    @Override
    @Transactional
    public void edit(EditPublicEventByAdminCommand command) {
        ClubEvent event = lockPublicEvent(command.eventId());
        eventWriter.edit(event, new UpdateClubEventCommand(event.getClubId(), event.getId(),
                command.title(), command.description(), command.startAt(), command.endAt(), command.location(),
                null, command.posterImageUrl(), command.linkUrl()));
        saveAction(event, ClubPromotionActionType.EDIT, command.reason(), command.actorUserId());
    }

    @Override
    @Transactional
    public void changeHidden(ChangePublicEventHiddenCommand command) {
        ClubEvent event = lockPublicEvent(command.eventId());
        if (command.hidden()) {
            event.hideFromPublic(clock.instant());
        } else {
            event.restoreToPublic();
        }
        saveAction(event, command.hidden() ? ClubPromotionActionType.HIDE : ClubPromotionActionType.RESTORE,
                command.reason(), command.actorUserId());
        eventWriter.requestPublicPageRefresh(event);
    }

    @Override
    @Transactional
    public void delete(DeletePublicEventByAdminCommand command) {
        ClubEvent event = lockPublicEvent(command.eventId());
        eventWriter.delete(event);
        saveAction(event, ClubPromotionActionType.DELETE, command.reason(), command.actorUserId());
    }

    // 부원 전용 일정은 총동연이 손댈 수 없다 — 공개 여부는 잠근 뒤에 본다.
    // 동아리 폐쇄와 겹쳐도 엇갈리지 않는다 — 행사와 포스터 파일은 폐쇄도 같은 순서(행사 → 파일)로 잠그고
    // (GeneralClubEventService#removeAllOnClubClosure 의 flush), 폐쇄가 먼저 잠근 동아리 행(FOR NO KEY UPDATE)은
    // 조치 기록의 club 외래키 잠금(KEY SHARE)을 막지 않는다.
    private ClubEvent lockPublicEvent(Long eventId) {
        return eventRepository.findByIdForUpdate(eventId)
                .filter(ClubEvent::isPublicEvent)
                .orElseThrow(ClubEventException.ClubEventNotFoundException::new);
    }

    private void saveAction(ClubEvent event, ClubPromotionActionType action, String reason, Long actorUserId) {
        adminActionRepository.save(ClubPromotionAdminAction.of(event.getClubId(), ClubPromotionTargetType.EVENT,
                event.getId(), event.getTitle(), action, reason, actorUserId));
    }
}
