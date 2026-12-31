package com.duing.domain.clubregistration.service;

import com.duing.domain.clubregistration.service.dto.query.AdminClubRegistrationQuery;
import java.util.Optional;

public interface AdminClubRegistrationQueryService {

    /**
     * 총동연 신청 자료. 동아리가 없거나 삭제됐으면(신청 취소 포함) 동아리 없음 404, 학생 신청이 아니면 empty(→ 200 + data null).
     * 명단·지도교수는 복호화해 싣고, 파기됐으면 null(purged), 복호화에 실패하면 null(detailsUnavailable)이다.
     * actorUserId 는 열람 로그와 감사 이력에만 쓴다.
     */
    Optional<AdminClubRegistrationQuery> findByClubId(Long clubId, Long actorUserId);
}
