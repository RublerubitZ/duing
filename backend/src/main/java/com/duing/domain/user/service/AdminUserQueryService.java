package com.duing.domain.user.service;

import com.duing.domain.user.service.dto.query.AdminUserDetailQuery;

public interface AdminUserQueryService {

    /**
     * 총동연 회원 상세. 탈퇴(soft-delete)한 회원은 조회되지 않아 404 로 수렴한다.
     * actorUserId 는 역할 변경 가능 여부(roleChangeAllowed) 판정에 쓴다.
     */
    AdminUserDetailQuery getDetail(Long userId, Long actorUserId);
}
