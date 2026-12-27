package com.duing.domain.clubevent.listener;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.global.frontend.event.ClubPublicEventChangedEvent;
import com.duing.global.monitoring.event.ClubStatusChangedEvent;
import java.time.Clock;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * 동아리 운영 중단·재개로 공개 여부가 바뀐 행사의 상세 재생성을 요청한다. 동기 리스너라
 * {@code GeneralClubService#updateStatus} 의 트랜잭션 안에서 돌고, 여기서 낸 이벤트는 그 커밋 뒤에 나간다.
 * 폐쇄는 이미 비공개인 동아리에서만 시작되므로 다루지 않는다.
 */
@Component
@RequiredArgsConstructor
public class ClubPublicEventStatusListener {

    private final ClubEventRepository eventRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final Clock clock;

    @EventListener
    public void onClubStatusChanged(ClubStatusChangedEvent event) {
        if ((event.previousStatus() == ClubStatus.ACTIVE) == (event.nextStatus() == ClubStatus.ACTIVE)) {
            return;
        }
        eventRepository.findUnfinishedPublicEventIds(event.clubId(), LocalDateTime.now(clock))
                .forEach(eventId -> eventPublisher.publishEvent(new ClubPublicEventChangedEvent(eventId)));
    }
}
