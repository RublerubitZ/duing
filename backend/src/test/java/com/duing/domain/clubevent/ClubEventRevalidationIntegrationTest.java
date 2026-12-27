package com.duing.domain.clubevent;

import static org.mockito.Mockito.after;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubevent.service.AdminPublicEventService;
import com.duing.domain.clubevent.service.ClubEventService;
import com.duing.domain.clubevent.service.dto.command.ChangePublicEventHiddenCommand;
import com.duing.domain.clubevent.service.dto.command.CreateClubEventCommand;
import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.frontend.FrontendRevalidator;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 공개 행사가 바뀐 커밋 뒤에만 그 행사 상세의 재생성을 요청하는지 본다. 행사 id 는 테스트마다 1부터 다시 시작하므로
 * 각 테스트는 자기가 낸 요청을 모두 확인하고 끝나야 한다 — 남기면 다음 테스트의 같은 번호 행사에 섞인다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubEventRevalidationIntegrationTest extends IntegrationTestBase {

    private static final long ASYNC_WAIT_MS = 3_000;
    private static final long QUIET_WAIT_MS = 700;
    private static final String POSTER_URL = "/files/stub/global-event/cover/poster.jpg";

    @MockitoBean FrontendRevalidator frontendRevalidator;

    @Autowired ClubEventService clubEventService;
    @Autowired AdminPublicEventService adminPublicEventService;
    @Autowired ClubService clubService;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    private Long clubId;
    private Long adminId;

    @BeforeEach
    void setUp() {
        adminId = userRepository.save(UserFixture.admin()).getId();
        clubId = clubRepository.save(ClubFixture.academic("재생성 동아리")).getId();
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", clubId);
    }

    private Long createEvent(boolean isPublic, int daysFromToday) {
        LocalDateTime startAt = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(daysFromToday).atTime(19, 0);
        return clubEventService.create(new CreateClubEventCommand(clubId, adminId, "공연", "설명",
                startAt, startAt.plusHours(2), "대강당", isPublic, isPublic ? POSTER_URL : null, null));
    }

    private void updateEvent(Long eventId, String title, Boolean isPublic) {
        clubEventService.update(new UpdateClubEventCommand(
                clubId, eventId, title, null, null, null, null, isPublic, null, null));
    }

    private void verifyRequested(Long eventId) {
        verify(frontendRevalidator, timeout(ASYNC_WAIT_MS)).revalidateWithoutAlert("/events/" + eventId);
        clearInvocations(frontendRevalidator);
    }

    private void verifyNotRequested(Long eventId) {
        verify(frontendRevalidator, after(QUIET_WAIT_MS).never()).revalidateWithoutAlert("/events/" + eventId);
    }

    @Test
    @DisplayName("공개 행사를 만들고, 고치고, 공개를 끄고, 다시 켜고, 지울 때마다 상세 재생성을 요청한다")
    void everyPublicChangeRequestsRefresh() {
        Long eventId = createEvent(true, 3);
        verifyRequested(eventId);
        updateEvent(eventId, "가을 공연", null);
        verifyRequested(eventId);
        updateEvent(eventId, null, false);
        verifyRequested(eventId);
        updateEvent(eventId, null, true);
        verifyRequested(eventId);
        clubEventService.delete(clubId, eventId);
        verifyRequested(eventId);
    }

    @Test
    @DisplayName("부원 전용 일정을 만들고 고치고 지우는 것은 재생성을 요청하지 않는다")
    void privateChangesStayQuiet() {
        Long eventId = createEvent(false, 3);
        updateEvent(eventId, "회의", null);
        clubEventService.delete(clubId, eventId);

        verifyNotRequested(eventId);
    }

    @Test
    @DisplayName("동아리 운영을 중단하면 끝나지 않은 공개 행사만 요청하고, 지난 행사와 부원 전용 일정은 요청하지 않는다")
    void clubDeactivationRefreshesUnfinishedPublicEvents() {
        Long upcomingId = createEvent(true, 3);
        Long finishedId = createEvent(true, -3);
        Long privateId = createEvent(false, 3);
        verify(frontendRevalidator, timeout(ASYNC_WAIT_MS)).revalidateWithoutAlert("/events/" + finishedId);
        verifyRequested(upcomingId);

        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.INACTIVE, null, adminId));

        // 기록은 요청하지 않은 쪽까지 본 뒤에 지운다 — 먼저 지우면 잘못 나간 요청도 함께 사라진다.
        verify(frontendRevalidator, timeout(ASYNC_WAIT_MS)).revalidateWithoutAlert("/events/" + upcomingId);
        verifyNotRequested(finishedId);
        verify(frontendRevalidator, never()).revalidateWithoutAlert("/events/" + privateId);
        clearInvocations(frontendRevalidator);

        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.ACTIVE, null, adminId));
        verifyRequested(upcomingId);
    }

    @Test
    @DisplayName("총동연이 내리거나 되돌리면 상세 재생성을 요청한다")
    void hideAndRestoreRequestRefresh() {
        Long eventId = createEvent(true, 3);
        verifyRequested(eventId);
        adminPublicEventService.changeHidden(new ChangePublicEventHiddenCommand(eventId, adminId, true, "사유"));
        verifyRequested(eventId);
        adminPublicEventService.changeHidden(new ChangePublicEventHiddenCommand(eventId, adminId, false, null));
        verifyRequested(eventId);
    }

    @Test
    @DisplayName("총동연이 내린 행사는 동아리 운영을 중단할 때 재생성을 요청하지 않는다")
    void clubDeactivationSkipsHiddenEvents() {
        Long hiddenId = createEvent(true, 3);
        verifyRequested(hiddenId);
        adminPublicEventService.changeHidden(new ChangePublicEventHiddenCommand(hiddenId, adminId, true, "사유"));
        verifyRequested(hiddenId);
        Long visibleId = createEvent(true, 4);
        verifyRequested(visibleId);

        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.INACTIVE, null, adminId));

        verify(frontendRevalidator, timeout(ASYNC_WAIT_MS)).revalidateWithoutAlert("/events/" + visibleId);
        verifyNotRequested(hiddenId);
    }
}
