package com.duing.domain.clubevent.service;

import com.duing.domain.clubevent.controller.dto.response.AdminClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.ClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.ClubEventDetailResponse;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventDetailResponse;
import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.exception.ClubEventException;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.domain.clubevent.service.dto.command.CreateClubEventCommand;
import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import com.duing.domain.promotion.entity.ClubPromotionActionType;
import com.duing.domain.promotion.entity.ClubPromotionAdminAction;
import com.duing.domain.promotion.entity.ClubPromotionTargetType;
import com.duing.domain.promotion.repository.ClubPromotionAdminActionRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.file.UploadedObjectService;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubEventService implements ClubEventService {

    private static final int DEFAULT_PAST_DAYS = 30;
    private static final int PUBLIC_PAST_DAYS = 180;
    private static final int DEFAULT_FUTURE_DAYS = 180;
    private static final int MAX_WINDOW_DAYS = 400;

    private final ClubEventRepository eventRepository;
    private final UserRepository userRepository;
    private final ClubEventWriter eventWriter;
    private final UploadedObjectService uploadedObjectService;
    private final ClubPromotionAdminActionRepository adminActionRepository;
    private final Clock clock;

    @Override
    @Transactional
    public Long create(CreateClubEventCommand command) {
        return eventWriter.create(command).getId();
    }

    @Override
    @Transactional
    public void update(UpdateClubEventCommand command) {
        ClubEvent event = eventRepository.findByIdForUpdate(command.eventId())
                .orElseThrow(ClubEventException.ClubEventNotFoundException::new);
        if (!event.getClubId().equals(command.clubId())) {
            throw new ClubEventException.CrossClubAccessException();
        }
        eventWriter.edit(event, command);
    }

    @Override
    @Transactional
    public void delete(Long clubId, Long eventId) {
        ClubEvent event = eventRepository.findByIdForUpdate(eventId)
                .orElseThrow(ClubEventException.ClubEventNotFoundException::new);
        if (!event.getClubId().equals(clubId)) {
            throw new ClubEventException.CrossClubAccessException();
        }
        eventWriter.delete(event);
    }

    @Override
    public List<ClubEventCardResponse> listWindow(Long clubId, LocalDate from, LocalDate to, boolean managerView) {
        Window window = resolveWindow(from, to);
        return eventRepository.findWindow(clubId, window.from(), window.to()).stream()
                .map(event -> ClubEventCardResponse.from(event, managerView))
                .toList();
    }

    @Override
    public List<AdminClubEventCardResponse> listWindowForAdmin(LocalDate from, LocalDate to) {
        Window window = resolveWindow(from, to);
        return eventRepository.findWindowAllClubs(window.from(), window.to()).stream()
                .map(AdminClubEventCardResponse::from)
                .toList();
    }

    @Override
    public List<AdminClubEventCardResponse> listWindowForMyClubs(Long userId, LocalDate from, LocalDate to) {
        Window window = resolveWindow(from, to);
        return eventRepository.findWindowMyClubs(userId, window.from(), window.to()).stream()
                .map(AdminClubEventCardResponse::from)
                .toList();
    }

    @Override
    @Transactional
    public void removeAllOnClubClosure(Long clubId) {
        List<ClubEvent> events = eventRepository.findAllByClubId(clubId);
        eventRepository.deleteAll(events);
        // 행사 행을 포스터 파일 행보다 먼저 잠근다 — 수정·삭제와 같은 순서다. 미루면 행사 UPDATE 가 release 의 파일 잠금보다
        // 늦게 나가, 같은 행사의 삭제·포스터 교체와 겹칠 때 교착한다(ClubEventRowLockTest).
        eventRepository.flush();
        // 한 번에 넘겨 키를 사전순으로 잠근다(UploadedObjectService#activate 의 교착 방지 규칙과 같다).
        uploadedObjectService.release(events.stream().map(ClubEvent::getPosterImageUrl).toArray(String[]::new));
    }

    @Override
    public ClubEventDetailResponse getDetail(Long clubId, Long eventId, boolean managerView) {
        ClubEvent event = eventRepository.findById(eventId)
                .orElseThrow(ClubEventException.ClubEventNotFoundException::new);
        if (!event.getClubId().equals(clubId)) {
            throw new ClubEventException.CrossClubAccessException();
        }
        // created_by 는 users 외래키라 비는 경우는 탈퇴(soft delete)뿐이다 — 이름 자리만 응답에서 채운다.
        User creator = userRepository.findById(event.getCreatedBy()).orElse(null);
        return ClubEventDetailResponse.from(event, creator, managerView ? managementOf(event) : null);
    }

    // 내린 사유와 고친 사유를 따로 찾는다 — 마지막 조치 하나만 보면 내린 뒤 고쳤을 때 내린 사유가 사라진다.
    private ClubEventDetailResponse.Management managementOf(ClubEvent event) {
        Optional<ClubPromotionAdminAction> latestHide = event.getPublicHiddenAt() == null
                ? Optional.empty() : latestAction(event, ClubPromotionActionType.HIDE);
        Optional<ClubPromotionAdminAction> latestEdit = latestAction(event, ClubPromotionActionType.EDIT);
        return new ClubEventDetailResponse.Management(event.isPublicEvent(),
                event.getPublicHiddenAt(), latestHide.map(ClubPromotionAdminAction::getReason).orElse(null),
                latestEdit.map(ClubPromotionAdminAction::getCreatedAt).orElse(null),
                latestEdit.map(ClubPromotionAdminAction::getReason).orElse(null));
    }

    private Optional<ClubPromotionAdminAction> latestAction(ClubEvent event, ClubPromotionActionType action) {
        return adminActionRepository.findFirstByTargetTypeAndTargetIdAndActionOrderByIdDesc(
                ClubPromotionTargetType.EVENT, event.getId(), action);
    }

    @Override
    public List<PublicClubEventCardResponse> listPublicWindow(LocalDate from, LocalDate to) {
        Window window = resolveWindow(from, to, PUBLIC_PAST_DAYS);
        return eventRepository.findPublicWindow(window.from(), window.to()).stream()
                .map(PublicClubEventCardResponse::from)
                .toList();
    }

    /** 공개가 아니면 이유(비공개·내림·운영 중단)를 가리지 않고 404 다. */
    @Override
    public PublicClubEventDetailResponse getPublicDetail(Long eventId) {
        return eventRepository.findPublicById(eventId)
                .map(PublicClubEventDetailResponse::from)
                .orElseThrow(ClubEventException.ClubEventNotFoundException::new);
    }

    private Window resolveWindow(LocalDate from, LocalDate to) {
        return resolveWindow(from, to, DEFAULT_PAST_DAYS);
    }

    private Window resolveWindow(LocalDate from, LocalDate to, int defaultPastDays) {
        LocalDate today = LocalDate.now(clock);
        LocalDate fromDate = from != null ? from : today.minusDays(defaultPastDays);
        LocalDate toDate   = to   != null ? to   : today.plusDays(DEFAULT_FUTURE_DAYS);
        if (toDate.isBefore(fromDate)) {
            throw new ClubEventException.InvalidWindowException();
        }
        if (ChronoUnit.DAYS.between(fromDate, toDate) > MAX_WINDOW_DAYS) {
            throw new ClubEventException.InvalidWindowException();
        }
        return new Window(fromDate.atStartOfDay(), toDate.atTime(LocalTime.MAX));
    }

    private record Window(LocalDateTime from, LocalDateTime to) {}
}
