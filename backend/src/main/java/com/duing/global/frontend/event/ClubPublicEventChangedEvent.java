package com.duing.global.frontend.event;

/**
 * 공개 행사 상세({@code /events/{id}})의 서버 HTML 이 바뀌는 커밋 — 변경 전이나 후에 공개인 행사의 생성·수정·공개
 * 켜기/끄기·삭제·총동연 내리기/되돌리기와, 동아리 운영 중단·재개 때 끝나지 않은 공개 행사마다 발행한다.
 * 발행은 반드시 {@code @Transactional} 안에서 한다 — 밖이면 AFTER_COMMIT 리스너에 닿지 않고 로그 없이 버려진다.
 */
public record ClubPublicEventChangedEvent(Long eventId) {
}
