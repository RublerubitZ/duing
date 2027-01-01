package com.duing.domain.notification.service;

import com.duing.domain.notice.broadcast.entity.NoticeBroadcast;
import com.duing.domain.notice.broadcast.exception.NoticeBroadcastException;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastReadRepository;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastRepository;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastRepositoryCustom.BroadcastSlice;
import com.duing.domain.notification.NotificationRetention;
import com.duing.domain.notification.controller.dto.response.NotificationResponse;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.notification.service.dto.query.CreateNotificationsResult;
import com.duing.domain.notification.service.dto.query.NotificationQuery;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Slf4j
@Transactional(readOnly = true)
public class GeneralNotificationService implements NotificationService {

    // 개인·공지 알림 병합용 over-fetch 상한. 이 병합 방식은 각 소스에서 (pageNumber+1)*pageSize 만큼을
    // 가져와 정렬 후 잘라내야 정확하므로, 그 요청량이 이 상한을 넘는 깊은 페이지는 정확히 서빙할 수 없다 —
    // 그런 페이지는 결정론적으로 빈 목록을 반환한다(잘못된 슬라이스 대신). 이 상한은 대량 조회로 인한
    // 메모리 부하도 함께 막는다. 정상 사용자의 알림 수는 이 값보다 훨씬 적어 실제로 이 경계에 닿지 않는다.
    private static final int MAX_MERGE_FETCH = 5000;

    // 알림 묶음 저장의 한 문장 크기. 한 건이 거부되면 그 묶음을 한 건씩 다시 넣으므로 작을수록 좋지만, 100 은 DB 왕복이 늘어
    // 3배 느렸고 2000 은 14% 빠를 뿐이었다(2만 2천 건·왕복 약 3ms 실측).
    private static final int BULK_INSERT_SIZE = 500;

    // payload 가 엔티티 경로(Hibernate 기본 JSON 직렬화)와 같은 값으로 저장되게 같은 설정을 쓴다.
    private static final ObjectMapper COMMAND_JSON = new ObjectMapper().findAndRegisterModules();

    private final NotificationRepository notificationRepository;
    private final NoticeBroadcastRepository broadcastRepository;
    private final NoticeBroadcastReadRepository broadcastReadRepository;
    private final Clock clock;

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean createIfAbsent(CreateNotificationCommand command) {
        if (notificationRepository.existsByUserIdAndDedupKey(command.userId(), command.dedupKey())) {
            return false;
        }
        Notification notification = Notification.create(
                command.userId(),
                command.type(),
                command.title(),
                command.body(),
                command.linkUrl(),
                command.payload(),
                command.dedupKey()
        );
        try {
            notificationRepository.saveAndFlush(notification);
            return true;
        } catch (DataIntegrityViolationException collision) {
            return false;
        }
    }

    // 여기서는 트랜잭션을 열지 않는다 — 묶음마다 리포지토리(REQUIRES_NEW)가 열고 커밋해야 커밋 실패까지 아래 try 안에서 끝나고(#1128),
    // 원래 요청의 연결이 아직 잡혀 있는 AFTER_COMMIT 에서 불러도 연결을 한 번에 한 개만 더 쓴다.
    @Override
    @Transactional(propagation = Propagation.SUPPORTS)
    public CreateNotificationsResult createAllIfAbsent(List<CreateNotificationCommand> commands) {
        // 사용자 순으로 맞춰 같은 알림을 동시에 넣는 두 묶음이 서로를 기다리는 일을 줄인다(교착으로 끊긴 묶음은 아래에서 한 건씩 다시
        // 넣는다). 안정 정렬이라 한 사람의 알림 순서는 그대로다.
        List<CreateNotificationCommand> ordered = commands.stream()
                .sorted(Comparator.comparing(CreateNotificationCommand::userId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        int created = 0;
        int failed = 0;
        for (int from = 0; from < ordered.size(); from += BULK_INSERT_SIZE) {
            List<CreateNotificationCommand> batch =
                    ordered.subList(from, Math.min(from + BULK_INSERT_SIZE, ordered.size()));
            try {
                created += notificationRepository.bulkInsertIfAbsent(COMMAND_JSON.writeValueAsString(batch));
            } catch (Exception batchFailure) {
                // 한 건의 길이 초과나 잠깐의 연결 끊김이 묶음 전체의 알림을 없애지 않게, 한 건씩 저장하던 때의 격리로 되돌아간다.
                log.warn("알림 묶음 저장 실패 — 한 건씩 다시 저장: size={}", batch.size(), batchFailure);
                for (CreateNotificationCommand command : batch) {
                    try {
                        created += notificationRepository.bulkInsertIfAbsent(
                                COMMAND_JSON.writeValueAsString(List.of(command)));
                    } catch (Exception failure) {
                        failed++;
                        log.warn("알림 저장 실패: userId={}, dedupKey={}", command.userId(), command.dedupKey(), failure);
                    }
                }
            }
        }
        return new CreateNotificationsResult(created, failed);
    }

    @Override
    public Page<NotificationResponse> listMine(Long userId, boolean unreadOnly, Pageable pageable) {
        // 개인·공지 알림을 각각 over-fetch 해 메모리에서 병합·정렬한 뒤 요청 페이지를 잘라낸다. 정확히
        // 서빙하려면 각 소스에서 (pageNumber+1)*pageSize(=requestedFetch) 만큼 가져와야 한다. 이 계산과
        // offset 은 long 으로 해 큰 page 번호에서의 int 오버플로(음수 size → PageRequest 예외)를 피한다.
        // requestedFetch 가 상한을 넘으면 정확히 서빙할 수 없으므로 아래에서 빈 목록으로 단락한다.
        long requestedFetch = ((long) pageable.getPageNumber() + 1) * pageable.getPageSize();

        // 요청 깊이가 정확히 서빙 가능한 상한을 넘으면, capped over-fetch 를 잘못 잘라 다른 레코드를 내보내는
        // 대신 결정론적으로 빈 목록을 반환한다(totalElements 는 실제 총계 그대로 노출). 버릴 대량 content
        // 조회를 피하려 총계만 계산한다 — 개인 알림 총계는 size 1 조회의 count 로 얻는다.
        if (requestedFetch > MAX_MERGE_FETCH) {
            long personalTotal = notificationRepository
                    .findMine(userId, unreadOnly, PageRequest.of(0, 1, Sort.by(Sort.Direction.DESC, "createdAt")))
                    .getTotalElements();
            return new PageImpl<>(List.of(), pageable, personalTotal + broadcastTotal(userId, unreadOnly));
        }
        int overFetch = (int) requestedFetch; // 위 가드로 requestedFetch <= MAX_MERGE_FETCH → int 캐스팅 안전

        // personal: 기존 repo 사용. unreadOnly 는 기존 시그니처가 처리.
        Page<Notification> personalPage = notificationRepository
                .findMine(userId, unreadOnly, PageRequest.of(0, overFetch, Sort.by(Sort.Direction.DESC, "createdAt")));
        long personalTotal = personalPage.getTotalElements();
        List<NotificationResponse> personal = personalPage.getContent().stream()
                .map(NotificationQuery::from)
                .map(NotificationResponse::from)
                .toList();

        // broadcast: 개인 쪽처럼 unreadOnly 를 SQL 에서 거른 뒤 over-fetch — 자른 뒤 거르면 쪽이 비거나 밀린다(#1760).
        List<BroadcastSlice> broadcastSlices = broadcastRepository.findSliceForUser(userId, unreadOnly, overFetch);
        List<NotificationResponse> broadcast = broadcastSlices.stream()
                .map(slice -> NotificationResponse.fromBroadcast(slice.broadcast(), slice.isRead()))
                .toList();
        long broadcastTotal = broadcastTotal(userId, unreadOnly);

        // merge + sort (null-safe: createdAt 이 null 이면 맨 뒤로)
        List<NotificationResponse> merged = new ArrayList<>(personal.size() + broadcast.size());
        merged.addAll(personal);
        merged.addAll(broadcast);
        merged.sort(Comparator
                .comparing(NotificationResponse::createdAt, Comparator.nullsLast(Comparator.naturalOrder()))
                .reversed());

        // page slice — offset 은 long 으로 비교해 int 캐스팅 오버플로를 피한다. 병합 목록 범위 밖이면 빈 목록.
        long start = pageable.getOffset();
        List<NotificationResponse> pageContent = start >= merged.size()
                ? List.of()
                : merged.subList((int) start, (int) Math.min(start + pageable.getPageSize(), merged.size()));
        return new PageImpl<>(pageContent, pageable, personalTotal + broadcastTotal);
    }

    private long broadcastTotal(Long userId, boolean unreadOnly) {
        return unreadOnly
                ? broadcastRepository.countUnreadForUser(userId)
                : broadcastRepository.countWithinRetention(); // 노출 기간(30일) 이내이고 공지가 삭제 안 됨·PUBLIC·알림 발송인 것만 집계
    }

    @Override
    public long unreadCount(Long userId) {
        long personal = notificationRepository.countUnreadWithinRetention(userId);
        long broadcast = broadcastRepository.countUnreadForUser(userId);
        return personal + broadcast;
    }

    @Override
    @Transactional
    public void markRead(Long userId, Long notificationId) {
        notificationRepository.findByIdAndUserId(notificationId, userId)
                .ifPresent(Notification::markRead);
    }

    @Override
    @Transactional
    public void markAllRead(Long userId) {
        notificationRepository.markAllRead(userId);
        // 전체 알림은 읽음 표가 따로라 지금 보이는 것의 읽음 행을 함께 만든다(#1765) — 경계는 읽는 쪽과 같은 함수로.
        broadcastReadRepository.bulkInsertVisibleBroadcastReads(userId, NotificationRetention.visibilityFloor(clock));
    }

    @Override
    @Transactional
    public void markBroadcastRead(Long userId, Long broadcastId) {
        if (!broadcastRepository.existsById(broadcastId)) {
            throw new NoticeBroadcastException.NoticeBroadcastNotFoundException();
        }
        // 멱등 — 이미 읽었거나 '모두 읽음'이 같은 행을 넣는 중이어도 ON CONFLICT 로 건너뛴다(#1772).
        broadcastReadRepository.insertIfAbsent(broadcastId, userId);
    }
}
